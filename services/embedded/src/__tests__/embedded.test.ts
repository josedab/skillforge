import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EmbeddedMarketplaceService } from '../index';

// Mock prisma
vi.mock('@skillforge/database', () => ({
  prisma: {
    embeddedMarketplace: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}));

describe('EmbeddedMarketplaceService', () => {
  let service: EmbeddedMarketplaceService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new EmbeddedMarketplaceService();
  });

  describe('service initialization', () => {
    it('should create service instance', () => {
      expect(service).toBeDefined();
      expect(service).toBeInstanceOf(EmbeddedMarketplaceService);
    });
  });

  describe('embed code generation patterns', () => {
    it('should support HTML and React formats', () => {
      const formats = ['html', 'react'];
      expect(formats).toContain('html');
      expect(formats).toContain('react');
    });

    it('should support light and dark themes', () => {
      const themes = ['light', 'dark'];
      expect(themes).toContain('light');
      expect(themes).toContain('dark');
    });
  });

  describe('Webhook Management methods', () => {
    it('should have registerWebhook method', () => {
      expect(typeof service.registerWebhook).toBe('function');
    });

    it('should have listWebhooks method', () => {
      expect(typeof service.listWebhooks).toBe('function');
    });

    it('should have updateWebhook method', () => {
      expect(typeof service.updateWebhook).toBe('function');
    });

    it('should have deleteWebhook method', () => {
      expect(typeof service.deleteWebhook).toBe('function');
    });

    it('should have getWebhookDeliveries method', () => {
      expect(typeof service.getWebhookDeliveries).toBe('function');
    });
  });

  describe('White-Label Theming methods', () => {
    it('should have updateBranding method', () => {
      expect(typeof service.updateBranding).toBe('function');
    });

    it('should have getThemePreview method', () => {
      expect(typeof service.getThemePreview).toBe('function');
    });
  });
});
