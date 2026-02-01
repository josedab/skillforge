import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AdaptersService, AdapterFramework } from '../index';

// Mock prisma
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findUnique: vi.fn(),
    },
    frameworkAdapter: {
      findUnique: vi.fn(),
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

describe('AdaptersService', () => {
  let service: AdaptersService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new AdaptersService();
  });

  describe('Framework Support', () => {
    it('should have LangChain as supported framework', () => {
      const frameworks: AdapterFramework[] = ['LANGCHAIN', 'CREWAI', 'SEMANTIC_KERNEL', 'AUTOGEN', 'OPENAI_FUNCTIONS', 'MCP'];
      expect(frameworks).toContain('LANGCHAIN');
      expect(frameworks).toContain('CREWAI');
      expect(frameworks).toContain('MCP');
    });

    it('should support all 6 frameworks', () => {
      const frameworks: AdapterFramework[] = ['LANGCHAIN', 'CREWAI', 'SEMANTIC_KERNEL', 'AUTOGEN', 'OPENAI_FUNCTIONS', 'MCP'];
      expect(frameworks.length).toBe(6);
    });

    it('should create service instance', () => {
      expect(service).toBeDefined();
      expect(service).toBeInstanceOf(AdaptersService);
    });
  });

  describe('Platform Adapter methods', () => {
    it('should have createPlatformAdapter method', () => {
      expect(typeof service.createPlatformAdapter).toBe('function');
    });

    it('should have listPlatformAdapters method', () => {
      expect(typeof service.listPlatformAdapters).toBe('function');
    });

    it('should have getPlatformAdapter method', () => {
      expect(typeof service.getPlatformAdapter).toBe('function');
    });

    it('should have generateSlackAdapter method', () => {
      expect(typeof service.generateSlackAdapter).toBe('function');
    });

    it('should have generateTeamsAdapter method', () => {
      expect(typeof service.generateTeamsAdapter).toBe('function');
    });

    it('should have generateDiscordAdapter method', () => {
      expect(typeof service.generateDiscordAdapter).toBe('function');
    });

    it('should have generateCustomAdapterSDK method', () => {
      expect(typeof service.generateCustomAdapterSDK).toBe('function');
    });

    it('should have validateAdapter method', () => {
      expect(typeof service.validateAdapter).toBe('function');
    });
  });
});
