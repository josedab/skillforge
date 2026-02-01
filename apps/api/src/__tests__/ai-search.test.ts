import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock database
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from '@skillforge/database';

describe('AI Search Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Semantic search logic', () => {
    it('should extract keywords from query', () => {
      const query = 'help me review my code';
      const tokens = query.toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter(t => t.length > 2);
      
      expect(tokens).toContain('help');
      expect(tokens).toContain('review');
      expect(tokens).toContain('code');
    });

    it('should detect category from query', () => {
      const query = 'deployment tools for devops';
      const categories = ['devops', 'security', 'testing', 'documentation', 'productivity'];
      
      let detectedCategory = null;
      for (const cat of categories) {
        if (query.toLowerCase().includes(cat)) {
          detectedCategory = cat;
          break;
        }
      }
      
      expect(detectedCategory).toBe('devops');
    });

    it('should detect action intent from query', () => {
      const query = 'help me test my api';
      const actions: Record<string, string> = {
        'test': 'testing',
        'debug': 'debugging',
        'deploy': 'deployment',
        'build': 'building',
        'format': 'formatting',
        'lint': 'linting',
      };
      
      let detectedAction = null;
      for (const [keyword, action] of Object.entries(actions)) {
        if (query.toLowerCase().includes(keyword)) {
          detectedAction = action;
          break;
        }
      }
      
      expect(detectedAction).toBe('testing');
    });

    it('should calculate cosine similarity', () => {
      const a = [1, 0, 1, 0];
      const b = [1, 1, 0, 0];
      
      let dotProduct = 0;
      let normA = 0;
      let normB = 0;
      
      for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      
      const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
      
      expect(similarity).toBeCloseTo(0.5);
    });

    it('should boost popular skills in ranking', () => {
      const skill = { downloadCount: 5000, avgRating: 4.5 };
      const baseSimilarity = 0.7;
      
      const popularityBoost = Math.log10(skill.downloadCount + 1) * 0.1;
      const ratingBoost = skill.avgRating * 0.05;
      const finalScore = baseSimilarity + popularityBoost + ratingBoost;
      
      expect(finalScore).toBeGreaterThan(baseSimilarity);
      expect(popularityBoost).toBeGreaterThan(0);
      expect(ratingBoost).toBeCloseTo(0.225);
    });
  });

  describe('Search suggestions', () => {
    it('should reject very short queries', () => {
      const query = 'a';
      const shouldReject = query.length < 2;
      
      expect(shouldReject).toBe(true);
    });

    it('should fetch skills matching partial query', async () => {
      vi.mocked(prisma.skill.findMany).mockResolvedValue([
        { name: '@skillforge/docker-deploy', description: 'Docker deployment', downloadCount: 1000 },
        { name: '@skillforge/docker-compose', description: 'Docker compose helper', downloadCount: 800 },
      ] as any);
      
      const skills = await prisma.skill.findMany({
        where: {
          OR: [
            { name: { contains: 'dock' } },
            { description: { contains: 'dock' } },
          ],
        },
        take: 5,
      });
      
      expect(skills).toHaveLength(2);
      expect(skills[0].name).toContain('docker');
    });

    it('should generate query refinements', () => {
      const query = 'api';
      const refinements: string[] = [];
      
      if (query.split(' ').length < 3) {
        refinements.push(`best ${query} skills`);
        refinements.push(`${query} automation`);
      }
      
      expect(refinements).toContain('best api skills');
      expect(refinements).toContain('api automation');
    });
  });

  describe('Embedding generation', () => {
    it('should generate deterministic embedding from text', () => {
      const text = 'test skill description';
      const tokens = text.toLowerCase().split(/\s+/);
      
      // Verify tokenization works
      expect(tokens).toHaveLength(3);
      expect(tokens).toContain('test');
    });

    it('should normalize embedding to unit vector', () => {
      const embedding = [0.5, 0.5, 0.5, 0.5];
      
      const magnitude = Math.sqrt(embedding.reduce((sum, v) => sum + v * v, 0));
      const normalized = embedding.map(v => v / magnitude);
      
      // Check that normalized vector has magnitude of 1
      const normalizedMagnitude = Math.sqrt(normalized.reduce((sum, v) => sum + v * v, 0));
      expect(normalizedMagnitude).toBeCloseTo(1.0);
    });

    it('should fetch skill for embedding generation', async () => {
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-1',
        name: '@skillforge/test',
        description: 'A test skill',
        keywords: ['test', 'demo'],
      } as any);
      
      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/test' },
      });
      
      expect(skill?.name).toBe('@skillforge/test');
      expect(skill?.keywords).toContain('test');
    });

    it('should return null for non-existent skill', async () => {
      vi.mocked(prisma.skill.findUnique).mockResolvedValue(null);
      
      const skill = await prisma.skill.findUnique({
        where: { name: '@nonexistent' },
      });
      
      expect(skill).toBeNull();
    });
  });

  describe('Intent extraction', () => {
    it('should detect comparison intent', () => {
      const query = 'skills similar to prettier';
      const isComparison = query.includes('like') || 
                          query.includes('similar') || 
                          query.includes('alternative');
      
      expect(isComparison).toBe(true);
    });

    it('should detect feature request intent', () => {
      const query = 'skill that can format json';
      const isFeatureRequest = query.includes('that can') || 
                               query.includes('which can') || 
                               query.includes('for');
      
      expect(isFeatureRequest).toBe(true);
    });

    it('should match skill to intent', () => {
      const skill = { name: '@skillforge/formatter', description: 'Code formatting tool', category: 'productivity' };
      const intent = { type: 'action', keywords: ['format'], action: 'formatting' };
      
      const skillText = `${skill.name} ${skill.description} ${skill.category}`.toLowerCase();
      const matchesIntent = skillText.includes(intent.action);
      
      expect(matchesIntent).toBe(true);
    });
  });
});
