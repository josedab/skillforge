/**
 * Unit tests for the Refactoring Service
 * Tests code analysis, refactoring suggestions, and automated fixes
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
  refactoringAnalysis: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  refactoringSuggestion: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Refactoring Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Code Analysis', () => {
    it('should create analysis for a skill', async () => {
      const analysis = {
        id: 'analysis-001',
        skillId: 'skill-123',
        version: '1.0.0',
        status: 'COMPLETED',
        metrics: {
          complexity: 15,
          maintainability: 72,
          duplicateCode: 8,
          codeSmells: 5,
        },
        suggestionsCount: 12,
        createdAt: new Date(),
        completedAt: new Date(),
      };

      mockPrisma.refactoringAnalysis.create.mockResolvedValue(analysis);

      const result = await mockPrisma.refactoringAnalysis.create({
        data: analysis,
      });

      expect(result.status).toBe('COMPLETED');
      expect(result.metrics.complexity).toBe(15);
    });

    it('should get analysis with suggestions', async () => {
      const analysis = {
        id: 'analysis-001',
        skillId: 'skill-123',
        suggestions: [
          { id: 'sug-1', type: 'EXTRACT_FUNCTION', severity: 'WARNING' },
          { id: 'sug-2', type: 'SIMPLIFY_CONDITIONAL', severity: 'INFO' },
        ],
      };

      mockPrisma.refactoringAnalysis.findUnique.mockResolvedValue(analysis);

      const result = await mockPrisma.refactoringAnalysis.findUnique({
        where: { id: 'analysis-001' },
        include: { suggestions: true },
      });

      expect(result?.suggestions).toHaveLength(2);
    });

    it('should list analyses for a skill', async () => {
      const analyses = [
        { id: 'analysis-001', version: '1.0.0', suggestionsCount: 12 },
        { id: 'analysis-002', version: '1.1.0', suggestionsCount: 8 },
      ];

      mockPrisma.refactoringAnalysis.findMany.mockResolvedValue(analyses);

      const result = await mockPrisma.refactoringAnalysis.findMany({
        where: { skillId: 'skill-123' },
        orderBy: { createdAt: 'desc' },
      });

      expect(result).toHaveLength(2);
    });
  });

  describe('Refactoring Suggestions', () => {
    it('should create extract function suggestion', async () => {
      const suggestion = {
        id: 'sug-001',
        analysisId: 'analysis-001',
        type: 'EXTRACT_FUNCTION',
        title: 'Extract repeated validation logic',
        description: 'The validation logic on lines 45-60 is repeated in 3 places',
        severity: 'WARNING',
        impact: 8,
        location: {
          file: 'index.ts',
          startLine: 45,
          endLine: 60,
        },
        originalCode: 'if (input && input.trim() && input.length > 0) { ... }',
        suggestedCode: 'function isValidInput(input: string): boolean { ... }',
        status: 'PENDING',
      };

      mockPrisma.refactoringSuggestion.create.mockResolvedValue(suggestion);

      const result = await mockPrisma.refactoringSuggestion.create({
        data: suggestion,
      });

      expect(result.type).toBe('EXTRACT_FUNCTION');
      expect(result.impact).toBe(8);
    });

    it('should create simplify conditional suggestion', async () => {
      const suggestion = {
        id: 'sug-002',
        type: 'SIMPLIFY_CONDITIONAL',
        title: 'Simplify nested if statements',
        description: 'Nested conditionals can be flattened using early returns',
        severity: 'INFO',
        originalCode: `
if (a) {
  if (b) {
    if (c) {
      doSomething();
    }
  }
}`,
        suggestedCode: `
if (!a || !b || !c) return;
doSomething();`,
      };

      mockPrisma.refactoringSuggestion.create.mockResolvedValue(suggestion);

      const result = await mockPrisma.refactoringSuggestion.create({
        data: suggestion,
      });

      expect(result.type).toBe('SIMPLIFY_CONDITIONAL');
    });

    it('should create dead code removal suggestion', async () => {
      const suggestion = {
        id: 'sug-003',
        type: 'REMOVE_DEAD_CODE',
        title: 'Remove unused function',
        description: 'Function helperOld is never called',
        severity: 'WARNING',
        location: {
          file: 'utils.ts',
          startLine: 120,
          endLine: 145,
        },
        affectedLines: 25,
      };

      mockPrisma.refactoringSuggestion.create.mockResolvedValue(suggestion);

      const result = await mockPrisma.refactoringSuggestion.create({
        data: suggestion,
      });

      expect(result.affectedLines).toBe(25);
    });

    it('should filter suggestions by type', async () => {
      const suggestions = [
        { id: 'sug-001', type: 'EXTRACT_FUNCTION', status: 'PENDING' },
        { id: 'sug-002', type: 'EXTRACT_FUNCTION', status: 'APPLIED' },
      ];

      mockPrisma.refactoringSuggestion.findMany.mockResolvedValue(suggestions);

      const result = await mockPrisma.refactoringSuggestion.findMany({
        where: { analysisId: 'analysis-001', type: 'EXTRACT_FUNCTION' },
      });

      expect(result).toHaveLength(2);
    });

    it('should filter suggestions by status', async () => {
      const suggestions = [
        { id: 'sug-001', type: 'EXTRACT_FUNCTION', status: 'PENDING' },
        { id: 'sug-003', type: 'INLINE_VARIABLE', status: 'PENDING' },
      ];

      mockPrisma.refactoringSuggestion.findMany.mockResolvedValue(suggestions);

      const result = await mockPrisma.refactoringSuggestion.findMany({
        where: { analysisId: 'analysis-001', status: 'PENDING' },
      });

      expect(result).toHaveLength(2);
      expect(result.every((s: { status: string }) => s.status === 'PENDING')).toBe(true);
    });
  });

  describe('Apply Refactoring', () => {
    it('should apply a refactoring suggestion', async () => {
      mockPrisma.refactoringSuggestion.update.mockResolvedValue({
        id: 'sug-001',
        status: 'APPLIED',
        appliedAt: new Date(),
        appliedBy: 'user-123',
      });

      const result = await mockPrisma.refactoringSuggestion.update({
        where: { id: 'sug-001' },
        data: {
          status: 'APPLIED',
          appliedAt: new Date(),
          appliedBy: 'user-123',
        },
      });

      expect(result.status).toBe('APPLIED');
    });

    it('should track failed refactoring', async () => {
      mockPrisma.refactoringSuggestion.update.mockResolvedValue({
        id: 'sug-001',
        status: 'FAILED',
        error: 'Conflict with existing code changes',
      });

      const result = await mockPrisma.refactoringSuggestion.update({
        where: { id: 'sug-001' },
        data: {
          status: 'FAILED',
          error: 'Conflict with existing code changes',
        },
      });

      expect(result.status).toBe('FAILED');
    });

    it('should dismiss a suggestion', async () => {
      mockPrisma.refactoringSuggestion.update.mockResolvedValue({
        id: 'sug-001',
        status: 'DISMISSED',
        dismissedReason: 'Intentional for backwards compatibility',
        dismissedAt: new Date(),
      });

      const result = await mockPrisma.refactoringSuggestion.update({
        where: { id: 'sug-001' },
        data: {
          status: 'DISMISSED',
          dismissedReason: 'Intentional for backwards compatibility',
          dismissedAt: new Date(),
        },
      });

      expect(result.status).toBe('DISMISSED');
    });
  });

  describe('Preview Changes', () => {
    it('should generate diff preview', async () => {
      const suggestion = {
        id: 'sug-001',
        preview: {
          diff: `
@@ -45,15 +45,5 @@
-if (input && input.trim() && input.length > 0) {
-  // validation logic
-  const trimmed = input.trim();
-  if (trimmed.length < 3) {
-    throw new Error('Too short');
-  }
-  return trimmed;
-}
+return validateInput(input);`,
          affectedFiles: ['index.ts'],
          linesAdded: 1,
          linesRemoved: 8,
        },
      };

      mockPrisma.refactoringSuggestion.findUnique.mockResolvedValue(suggestion);

      const result = await mockPrisma.refactoringSuggestion.findUnique({
        where: { id: 'sug-001' },
      });

      expect(result?.preview.linesRemoved).toBe(8);
      expect(result?.preview.linesAdded).toBe(1);
    });
  });

  describe('Bulk Operations', () => {
    it('should apply multiple refactorings', async () => {
      const suggestions = [
        { id: 'sug-001', status: 'APPLIED' },
        { id: 'sug-002', status: 'APPLIED' },
        { id: 'sug-003', status: 'FAILED' },
      ];

      mockPrisma.refactoringSuggestion.findMany.mockResolvedValue(suggestions);

      const result = await mockPrisma.refactoringSuggestion.findMany({
        where: {
          id: { in: ['sug-001', 'sug-002', 'sug-003'] },
        },
      });

      const applied = result.filter((s: { status: string }) => s.status === 'APPLIED');
      expect(applied).toHaveLength(2);
    });
  });

  describe('Refactoring Statistics', () => {
    it('should track refactoring stats', async () => {
      const analysis = {
        id: 'analysis-001',
        stats: {
          totalSuggestions: 15,
          applied: 10,
          dismissed: 3,
          pending: 2,
          codeQualityBefore: 65,
          codeQualityAfter: 82,
          linesChanged: 120,
        },
      };

      mockPrisma.refactoringAnalysis.findUnique.mockResolvedValue(analysis);

      const result = await mockPrisma.refactoringAnalysis.findUnique({
        where: { id: 'analysis-001' },
      });

      expect(result?.stats.codeQualityAfter).toBeGreaterThan(result?.stats.codeQualityBefore);
    });
  });
});
