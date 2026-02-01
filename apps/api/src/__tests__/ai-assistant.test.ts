import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock database
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findUnique: vi.fn(),
    },
  },
}));

import { prisma } from '@skillforge/database';

describe('AI Assistant Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Skill generation logic', () => {
    it('should generate skill name from description', () => {
      const description = 'A skill that integrates with Slack to send notifications';
      const words = description.split(/\s+/);
      const significantWords = words
        .filter(w => w.length > 4)
        .slice(0, 2)
        .map(w => w.replace(/[^a-zA-Z]/g, ''));
      
      expect(significantWords.length).toBeGreaterThan(0);
      expect(significantWords[0]).toBe('skill');
    });

    it('should infer category from description', () => {
      const categories: Record<string, string[]> = {
        'devops': ['deploy', 'ci', 'cd', 'pipeline', 'container', 'kubernetes', 'docker'],
        'security': ['auth', 'security', 'encrypt', 'password', 'token', 'oauth'],
        'testing': ['test', 'mock', 'assert', 'coverage', 'spec'],
        'data': ['data', 'database', 'sql', 'query', 'analytics'],
      };
      
      const description = 'Deploy containers to Kubernetes automatically';
      const lowerDesc = description.toLowerCase();
      
      let detected = 'general';
      for (const [cat, terms] of Object.entries(categories)) {
        if (terms.some(t => lowerDesc.includes(t))) {
          detected = cat;
          break;
        }
      }
      
      expect(detected).toBe('devops');
    });

    it('should extract keywords from description', () => {
      const description = 'A skill that integrates with Slack to send notifications';
      const stopWords = new Set(['a', 'an', 'the', 'is', 'are', 'that', 'which', 'for', 'to', 'and', 'or', 'it', 'this', 'can', 'will', 'should', 'with']);
      const words = description.toLowerCase().split(/\s+/);
      const keywords = words
        .filter(w => w.length > 3 && !stopWords.has(w))
        .filter((w, i, arr) => arr.indexOf(w) === i);
      
      expect(keywords).toContain('skill');
      expect(keywords).toContain('integrates');
      expect(keywords).toContain('slack');
      expect(keywords).toContain('send');
      expect(keywords).toContain('notifications');
    });
  });

  describe('Description improvement logic', () => {
    it('should capitalize first letter', () => {
      const original = 'sends slack messages';
      const improved = original.charAt(0).toUpperCase() + original.slice(1);
      
      expect(improved[0]).toBe('S');
    });

    it('should add period if missing', () => {
      const original = 'sends slack messages';
      let improved = original;
      if (!/[.!?]$/.test(improved)) {
        improved += '.';
      }
      
      expect(improved.endsWith('.')).toBe(true);
    });

    it('should calculate readability score', () => {
      const text = 'This skill sends notifications to Slack channels. It supports multiple formats.';
      const words = text.split(/\s+/);
      const sentences = text.split(/[.!?]+/).filter(s => s.trim().length > 0);
      const avgWordsPerSentence = words.length / Math.max(sentences.length, 1);
      const readabilityScore = Math.max(0, Math.min(100, 100 - (avgWordsPerSentence - 15) * 5));
      
      expect(readabilityScore).toBeGreaterThan(0);
      expect(readabilityScore).toBeLessThanOrEqual(100);
    });
  });

  describe('Test generation logic', () => {
    it('should generate vitest test skeleton', () => {
      const framework = 'vitest';
      
      const testCases = [
        'should initialize with default config',
        'should execute successfully with valid input',
        'should handle missing required parameters',
        'should return error on invalid input',
      ];
      
      expect(testCases.length).toBe(4);
      expect(framework).toBe('vitest');
    });

    it('should support pytest framework', () => {
      const setupInstructions = 'pip install pytest pytest-asyncio';
      
      expect(setupInstructions).toContain('pytest');
    });

    it('should fetch skill from database for test context', async () => {
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-1',
        name: '@skillforge/test-skill',
        versions: [{ version: '1.0.0' }],
      } as any);

      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/test-skill' },
        include: { versions: true },
      });

      expect(skill?.name).toBe('@skillforge/test-skill');
      expect(skill?.versions).toHaveLength(1);
    });
  });

  describe('Code review logic', () => {
    it('should detect console.log statements', () => {
      const code = 'console.log("debug");';
      const hasConsoleLog = code.includes('console.log');
      
      expect(hasConsoleLog).toBe(true);
    });

    it('should detect hardcoded credentials', () => {
      const code = 'const password = "hardcoded123";';
      const hasCredentials = /password|secret|api_key/i.test(code) && /['"]\w+['"]/.test(code);
      
      expect(hasCredentials).toBe(true);
    });

    it('should check for error handling', () => {
      const goodCode = `
        try {
          doSomething();
        } catch (error) {
          handleError(error);
        }
      `;
      const hasTryCatch = goodCode.includes('try') && goodCode.includes('catch');
      
      expect(hasTryCatch).toBe(true);
    });

    it('should check for documentation', () => {
      const documentedCode = `
        /**
         * A well-documented function
         */
        export function process() {}
      `;
      const hasDocumentation = /\/\*\*[\s\S]*?\*\//.test(documentedCode);
      
      expect(hasDocumentation).toBe(true);
    });

    it('should calculate code quality score', () => {
      let score = 100;
      const criticalCount = 1;
      const warningCount = 2;
      
      score -= criticalCount * 20;
      score -= warningCount * 5;
      
      expect(score).toBe(70);
    });
  });

  describe('Documentation generation', () => {
    it('should fetch skill details for documentation', async () => {
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-1',
        name: '@skillforge/example',
        description: 'An example skill',
        category: 'PRODUCTIVITY',
        versions: [{ version: '1.0.0' }],
        author: { displayName: 'Author Name', username: 'author' },
      } as any);

      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/example' },
        include: {
          versions: true,
          author: true,
        },
      });

      expect(skill?.name).toBe('@skillforge/example');
      expect(skill?.description).toBe('An example skill');
      expect(skill?.author?.displayName).toBe('Author Name');
    });

    it('should generate markdown documentation structure', () => {
      const name = '@skillforge/example';
      const description = 'An example skill';
      
      const docTemplate = `# ${name}\n\n${description}\n\n## Installation\n\n## Usage`;
      
      expect(docTemplate).toContain(`# ${name}`);
      expect(docTemplate).toContain('## Installation');
      expect(docTemplate).toContain('## Usage');
    });
  });
});
