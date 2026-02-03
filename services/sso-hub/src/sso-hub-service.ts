import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

import {
  SSOProtocol,
  SSOConnectionStatus,
  SSOEventType,
  SSOProviderTemplate,
  SSOConnection,
  SAMLConfig,
  OIDCConfig,
  LDAPConfig,
  CreateConnectionInput,
  UpdateConnectionInput,
  TestConnectionResult,
  SSOLoginRequest,
  SSOLoginResponse,
  SSOCallbackData,
  SSOUserProfile,
  SSOLoginResult,
  SSOLoginEvent,
  BUILTIN_PROVIDERS,
} from './types';

const logger = createChildLogger('sso-hub-service');

const STATE_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const stateStore = new Map<string, { connectionId: string; returnUrl?: string; expiresAt: number }>();

export class SSOHubService {
  // ============================================================================
  // Provider Management
  // ============================================================================

  async listProviders(): Promise<SSOProviderTemplate[]> {
    // Return built-in providers
    const customProviders = await prisma.sSOProvider.findMany({
      where: { isActive: true },
      orderBy: { usageCount: 'desc' },
    });

    const custom: SSOProviderTemplate[] = customProviders.map(p => ({
      id: p.id,
      slug: p.slug,
      name: p.name,
      displayName: p.displayName,
      protocol: p.protocol as SSOProtocol,
      logoUrl: p.logoUrl || undefined,
      configTemplate: p.configTemplate as SSOProviderTemplate['configTemplate'],
      setupGuide: p.setupGuide || '',
      features: [],
    }));

    return [...BUILTIN_PROVIDERS, ...custom];
  }

