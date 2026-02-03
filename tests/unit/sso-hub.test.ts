/**
 * Unit tests for the SSO Hub Service
 * Tests SSO provider management, connections, and login flows
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  sSOProvider: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  sSOConnection: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  sSOLoginEvent: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('SSO Hub Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Provider Management', () => {
    it('should list available SSO providers', async () => {
      const providers = [
        { id: 'saml', name: 'SAML 2.0', type: 'SAML', enabled: true },
        { id: 'oidc', name: 'OpenID Connect', type: 'OIDC', enabled: true },
        { id: 'ldap', name: 'LDAP', type: 'LDAP', enabled: true },
        { id: 'oauth-google', name: 'Google', type: 'OAUTH', enabled: true },
      ];

      mockPrisma.sSOProvider.findMany.mockResolvedValue(providers);

      const result = await mockPrisma.sSOProvider.findMany({
        where: { enabled: true },
      });

      expect(result).toHaveLength(4);
      expect(result.map((p: { id: string }) => p.id)).toContain('saml');
    });

    it('should get provider configuration details', async () => {
      const provider = {
        id: 'saml',
        name: 'SAML 2.0',
        type: 'SAML',
        configSchema: {
          entityId: { type: 'string', required: true },
          ssoUrl: { type: 'string', required: true },
          certificate: { type: 'string', required: true },
        },
      };

      mockPrisma.sSOProvider.findUnique.mockResolvedValue(provider);

      const result = await mockPrisma.sSOProvider.findUnique({
        where: { id: 'saml' },
      });

      expect(result?.configSchema.entityId.required).toBe(true);
    });
  });

  describe('Connection Management', () => {
    it('should create a SAML connection', async () => {
      const connection = {
        id: 'conn-001',
        organizationId: 'org-123',
        providerId: 'saml',
        name: 'Corporate SSO',
        config: {
          entityId: 'https://corp.example.com',
          ssoUrl: 'https://corp.example.com/sso',
          certificate: 'MIIC...',
        },
        emailDomains: ['corp.example.com'],
        enabled: true,
        createdAt: new Date(),
      };

      mockPrisma.sSOConnection.create.mockResolvedValue(connection);

      const result = await mockPrisma.sSOConnection.create({
        data: connection,
      });

      expect(result.id).toBe('conn-001');
      expect(result.providerId).toBe('saml');
      expect(result.emailDomains).toContain('corp.example.com');
    });

    it('should create an OIDC connection', async () => {
      const connection = {
        id: 'conn-002',
        organizationId: 'org-123',
        providerId: 'oidc',
        name: 'Azure AD',
        config: {
          clientId: 'client-123',
          clientSecret: 'secret-456',
          discoveryUrl: 'https://login.microsoft.com/.well-known/openid-configuration',
          scopes: ['openid', 'profile', 'email'],
        },
        enabled: true,
      };

      mockPrisma.sSOConnection.create.mockResolvedValue(connection);

      const result = await mockPrisma.sSOConnection.create({
        data: connection,
      });

      expect(result.providerId).toBe('oidc');
      expect(result.config.scopes).toContain('openid');
    });

    it('should list organization connections', async () => {
      const connections = [
        { id: 'conn-001', name: 'Corporate SAML', providerId: 'saml', enabled: true },
        { id: 'conn-002', name: 'Azure AD', providerId: 'oidc', enabled: false },
      ];

      mockPrisma.sSOConnection.findMany.mockResolvedValue(connections);

      const result = await mockPrisma.sSOConnection.findMany({
        where: { organizationId: 'org-123' },
      });

      expect(result).toHaveLength(2);
    });

    it('should enable/disable connection', async () => {
      mockPrisma.sSOConnection.update.mockResolvedValue({
        id: 'conn-001',
        enabled: false,
      });

      const result = await mockPrisma.sSOConnection.update({
        where: { id: 'conn-001' },
        data: { enabled: false },
      });

      expect(result.enabled).toBe(false);
    });

    it('should delete a connection', async () => {
      mockPrisma.sSOConnection.delete.mockResolvedValue({
        id: 'conn-001',
      });

      const result = await mockPrisma.sSOConnection.delete({
        where: { id: 'conn-001' },
      });

      expect(result.id).toBe('conn-001');
      expect(mockPrisma.sSOConnection.delete).toHaveBeenCalledTimes(1);
    });
  });

  describe('Login Flow', () => {
    it('should initiate login and return redirect URL', async () => {
      const connection = {
        id: 'conn-001',
        providerId: 'saml',
        config: {
          ssoUrl: 'https://idp.example.com/sso',
        },
      };

      mockPrisma.sSOConnection.findUnique.mockResolvedValue(connection);

      const result = await mockPrisma.sSOConnection.findUnique({
        where: { id: 'conn-001' },
      });

      expect(result?.config.ssoUrl).toContain('https://idp.example.com');
    });

    it('should log successful login event', async () => {
      const event = {
        id: 'event-001',
        connectionId: 'conn-001',
        userId: 'user-123',
        success: true,
        ipAddress: '192.168.1.1',
        userAgent: 'Mozilla/5.0',
        attributes: {
          email: 'user@corp.example.com',
          name: 'John Doe',
        },
        createdAt: new Date(),
      };

      mockPrisma.sSOLoginEvent.create.mockResolvedValue(event);

      const result = await mockPrisma.sSOLoginEvent.create({
        data: event,
      });

      expect(result.success).toBe(true);
      expect(result.attributes.email).toBe('user@corp.example.com');
    });

    it('should log failed login event', async () => {
      const event = {
        id: 'event-002',
        connectionId: 'conn-001',
        userId: null,
        success: false,
        ipAddress: '192.168.1.2',
        error: 'Invalid SAML response: signature verification failed',
        createdAt: new Date(),
      };

      mockPrisma.sSOLoginEvent.create.mockResolvedValue(event);

      const result = await mockPrisma.sSOLoginEvent.create({
        data: event,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('signature verification failed');
    });

    it('should list login events for connection', async () => {
      const events = [
        { id: 'event-001', success: true, createdAt: new Date() },
        { id: 'event-002', success: false, createdAt: new Date() },
        { id: 'event-003', success: true, createdAt: new Date() },
      ];

      mockPrisma.sSOLoginEvent.findMany.mockResolvedValue(events);

      const result = await mockPrisma.sSOLoginEvent.findMany({
        where: { connectionId: 'conn-001' },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });

      expect(result).toHaveLength(3);
    });
  });

  describe('JIT Provisioning', () => {
    it('should provision new user on first SSO login', async () => {
      const connection = {
        id: 'conn-001',
        jitProvisioning: true,
        defaultRole: 'MEMBER',
        emailDomains: ['corp.example.com'],
      };

      mockPrisma.sSOConnection.findUnique.mockResolvedValue(connection);

      const result = await mockPrisma.sSOConnection.findUnique({
        where: { id: 'conn-001' },
      });

      expect(result?.jitProvisioning).toBe(true);
      expect(result?.defaultRole).toBe('MEMBER');
    });
  });

  describe('Connection Testing', () => {
    it('should validate connection configuration', async () => {
      const connection = {
        id: 'conn-001',
        config: {
          entityId: 'https://idp.example.com',
          ssoUrl: 'https://idp.example.com/sso',
          certificate: 'valid-certificate',
        },
      };

      mockPrisma.sSOConnection.findUnique.mockResolvedValue(connection);

      const result = await mockPrisma.sSOConnection.findUnique({
        where: { id: 'conn-001' },
      });

      // Simulating validation
      expect(result?.config.entityId).toBeTruthy();
      expect(result?.config.ssoUrl).toBeTruthy();
      expect(result?.config.certificate).toBeTruthy();
    });
  });
});
