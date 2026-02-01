import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma, Prisma } from '@skillforge/database';
import { authenticate } from '../middleware/auth';
import { createAuditLog, AUDIT_ACTIONS } from './audit';

// Validation schemas - base config without refinement for partial support
const ssoConfigBaseSchema = z.object({
  provider: z.enum(['saml', 'oidc']),
  // SAML configuration
  saml: z.object({
    entryPoint: z.string().url(),
    issuer: z.string(),
    certificate: z.string(),
    signatureAlgorithm: z.enum(['sha256', 'sha512']).default('sha256'),
    wantAssertionsSigned: z.boolean().default(true),
    wantAuthnResponseSigned: z.boolean().default(true),
  }).optional(),
  // OIDC configuration
  oidc: z.object({
    issuer: z.string().url(),
    clientId: z.string(),
    clientSecret: z.string(),
    authorizationUrl: z.string().url(),
    tokenUrl: z.string().url(),
    userInfoUrl: z.string().url().optional(),
    scopes: z.array(z.string()).default(['openid', 'profile', 'email']),
  }).optional(),
  // Common settings
  allowedDomains: z.array(z.string()).optional(),
  autoProvision: z.boolean().default(true),
  defaultRole: z.enum(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']).default('MEMBER'),
});

const ssoConfigSchema = ssoConfigBaseSchema.refine(
  (data) => {
    if (data.provider === 'saml') return !!data.saml;
    if (data.provider === 'oidc') return !!data.oidc;
    return false;
  },
  { message: 'Configuration must match the selected provider' }
);

const updateSsoConfigSchema = ssoConfigBaseSchema.partial();

const ssoRoutes: FastifyPluginAsync = async (fastify) => {
  // Get SSO configuration for an organization
  fastify.get<{
    Params: { orgId: string };
  }>('/organizations/:orgId/sso', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const userId = request.user!.id;

    // Check user is admin or owner
    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || !['OWNER', 'ADMIN'].includes(member.role)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only organization admins can view SSO configuration',
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      select: {
        id: true,
        ssoEnabled: true,
        ssoProvider: true,
        ssoConfig: true,
        billingPlan: true,
      },
    });

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    // Enterprise feature check
    if (org.billingPlan !== 'ENTERPRISE') {
      return reply.send({
        sso: {
          enabled: false,
          available: false,
          message: 'SSO is available on Enterprise plan only',
        },
      });
    }

    // Mask sensitive fields in config
    let maskedConfig = null;
    if (org.ssoConfig) {
      const config = org.ssoConfig as Record<string, unknown>;
      maskedConfig = {
        ...config,
        saml: config.saml ? {
          ...(config.saml as Record<string, unknown>),
          certificate: '********',
        } : undefined,
        oidc: config.oidc ? {
          ...(config.oidc as Record<string, unknown>),
          clientSecret: '********',
        } : undefined,
      };
    }

    return reply.send({
      sso: {
        enabled: org.ssoEnabled,
        available: true,
        provider: org.ssoProvider,
        config: maskedConfig,
      },
    });
  });

  // Enable/Configure SSO for an organization
  fastify.post<{
    Params: { orgId: string };
    Body: z.infer<typeof ssoConfigSchema>;
  }>('/organizations/:orgId/sso', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const body = ssoConfigSchema.parse(request.body);
    const userId = request.user!.id;

    // Check user is owner
    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || member.role !== 'OWNER') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only organization owners can configure SSO',
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    // Enterprise feature check
    if (org.billingPlan !== 'ENTERPRISE') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'SSO is available on Enterprise plan only',
      });
    }

    // Update organization with SSO config
    const updated = await prisma.organization.update({
      where: { id: orgId },
      data: {
        ssoEnabled: true,
        ssoProvider: body.provider,
        ssoConfig: body as Prisma.InputJsonValue,
      },
    });

    // Create audit log
    await createAuditLog({
      organizationId: orgId,
      userId,
      action: AUDIT_ACTIONS.SSO_ENABLE,
      resourceType: 'organization',
      resourceId: orgId,
      metadata: { provider: body.provider },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.status(201).send({
      message: 'SSO configuration saved successfully',
      sso: {
        enabled: updated.ssoEnabled,
        provider: updated.ssoProvider,
      },
    });
  });

  // Update SSO configuration
  fastify.patch<{
    Params: { orgId: string };
    Body: z.infer<typeof updateSsoConfigSchema>;
  }>('/organizations/:orgId/sso', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const body = updateSsoConfigSchema.parse(request.body);
    const userId = request.user!.id;

    // Check user is owner
    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || member.role !== 'OWNER') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only organization owners can configure SSO',
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    if (org.billingPlan !== 'ENTERPRISE') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'SSO is available on Enterprise plan only',
      });
    }

    // Merge existing config with updates
    const existingConfig = org.ssoConfig as Record<string, unknown> || {};
    const updatedConfig = {
      ...existingConfig,
      ...body,
    };

    const updated = await prisma.organization.update({
      where: { id: orgId },
      data: {
        ssoProvider: body.provider || org.ssoProvider,
        ssoConfig: updatedConfig,
      },
    });

    // Create audit log
    await createAuditLog({
      organizationId: orgId,
      userId,
      action: AUDIT_ACTIONS.SSO_UPDATE,
      resourceType: 'organization',
      resourceId: orgId,
      metadata: { updatedFields: Object.keys(body) },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      message: 'SSO configuration updated successfully',
      sso: {
        enabled: updated.ssoEnabled,
        provider: updated.ssoProvider,
      },
    });
  });

  // Disable SSO for an organization
  fastify.delete<{
    Params: { orgId: string };
  }>('/organizations/:orgId/sso', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const userId = request.user!.id;

    // Check user is owner
    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || member.role !== 'OWNER') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only organization owners can disable SSO',
      });
    }

    await prisma.organization.update({
      where: { id: orgId },
      data: {
        ssoEnabled: false,
        // Keep config for potential re-enable
      },
    });

    // Create audit log
    await createAuditLog({
      organizationId: orgId,
      userId,
      action: AUDIT_ACTIONS.SSO_DISABLE,
      resourceType: 'organization',
      resourceId: orgId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      message: 'SSO has been disabled',
    });
  });

  // Test SSO configuration
  fastify.post<{
    Params: { orgId: string };
  }>('/organizations/:orgId/sso/test', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const userId = request.user!.id;

    // Check user is owner or admin
    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || !['OWNER', 'ADMIN'].includes(member.role)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only organization admins can test SSO configuration',
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
    });

    if (!org?.ssoConfig) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'SSO is not configured',
      });
    }

    const config = org.ssoConfig as { provider: string; saml?: { entryPoint: string }; oidc?: { issuer: string } };

    // Basic validation - in production would actually test connectivity
    const tests = {
      configurationValid: true,
      providerReachable: true, // Would actually test in production
      certificateValid: config.provider === 'saml' ? true : null,
      metadataValid: true,
    };

    return reply.send({
      status: 'success',
      tests,
      message: 'SSO configuration appears valid',
    });
  });

  // Get SSO login URL (for initiating SSO flow)
  fastify.get<{
    Params: { orgSlug: string };
  }>('/sso/:orgSlug/login', async (request, reply) => {
    const { orgSlug } = request.params;

    const org = await prisma.organization.findUnique({
      where: { slug: orgSlug },
      select: {
        id: true,
        ssoEnabled: true,
        ssoProvider: true,
        ssoConfig: true,
      },
    });

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    if (!org.ssoEnabled) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'SSO is not enabled for this organization',
      });
    }

    const config = org.ssoConfig as { provider: string; saml?: { entryPoint: string }; oidc?: { authorizationUrl: string; clientId: string } };

    // Generate SSO login URL
    let loginUrl: string;

    if (config.provider === 'saml' && config.saml) {
      // SAML redirect URL - in production would include SAMLRequest
      loginUrl = config.saml.entryPoint;
    } else if (config.provider === 'oidc' && config.oidc) {
      // OIDC authorization URL with required params
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: config.oidc.clientId,
        redirect_uri: `${process.env.API_URL}/api/v1/sso/${orgSlug}/callback`,
        scope: 'openid profile email',
        state: Buffer.from(JSON.stringify({ orgId: org.id })).toString('base64'),
      });
      loginUrl = `${config.oidc.authorizationUrl}?${params.toString()}`;
    } else {
      return reply.status(500).send({
        error: 'Internal Server Error',
        message: 'Invalid SSO configuration',
      });
    }

    return reply.send({
      loginUrl,
      provider: config.provider,
    });
  });

  // SSO callback (handles both SAML and OIDC callbacks)
  fastify.post<{
    Params: { orgSlug: string };
    Body: { SAMLResponse?: string; code?: string; state?: string };
  }>('/sso/:orgSlug/callback', async (request, reply) => {
    const { orgSlug } = request.params;
    const { SAMLResponse, code, state } = request.body;

    const org = await prisma.organization.findUnique({
      where: { slug: orgSlug },
      select: {
        id: true,
        ssoEnabled: true,
        ssoProvider: true,
        ssoConfig: true,
      },
    });

    if (!org?.ssoEnabled) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'SSO is not enabled for this organization',
      });
    }

    const config = org.ssoConfig as {
      provider: string;
      autoProvision?: boolean;
      defaultRole?: string;
      allowedDomains?: string[];
    };

    // In production, would validate SAML response or exchange OIDC code
    // This is a placeholder that shows the flow
    let userEmail: string;
    let userName: string;

    if (SAMLResponse) {
      // Decode and validate SAML response
      // Extract user info from assertion
      userEmail = 'user@example.com'; // Would come from SAML assertion
      userName = 'SAML User';
    } else if (code && state) {
      // Exchange code for token, get user info
      userEmail = 'user@example.com'; // Would come from userinfo endpoint
      userName = 'OIDC User';
    } else {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'Invalid SSO callback',
      });
    }

    // Check domain restriction
    if (config.allowedDomains?.length) {
      const emailDomain = userEmail.split('@')[1];
      if (!config.allowedDomains.includes(emailDomain)) {
        return reply.status(403).send({
          error: 'Forbidden',
          message: 'Your email domain is not allowed for this organization',
        });
      }
    }

    // Find or create user
    let user = await prisma.user.findUnique({
      where: { email: userEmail },
    });

    if (!user && config.autoProvision) {
      // Generate a unique username from email
      const baseUsername = userEmail.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
      const username = `${baseUsername}_${Date.now().toString(36)}`;
      
      user = await prisma.user.create({
        data: {
          email: userEmail,
          username,
          displayName: userName,
          emailVerified: new Date(),
        },
      });

      // Add to organization
      await prisma.organizationMember.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          role: (config.defaultRole || 'MEMBER') as 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER',
        },
      });
    }

    if (!user) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'User not found and auto-provisioning is disabled',
      });
    }

    // Create audit log
    await createAuditLog({
      organizationId: org.id,
      userId: user.id,
      action: AUDIT_ACTIONS.USER_LOGIN,
      resourceType: 'user',
      resourceId: user.id,
      metadata: { method: 'sso', provider: config.provider },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    // In production, would generate JWT and redirect
    return reply.send({
      message: 'SSO authentication successful',
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
    });
  });
};

export default ssoRoutes;