  async getProvider(idOrSlug: string): Promise<SSOProviderTemplate | null> {
    // Check built-in first
    const builtin = BUILTIN_PROVIDERS.find(p => p.id === idOrSlug || p.slug === idOrSlug);
    if (builtin) return builtin;

    // Check custom providers
    const custom = await prisma.sSOProvider.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
        isActive: true,
      },
    });

    if (!custom) return null;

    return {
      id: custom.id,
      slug: custom.slug,
      name: custom.name,
      displayName: custom.displayName,
      protocol: custom.protocol as SSOProtocol,
      logoUrl: custom.logoUrl || undefined,
      configTemplate: custom.configTemplate as SSOProviderTemplate['configTemplate'],
      setupGuide: custom.setupGuide || '',
      features: [],
    };
  }

  // ============================================================================
  // Connection Management
  // ============================================================================

  async createConnection(input: CreateConnectionInput): Promise<SSOConnection> {
    const provider = await this.getProvider(input.providerId);
    if (!provider) {
      throw Errors.notFound('SSO provider not found');
    }

    // Validate organization exists
    const org = await prisma.organization.findUnique({
      where: { id: input.organizationId },
    });
    if (!org) {
      throw Errors.notFound('Organization not found');
    }

    // Check for existing connection with same provider
    const existing = await prisma.sSOConnection.findFirst({
      where: {
        organizationId: input.organizationId,
        providerId: input.providerId,
      },
    });
    if (existing) {
      throw Errors.conflict('A connection with this provider already exists for this organization');
    }

    // Validate configuration based on protocol
    this.validateConfig(provider.protocol, input.config);

    // Create the connection
    const connection = await prisma.sSOConnection.create({
      data: {
        organizationId: input.organizationId,
        providerId: input.providerId,
        name: input.name,
        config: this.encryptConfig(input.config) as Prisma.JsonObject,
        emailDomains: input.emailDomains || [],
        jitProvisioning: input.jitProvisioning ?? true,
        defaultRole: input.defaultRole || 'MEMBER',
        status: 'PENDING',
        // SAML-specific
        entityId: (input.config as SAMLConfig).entityId,
        ssoUrl: (input.config as SAMLConfig).ssoUrl,
        certificate: (input.config as SAMLConfig).certificate,
        // OIDC-specific
        clientId: (input.config as OIDCConfig).clientId,
        clientSecret: (input.config as OIDCConfig).clientSecret,
        discoveryUrl: (input.config as OIDCConfig).discoveryUrl,
      },
      include: {
        provider: true,
      },
    });

    // Update provider usage count
    await prisma.sSOProvider.update({
      where: { id: input.providerId },
      data: { usageCount: { increment: 1 } },
    }).catch(() => {
      // Built-in provider, no record to update
    });

    logger.info({
      connectionId: connection.id,
      organizationId: input.organizationId,
      provider: provider.name,
    }, 'SSO connection created');

    return this.mapConnection(connection);
  }

  async getConnection(connectionId: string, organizationId: string): Promise<SSOConnection> {
    const connection = await prisma.sSOConnection.findFirst({
      where: {
        id: connectionId,
        organizationId,
      },
      include: {
        provider: true,
      },
    });

    if (!connection) {
      throw Errors.notFound('SSO connection not found');
    }

    return this.mapConnection(connection);
  }

  async listConnections(organizationId: string): Promise<SSOConnection[]> {
    const connections = await prisma.sSOConnection.findMany({
      where: { organizationId },
      include: {
        provider: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return connections.map(c => this.mapConnection(c));
  }

  async updateConnection(
    connectionId: string,
    organizationId: string,
    input: UpdateConnectionInput
  ): Promise<SSOConnection> {
    const existing = await prisma.sSOConnection.findFirst({
      where: {
        id: connectionId,
        organizationId,
      },
      include: { provider: true },
    });

    if (!existing) {
      throw Errors.notFound('SSO connection not found');
    }

    const updates: Prisma.SSOConnectionUpdateInput = {};

    if (input.name) updates.name = input.name;
    if (input.emailDomains) updates.emailDomains = input.emailDomains;
    if (input.jitProvisioning !== undefined) updates.jitProvisioning = input.jitProvisioning;
    if (input.defaultRole) updates.defaultRole = input.defaultRole;

    if (input.config) {
      const currentConfig = this.decryptConfig(existing.config as Record<string, unknown>);
      const newConfig = { ...currentConfig, ...input.config };
      updates.config = this.encryptConfig(newConfig) as Prisma.JsonObject;

      // Update specific fields
      if ((input.config as SAMLConfig).entityId) updates.entityId = (input.config as SAMLConfig).entityId;
      if ((input.config as SAMLConfig).ssoUrl) updates.ssoUrl = (input.config as SAMLConfig).ssoUrl;
      if ((input.config as SAMLConfig).certificate) updates.certificate = (input.config as SAMLConfig).certificate;
      if ((input.config as OIDCConfig).clientId) updates.clientId = (input.config as OIDCConfig).clientId;
      if ((input.config as OIDCConfig).clientSecret) updates.clientSecret = (input.config as OIDCConfig).clientSecret;
      if ((input.config as OIDCConfig).discoveryUrl) updates.discoveryUrl = (input.config as OIDCConfig).discoveryUrl;
    }

    const updated = await prisma.sSOConnection.update({
      where: { id: connectionId },
      data: updates,
      include: { provider: true },
    });

    logger.info({ connectionId }, 'SSO connection updated');

    return this.mapConnection(updated);
  }

  async deleteConnection(connectionId: string, organizationId: string): Promise<void> {
    const existing = await prisma.sSOConnection.findFirst({
      where: {
        id: connectionId,
        organizationId,
      },
    });

    if (!existing) {
      throw Errors.notFound('SSO connection not found');
    }

    await prisma.sSOConnection.delete({
      where: { id: connectionId },
    });

    logger.info({ connectionId }, 'SSO connection deleted');
  }

  async toggleConnection(
    connectionId: string,
    organizationId: string,
    enabled: boolean
  ): Promise<SSOConnection> {
    const existing = await prisma.sSOConnection.findFirst({
      where: {
        id: connectionId,
        organizationId,
      },
      include: { provider: true },
    });

    if (!existing) {
      throw Errors.notFound('SSO connection not found');
    }

    const updated = await prisma.sSOConnection.update({
      where: { id: connectionId },
      data: {
        status: enabled ? 'ACTIVE' : 'DISABLED',
      },
      include: { provider: true },
    });

    logger.info({ connectionId, enabled }, 'SSO connection toggled');

    return this.mapConnection(updated);
  }

  // ============================================================================
  // Connection Testing
  // ============================================================================

  async testConnection(connectionId: string, organizationId: string): Promise<TestConnectionResult> {
    const connection = await prisma.sSOConnection.findFirst({
      where: {
        id: connectionId,
        organizationId,
      },
      include: { provider: true },
    });

    if (!connection) {
      throw Errors.notFound('SSO connection not found');
    }

    await prisma.sSOConnection.update({
      where: { id: connectionId },
      data: { status: 'TESTING' },
    });

    const startTime = Date.now();
    const details: TestConnectionResult['details'] = {
      serverReachable: false,
      authenticationSuccessful: false,
      userAttributesRetrieved: false,
    };

    try {
      const protocol = connection.provider.protocol as SSOProtocol;

      if (protocol === 'SAML') {
        details.serverReachable = await this.testSAMLEndpoint(connection.ssoUrl!);
        details.certificateValid = this.validateCertificate(connection.certificate!);
      } else if (protocol === 'OIDC') {
        details.serverReachable = await this.testOIDCDiscovery(connection.discoveryUrl!);
      } else if (protocol === 'LDAP') {
        const config = this.decryptConfig(connection.config as Record<string, unknown>) as LDAPConfig;
        details.serverReachable = await this.testLDAPConnection(config);
      }

      const latencyMs = Date.now() - startTime;
      const success = details.serverReachable;

      await prisma.sSOConnection.update({
        where: { id: connectionId },
        data: {
          status: success ? 'ACTIVE' : 'FAILED',
          lastTestedAt: new Date(),
          errorMessage: success ? null : 'Connection test failed',
        },
      });

      logger.info({ connectionId, success, latencyMs }, 'SSO connection tested');

      return {
        success,
        latencyMs,
        details,
      };
    } catch (err) {
      const latencyMs = Date.now() - startTime;
      const error = err instanceof Error ? err.message : 'Unknown error';

      await prisma.sSOConnection.update({
        where: { id: connectionId },
        data: {
          status: 'FAILED',
          lastTestedAt: new Date(),
          lastErrorAt: new Date(),
          errorMessage: error,
        },
      });

      logger.error({ connectionId, error }, 'SSO connection test failed');

      return {
        success: false,
        latencyMs,
        error,
        details,
      };
    }
  }

  // ============================================================================
  // SSO Login Flow
  // ============================================================================

  async initiateLogin(request: SSOLoginRequest): Promise<SSOLoginResponse> {
    const connection = await prisma.sSOConnection.findUnique({
      where: { id: request.connectionId },
      include: { provider: true },
    });

    if (!connection) {
      throw Errors.notFound('SSO connection not found');
    }

    if (connection.status !== 'ACTIVE') {
      throw Errors.validation('SSO connection is not active');
    }

    // Generate state for CSRF protection
    const state = this.generateState();
    stateStore.set(state, {
      connectionId: request.connectionId,
      returnUrl: request.returnUrl,
      expiresAt: Date.now() + STATE_EXPIRY_MS,
    });

    // Record login attempt
    await this.recordLoginEvent(request.connectionId, request.email || 'unknown', 'LOGIN_ATTEMPT', true);

    const protocol = connection.provider.protocol as SSOProtocol;
    let redirectUrl: string;

    if (protocol === 'SAML') {
      redirectUrl = this.buildSAMLAuthnRequest(connection, state);
    } else if (protocol === 'OIDC') {
      redirectUrl = this.buildOIDCAuthorizationUrl(connection, state);
    } else {
      throw Errors.validation(`Protocol ${protocol} does not support browser-based login`);
    }

    logger.info({ connectionId: request.connectionId, protocol }, 'SSO login initiated');

    return { redirectUrl, state };
  }

  async handleCallback(data: SSOCallbackData): Promise<SSOLoginResult> {
    // Validate state
    const stateData = stateStore.get(data.state);
    if (!stateData) {
      return { success: false, error: 'Invalid or expired state', errorCode: 'INVALID_STATE' };
    }

    if (stateData.expiresAt < Date.now()) {
      stateStore.delete(data.state);
      return { success: false, error: 'State has expired', errorCode: 'STATE_EXPIRED' };
    }

    stateStore.delete(data.state);

    const connection = await prisma.sSOConnection.findUnique({
      where: { id: data.connectionId },
      include: { provider: true },
    });

    if (!connection) {
      return { success: false, error: 'Connection not found', errorCode: 'CONNECTION_NOT_FOUND' };
    }

    try {
      let userProfile: SSOUserProfile;
      const protocol = connection.provider.protocol as SSOProtocol;

      if (protocol === 'SAML' && data.samlResponse) {
        userProfile = await this.parseSAMLResponse(connection, data.samlResponse);
      } else if (protocol === 'OIDC' && data.code) {
        userProfile = await this.exchangeOIDCCode(connection, data.code);
      } else {
        return { success: false, error: 'Invalid callback data', errorCode: 'INVALID_CALLBACK' };
      }

      // Validate email domain
      if (connection.emailDomains.length > 0) {
        const emailDomain = userProfile.email.split('@')[1];
        if (!connection.emailDomains.includes(emailDomain)) {
          await this.recordLoginEvent(connection.id, userProfile.email, 'LOGIN_FAILURE', false, 'DOMAIN_NOT_ALLOWED');
          return { success: false, error: 'Email domain not allowed', errorCode: 'DOMAIN_NOT_ALLOWED' };
        }
      }

      // Find or create user
      const { user, isNewUser } = await this.findOrCreateUser(connection, userProfile);

      // Update connection stats
      await prisma.sSOConnection.update({
        where: { id: connection.id },
        data: {
          loginCount: { increment: 1 },
          lastLoginAt: new Date(),
        },
      });

      // Record success
      await this.recordLoginEvent(connection.id, userProfile.email, 'LOGIN_SUCCESS', true);

      logger.info({
        connectionId: connection.id,
        email: userProfile.email,
        isNewUser,
      }, 'SSO login successful');

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          isNewUser,
        },
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      await this.recordLoginEvent(connection.id, 'unknown', 'LOGIN_FAILURE', false, 'AUTHENTICATION_FAILED', error);
      
      logger.error({ connectionId: connection.id, error }, 'SSO callback failed');

      return { success: false, error, errorCode: 'AUTHENTICATION_FAILED' };
    }
  }

  // ============================================================================
  // Login Events
  // ============================================================================

  async getLoginEvents(
    connectionId: string,
    organizationId: string,
    options: { limit?: number; success?: boolean } = {}
  ): Promise<SSOLoginEvent[]> {
    // Verify access
    const connection = await prisma.sSOConnection.findFirst({
      where: { id: connectionId, organizationId },
    });

    if (!connection) {
      throw Errors.notFound('SSO connection not found');
    }

    const where: Prisma.SSOLoginEventWhereInput = { connectionId };
    if (options.success !== undefined) {
      where.success = options.success;
    }

    const events = await prisma.sSOLoginEvent.findMany({
      where,
      take: options.limit || 50,
      orderBy: { timestamp: 'desc' },
    });

    return events.map(e => ({
      id: e.id,
      connectionId: e.connectionId,
      email: e.email,
      eventType: e.eventType as SSOEventType,
      success: e.success,
      errorCode: e.errorCode || undefined,
      errorMessage: e.errorMessage || undefined,
      ipAddress: e.ipAddress || undefined,
      userAgent: e.userAgent || undefined,
      timestamp: e.timestamp,
    }));
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private mapConnection(connection: {
    id: string;
    organizationId: string;
    providerId: string;
    provider: { name: string; protocol: string };
    name: string;
    status: string;
    emailDomains: string[];
    jitProvisioning: boolean;
    defaultRole: string;
    loginCount: number;
    lastLoginAt: Date | null;
    lastTestedAt: Date | null;
    errorMessage: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): SSOConnection {
    return {
      id: connection.id,
      organizationId: connection.organizationId,
      providerId: connection.providerId,
      providerName: connection.provider.name,
      name: connection.name,
      protocol: connection.provider.protocol as SSOProtocol,
      status: connection.status as SSOConnectionStatus,
      emailDomains: connection.emailDomains,
      jitProvisioning: connection.jitProvisioning,
      defaultRole: connection.defaultRole as SSOConnection['defaultRole'],
      loginCount: connection.loginCount,
      lastLoginAt: connection.lastLoginAt || undefined,
      lastTestedAt: connection.lastTestedAt || undefined,
      errorMessage: connection.errorMessage || undefined,
      createdAt: connection.createdAt,
      updatedAt: connection.updatedAt,
    };
  }

  private validateConfig(protocol: SSOProtocol, config: SAMLConfig | OIDCConfig | LDAPConfig): void {
    if (protocol === 'SAML') {
      const saml = config as SAMLConfig;
      if (!saml.entityId || !saml.ssoUrl || !saml.certificate) {
        throw Errors.validation('SAML configuration requires entityId, ssoUrl, and certificate');
      }
    } else if (protocol === 'OIDC') {
      const oidc = config as OIDCConfig;
      if (!oidc.clientId || !oidc.clientSecret) {
        throw Errors.validation('OIDC configuration requires clientId and clientSecret');
      }
      if (!oidc.discoveryUrl && (!oidc.authorizationUrl || !oidc.tokenUrl)) {
        throw Errors.validation('OIDC requires discoveryUrl or both authorizationUrl and tokenUrl');
      }
    } else if (protocol === 'LDAP') {
      const ldap = config as LDAPConfig;
      if (!ldap.serverUrl || !ldap.bindDn || !ldap.baseDn) {
        throw Errors.validation('LDAP configuration requires serverUrl, bindDn, and baseDn');
      }
    }
  }

  private encryptConfig(config: unknown): Record<string, unknown> {
    // In production, use proper encryption (e.g., AWS KMS, HashiCorp Vault)
    // For now, just return the config as-is (would be encrypted in real implementation)
    return config as Record<string, unknown>;
  }

  private decryptConfig(config: Record<string, unknown>): Record<string, unknown> {
    // In production, decrypt the config
    return config;
  }

  private generateState(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  private async testSAMLEndpoint(ssoUrl: string): Promise<boolean> {
    try {
      const response = await fetch(ssoUrl, { method: 'HEAD' });
      return response.ok || response.status === 405; // Some IdPs don't support HEAD
    } catch {
      return false;
    }
  }

  private validateCertificate(certificate: string): boolean {
    // Basic certificate validation
    return certificate.includes('BEGIN CERTIFICATE') && certificate.includes('END CERTIFICATE');
  }

  private async testOIDCDiscovery(discoveryUrl: string): Promise<boolean> {
    try {
      const response = await fetch(discoveryUrl);
      if (!response.ok) return false;
      const config = await response.json();
      return !!config.authorization_endpoint && !!config.token_endpoint;
    } catch {
      return false;
    }
  }

  private async testLDAPConnection(config: LDAPConfig): Promise<boolean> {
    // Would use ldapjs or similar library in production
    // For now, just verify URL format
    return config.serverUrl.startsWith('ldap://') || config.serverUrl.startsWith('ldaps://');
  }

  private buildSAMLAuthnRequest(connection: { ssoUrl: string | null }, state: string): string {
    // In production, use a SAML library like saml2-js or passport-saml
    const params = new URLSearchParams({
      RelayState: state,
      // SAMLRequest would be generated here
    });
    return `${connection.ssoUrl}?${params.toString()}`;
  }

  private buildOIDCAuthorizationUrl(
    connection: { discoveryUrl: string | null; clientId: string | null },
    state: string
  ): string {
    // In production, fetch discovery document and use authorization_endpoint
    const params = new URLSearchParams({
      client_id: connection.clientId || '',
      response_type: 'code',
      scope: 'openid profile email',
      redirect_uri: 'https://skillforge.dev/api/v1/sso/callback',
      state,
    });

    // Would use discovered authorization_endpoint
    const authUrl = connection.discoveryUrl?.replace('/.well-known/openid-configuration', '/authorize') || '';
    return `${authUrl}?${params.toString()}`;
  }

  private async parseSAMLResponse(
    connection: { certificate: string | null },
    samlResponse: string
  ): Promise<SSOUserProfile> {
    // In production, use a SAML library to validate and parse the response
    // For now, return mock data
    return {
      email: 'user@example.com',
      displayName: 'SAML User',
      rawAttributes: { samlResponse },
    };
  }

  private async exchangeOIDCCode(
    connection: { clientId: string | null; clientSecret: string | null; discoveryUrl: string | null },
    code: string
  ): Promise<SSOUserProfile> {
    // In production, exchange code for tokens and fetch user info
    // For now, return mock data
    return {
      email: 'user@example.com',
      displayName: 'OIDC User',
      rawAttributes: { code },
    };
  }

  private async findOrCreateUser(
    connection: { organizationId: string; jitProvisioning: boolean; defaultRole: string },
    profile: SSOUserProfile
  ): Promise<{ user: { id: string; email: string; displayName: string }; isNewUser: boolean }> {
    // Look up existing user
    let user = await prisma.user.findUnique({
      where: { email: profile.email },
      select: { id: true, email: true, displayName: true },
    });

    let isNewUser = false;

    if (!user && connection.jitProvisioning) {
      // Just-in-time user provisioning
      user = await prisma.user.create({
        data: {
          email: profile.email,
          username: profile.email.split('@')[0] + '-' + uuidv4().substring(0, 8),
          displayName: profile.displayName || profile.email.split('@')[0],
        },
        select: { id: true, email: true, displayName: true },
      });

      // Add to organization
      await prisma.organizationMember.create({
        data: {
          organizationId: connection.organizationId,
          userId: user.id,
          role: connection.defaultRole as 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER',
        },
      });

      isNewUser = true;

      await this.recordLoginEvent(
        connection.organizationId,
        profile.email,
        'PROVISION_USER',
        true
      );
    }

    if (!user) {
      throw new Error('User not found and JIT provisioning is disabled');
    }

    return { user, isNewUser };
  }

  private async recordLoginEvent(
    connectionId: string,
    email: string,
    eventType: SSOEventType,
    success: boolean,
    errorCode?: string,
    errorMessage?: string
  ): Promise<void> {
    await prisma.sSOLoginEvent.create({
      data: {
        connectionId,
        email,
        eventType,
        success,
        errorCode,
        errorMessage,
      },
    });
  }
}

export const ssoHubService = new SSOHubService();
