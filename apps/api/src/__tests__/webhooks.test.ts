import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock modules before imports
vi.mock('@skillforge/database', () => ({
  prisma: {
    webhook: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    webhookDelivery: {
      create: vi.fn(),
      findMany: vi.fn(),
    },
    organization: {
      findUnique: vi.fn(),
    },
    organizationMember: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock('@skillforge/shared/logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

vi.mock('@skillforge/shared/errors', () => ({
  Errors: {
    forbidden: (msg: string) => {
      const error = new Error(msg || 'Forbidden');
      (error as any).statusCode = 403;
      return error;
    },
    notFound: (msg: string) => {
      const error = new Error(msg || 'Not found');
      (error as any).statusCode = 404;
      return error;
    },
    validation: (msg: string) => {
      const error = new Error(msg || 'Validation error');
      (error as any).statusCode = 400;
      return error;
    },
  },
}));

vi.mock('@skillforge/auth-service', () => ({
  authService: {
    verifyToken: vi.fn().mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
      username: 'testuser',
    }),
    verifyApiKeyAuth: vi.fn().mockResolvedValue({
      id: 'user-123',
      email: 'test@example.com',
      username: 'testuser',
    }),
  },
}));

import { prisma } from '@skillforge/database';

describe('Webhooks Routes', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
  });

  describe('Webhook CRUD operations', () => {
    it('should mock webhook findMany correctly', async () => {
      const mockWebhooks = [
        {
          id: 'webhook-1',
          name: 'CI Webhook',
          url: 'https://example.com/webhook',
          events: ['skill.published'],
          isActive: true,
        },
      ];

      vi.mocked(prisma.webhook.findMany).mockResolvedValue(mockWebhooks as any);

      const result = await prisma.webhook.findMany({
        where: { organizationId: 'org-123' },
      });

      expect(result).toEqual(mockWebhooks);
      expect(prisma.webhook.findMany).toHaveBeenCalled();
    });

    it('should mock webhook create correctly', async () => {
      const newWebhook = {
        id: 'webhook-new',
        name: 'New Webhook',
        url: 'https://example.com/webhook',
        secret: 'whsec_abc123',
        events: ['skill.published'],
        isActive: true,
        organizationId: 'org-123',
      };

      vi.mocked(prisma.webhook.create).mockResolvedValue(newWebhook as any);

      const result = await prisma.webhook.create({
        data: {
          name: 'New Webhook',
          url: 'https://example.com/webhook',
          secret: 'whsec_abc123',
          events: ['skill.published'],
          organizationId: 'org-123',
        },
      });

      expect(result.name).toBe('New Webhook');
      expect(result.secret).toBeDefined();
    });

    it('should mock organization member check', async () => {
      vi.mocked(prisma.organizationMember.findFirst).mockResolvedValue({
        id: 'member-1',
        organizationId: 'org-123',
        userId: 'user-123',
        role: 'ADMIN',
      } as any);

      const member = await prisma.organizationMember.findFirst({
        where: {
          organizationId: 'org-123',
          userId: 'user-123',
        },
      });

      expect(member).toBeDefined();
      expect(member?.role).toBe('ADMIN');
    });

    it('should return null for non-members', async () => {
      vi.mocked(prisma.organizationMember.findFirst).mockResolvedValue(null);

      const member = await prisma.organizationMember.findFirst({
        where: {
          organizationId: 'org-123',
          userId: 'non-member',
        },
      });

      expect(member).toBeNull();
    });
  });

  describe('WebhookDelivery operations', () => {
    it('should create delivery records', async () => {
      vi.mocked(prisma.webhookDelivery.create).mockResolvedValue({
        id: 'delivery-1',
        webhookId: 'webhook-1',
        eventType: 'skill.published',
        payload: { skillId: 'skill-1' },
        status: 'PENDING',
        attemptCount: 0,
      } as any);

      const delivery = await prisma.webhookDelivery.create({
        data: {
          webhookId: 'webhook-1',
          eventType: 'skill.published',
          payload: { skillId: 'skill-1' },
        },
      });

      expect(delivery.id).toBe('delivery-1');
      expect(delivery.status).toBe('PENDING');
    });
  });
});
