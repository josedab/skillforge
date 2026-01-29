import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock prisma before imports
vi.mock('@skillforge/database', () => ({
  prisma: {
    apiKey: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from '@skillforge/database';
import { createApiKey, verifyApiKey, revokeApiKey, listApiKeys } from '../api-keys';

describe('API Keys', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('createApiKey', () => {
    it('should create an API key with correct format', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
        name: 'Test Key',
        keyHash: 'hash',
        keyPrefix: 'sf_abcdefgh',
        scopes: ['read'],
        expiresAt: null,
        createdAt: new Date(),
      };

      vi.mocked(prisma.apiKey.create).mockResolvedValue(mockApiKey as never);

      const result = await createApiKey({
        userId: 'user-123',
        name: 'Test Key',
        scopes: ['read'],
      });

      expect(result.id).toBe('key-123');
      expect(result.name).toBe('Test Key');
      expect(result.key).toMatch(/^sf_/); // Should start with sf_ prefix
      expect(result.keyPrefix).toBeDefined();
      expect(result.scopes).toEqual(['read']);
    });

    it('should set expiration when expiresInDays is provided', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
        name: 'Expiring Key',
        keyHash: 'hash',
        keyPrefix: 'sf_abcdefgh',
        scopes: ['read'],
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        createdAt: new Date(),
      };

      vi.mocked(prisma.apiKey.create).mockResolvedValue(mockApiKey as never);

      const result = await createApiKey({
        userId: 'user-123',
        name: 'Expiring Key',
        expiresInDays: 30,
      });

      expect(result.expiresAt).not.toBeNull();
    });

    it('should use default scopes when not provided', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
        name: 'Default Scopes Key',
        keyHash: 'hash',
        keyPrefix: 'sf_abcdefgh',
        scopes: ['read'],
        expiresAt: null,
        createdAt: new Date(),
      };

      vi.mocked(prisma.apiKey.create).mockResolvedValue(mockApiKey as never);

      await createApiKey({
        userId: 'user-123',
        name: 'Default Scopes Key',
      });

      expect(prisma.apiKey.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            scopes: ['read'],
          }),
        })
      );
    });
  });

  describe('verifyApiKey', () => {
    it('should verify valid API key', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
        keyHash: 'hash',
        scopes: ['read', 'write'],
        revokedAt: null,
        expiresAt: null,
        user: { id: 'user-123', email: 'test@example.com' },
      };

      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(mockApiKey as never);
      vi.mocked(prisma.apiKey.update).mockResolvedValue(mockApiKey as never);

      const result = await verifyApiKey('sf_validkey123456789012345678901234');

      expect(result.userId).toBe('user-123');
      expect(result.keyId).toBe('key-123');
      expect(result.scopes).toEqual(['read', 'write']);
    });

    it('should reject key without sf_ prefix', async () => {
      await expect(verifyApiKey('invalid_key')).rejects.toThrow();
    });

    it('should reject revoked key', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
        keyHash: 'hash',
        scopes: ['read'],
        revokedAt: new Date(),
        expiresAt: null,
        user: { id: 'user-123' },
      };

      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(mockApiKey as never);

      await expect(verifyApiKey('sf_revokedkey12345678901234567890123')).rejects.toThrow();
    });

    it('should reject expired key', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
        keyHash: 'hash',
        scopes: ['read'],
        revokedAt: null,
        expiresAt: new Date(Date.now() - 1000), // Expired
        user: { id: 'user-123' },
      };

      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(mockApiKey as never);

      await expect(verifyApiKey('sf_expiredkey12345678901234567890123')).rejects.toThrow();
    });

    it('should reject non-existent key', async () => {
      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(null);

      await expect(verifyApiKey('sf_nonexistent1234567890123456789012')).rejects.toThrow();
    });

    it('should update lastUsedAt on successful verification', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
        keyHash: 'hash',
        scopes: ['read'],
        revokedAt: null,
        expiresAt: null,
        user: { id: 'user-123' },
      };

      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(mockApiKey as never);
      vi.mocked(prisma.apiKey.update).mockResolvedValue(mockApiKey as never);

      await verifyApiKey('sf_validkey123456789012345678901234');

      expect(prisma.apiKey.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'key-123' },
          data: expect.objectContaining({
            lastUsedAt: expect.any(Date),
          }),
        })
      );
    });
  });

  describe('revokeApiKey', () => {
    it('should revoke existing key', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'user-123',
      };

      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(mockApiKey as never);
      vi.mocked(prisma.apiKey.update).mockResolvedValue(mockApiKey as never);

      await revokeApiKey('key-123', 'user-123');

      expect(prisma.apiKey.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'key-123' },
          data: expect.objectContaining({
            revokedAt: expect.any(Date),
          }),
        })
      );
    });

    it('should throw if key not found', async () => {
      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(null);

      await expect(revokeApiKey('nonexistent', 'user-123')).rejects.toThrow();
    });

    it('should throw if user does not own the key', async () => {
      const mockApiKey = {
        id: 'key-123',
        userId: 'other-user',
      };

      vi.mocked(prisma.apiKey.findUnique).mockResolvedValue(mockApiKey as never);

      await expect(revokeApiKey('key-123', 'user-123')).rejects.toThrow();
    });
  });

  describe('listApiKeys', () => {
    it('should list active keys for user', async () => {
      const mockKeys = [
        {
          id: 'key-1',
          name: 'Key 1',
          keyPrefix: 'sf_abc',
          scopes: ['read'],
          createdAt: new Date(),
          expiresAt: null,
          lastUsedAt: new Date(),
        },
        {
          id: 'key-2',
          name: 'Key 2',
          keyPrefix: 'sf_def',
          scopes: ['read', 'write'],
          createdAt: new Date(),
          expiresAt: null,
          lastUsedAt: null,
        },
      ];

      vi.mocked(prisma.apiKey.findMany).mockResolvedValue(mockKeys as never);

      const result = await listApiKeys('user-123');

      expect(result).toHaveLength(2);
      expect(prisma.apiKey.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId: 'user-123',
            revokedAt: null,
          },
        })
      );
    });

    it('should return empty array when user has no keys', async () => {
      vi.mocked(prisma.apiKey.findMany).mockResolvedValue([]);

      const result = await listApiKeys('user-123');

      expect(result).toHaveLength(0);
    });
  });
});
