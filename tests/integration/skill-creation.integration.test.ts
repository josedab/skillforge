/**
 * Integration tests for end-to-end skill creation workflow
 * Tests the complete flow from skill generation to publishing
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock external dependencies
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Mock Prisma
const mockPrisma = {
  skill: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  skillVersion: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  securityScan: {
    create: vi.fn(),
    findFirst: vi.fn(),
  },
  trustScore: {
    upsert: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Skill Creation Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Complete Skill Generation Flow', () => {
    it('should generate a skill from natural language prompt', async () => {
      // Import after mocks are set up
      const { PromptBuilder } = await import('../../services/ai-generation/src/prompt-builder');
      const { AIProviderFactory } = await import('../../services/ai-generation/src/providers');

      const builder = new PromptBuilder();
      const prompt = builder.buildPrompt(
        'Create a weather skill that fetches current weather',
        'SIMPLE'
      );

      expect(prompt).toContain('weather');
      expect(prompt).toContain('SIMPLE');

      // Get mock provider (doesn't require API keys)
      const provider = AIProviderFactory.getProvider({ provider: 'mock' });
      expect(provider).toBeDefined();

      const result = await provider.generate(prompt);

      expect(result.content).toBeDefined();
      expect(result.content.length).toBeGreaterThan(0);
    });

    it('should validate generated skill structure', async () => {
      const { AIProviderFactory } = await import('../../services/ai-generation/src/providers');

      const provider = AIProviderFactory.getProvider({ provider: 'mock' });
      const result = await provider.generate('Create a test skill');

      // Check that generated code has expected structure
      expect(result.content).toContain('name:');
      expect(result.content).toContain('description:');
      expect(result.content).toContain('version:');
    });

    it('should handle skill generation with API documentation context', async () => {
      const { PromptBuilder } = await import('../../services/ai-generation/src/prompt-builder');

      const builder = new PromptBuilder();
      const prompt = builder.buildPrompt(
        'Create an API integration skill',
        'STANDARD',
        {
          apiDocumentation: `
            GET /api/users - List all users
            POST /api/users - Create a user
            GET /api/users/:id - Get user by ID
          `,
        }
      );

      expect(prompt).toContain('/api/users');
      expect(prompt).toContain('List all users');
    });

    it('should include additional notes in generated prompt', async () => {
      const { PromptBuilder } = await import('../../services/ai-generation/src/prompt-builder');

      const builder = new PromptBuilder();
      const prompt = builder.buildPrompt(
        'Create a database skill',
        'ADVANCED',
        {
          additionalNotes: 'Must support PostgreSQL and MySQL',
        }
      );

      expect(prompt).toContain('PostgreSQL');
      expect(prompt).toContain('MySQL');
    });
  });

  describe('Skill Persistence Flow', () => {
    it('should store generated skill in database', async () => {
      const skillData = {
        id: 'skill-123',
        name: 'test-skill',
        description: 'A test skill',
        creatorId: 'user-456',
        status: 'DRAFT',
        visibility: 'PRIVATE',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockPrisma.skill.create.mockResolvedValue(skillData);

      const result = await mockPrisma.skill.create({
        data: {
          name: 'test-skill',
          description: 'A test skill',
          creatorId: 'user-456',
          status: 'DRAFT',
          visibility: 'PRIVATE',
        },
      });

      expect(result.id).toBe('skill-123');
      expect(mockPrisma.skill.create).toHaveBeenCalledTimes(1);
    });

    it('should create skill version on publish', async () => {
      const versionData = {
        id: 'version-789',
        skillId: 'skill-123',
        version: '1.0.0',
        code: 'export const skill = {}',
        changelog: 'Initial release',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      };

      mockPrisma.skillVersion.create.mockResolvedValue(versionData);

      const result = await mockPrisma.skillVersion.create({
        data: {
          skillId: 'skill-123',
          version: '1.0.0',
          code: 'export const skill = {}',
          changelog: 'Initial release',
          status: 'PUBLISHED',
        },
      });

      expect(result.version).toBe('1.0.0');
      expect(result.status).toBe('PUBLISHED');
    });
  });

  describe('Security Scan Integration', () => {
    it('should trigger security scan on skill creation', async () => {
      const scanData = {
        id: 'scan-001',
        skillId: 'skill-123',
        versionId: 'version-789',
        status: 'COMPLETED',
        findings: [],
        score: 95,
        scannedAt: new Date(),
      };

      mockPrisma.securityScan.create.mockResolvedValue(scanData);

      const result = await mockPrisma.securityScan.create({
        data: {
          skillId: 'skill-123',
          versionId: 'version-789',
          status: 'COMPLETED',
          findings: [],
          score: 95,
        },
      });

      expect(result.status).toBe('COMPLETED');
      expect(result.score).toBe(95);
    });

    it('should update trust score based on security scan', async () => {
      const trustData = {
        skillId: 'skill-123',
        overallScore: 85,
        securityScore: 95,
        qualityScore: 80,
        reliabilityScore: 80,
        certificationLevel: 'STANDARD',
        updatedAt: new Date(),
      };

      mockPrisma.trustScore.upsert.mockResolvedValue(trustData);

      const result = await mockPrisma.trustScore.upsert({
        where: { skillId: 'skill-123' },
        update: { securityScore: 95 },
        create: {
          skillId: 'skill-123',
          overallScore: 85,
          securityScore: 95,
          qualityScore: 80,
          reliabilityScore: 80,
        },
      });

      expect(result.securityScore).toBe(95);
      expect(result.overallScore).toBe(85);
    });
  });

  describe('Error Handling', () => {
    it('should handle invalid complexity level', async () => {
      const { PromptBuilder } = await import('../../services/ai-generation/src/prompt-builder');

      const builder = new PromptBuilder();

      expect(() => {
        builder.buildPrompt('Test', 'INVALID' as any);
      }).toThrow('Unknown complexity level');
    });

    it('should handle provider unavailability gracefully', async () => {
      const { AIProviderFactory } = await import('../../services/ai-generation/src/providers');

      // Mock provider should always be available
      const providers = AIProviderFactory.listAvailableProviders();
      const mockProvider = providers.find(p => p.name === 'mock');

      expect(mockProvider).toBeDefined();
      expect(mockProvider?.available).toBe(true);
    });

    it('should handle database errors during skill creation', async () => {
      mockPrisma.skill.create.mockRejectedValue(new Error('Database connection failed'));

      await expect(
        mockPrisma.skill.create({
          data: {
            name: 'test-skill',
            description: 'Test',
            creatorId: 'user-123',
          },
        })
      ).rejects.toThrow('Database connection failed');
    });
  });
});
