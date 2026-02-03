import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { refactoringService } from '@skillforge/refactoring';
import { authenticate } from '../middleware/auth';

// Validation schemas
const analyzeRequestSchema = z.object({
  skillId: z.string(),
  version: z.string().optional(),
  files: z.array(z.string()).optional(),
  refactoringTypes: z.array(z.enum([
    'RENAME',
    'EXTRACT_FUNCTION',
    'EXTRACT_VARIABLE',
    'INLINE_FUNCTION',
    'INLINE_VARIABLE',
    'MOVE_TO_FILE',
    'CONVERT_CALLBACK_TO_PROMISE',
    'CONVERT_PROMISE_TO_ASYNC',
    'EXTRACT_INTERFACE',
    'ADD_TYPE_ANNOTATIONS',
    'SIMPLIFY_CONDITIONAL',
    'REMOVE_DEAD_CODE',
    'CONSOLIDATE_IMPORTS',
    'EXTRACT_COMPONENT',
    'MEMOIZE_FUNCTION',
  ])).optional(),
  minSeverity: z.enum(['INFO', 'WARNING', 'ERROR']).optional(),
});

const applySuggestionSchema = z.object({
  skillId: z.string(),
  suggestionId: z.string(),
  dryRun: z.boolean().default(false),
});

const applyBulkSchema = z.object({
  skillId: z.string(),
  suggestionIds: z.array(z.string()).min(1),
  dryRun: z.boolean().default(false),
});

const previewSchema = z.object({
  skillId: z.string(),
  suggestionId: z.string(),
});

const dismissSchema = z.object({
  reason: z.string().optional(),
  doNotSuggestAgain: z.boolean().default(false),
});

const customRefactoringSchema = z.object({
  skillId: z.string(),
  type: z.enum([
    'RENAME',
    'EXTRACT_FUNCTION',
    'EXTRACT_VARIABLE',
    'INLINE_FUNCTION',
    'INLINE_VARIABLE',
    'MOVE_TO_FILE',
    'CONVERT_CALLBACK_TO_PROMISE',
    'CONVERT_PROMISE_TO_ASYNC',
    'EXTRACT_INTERFACE',
    'ADD_TYPE_ANNOTATIONS',
    'SIMPLIFY_CONDITIONAL',
    'REMOVE_DEAD_CODE',
    'CONSOLIDATE_IMPORTS',
    'EXTRACT_COMPONENT',
    'MEMOIZE_FUNCTION',
  ]),
  target: z.object({
    file: z.string(),
    startLine: z.number().int().min(1),
    startColumn: z.number().int().min(1),
    endLine: z.number().int().min(1),
    endColumn: z.number().int().min(1),
  }),
  options: z.record(z.unknown()).optional(),
});

export async function refactoringRoutes(app: FastifyInstance): Promise<void> {
  // Analyze skill for refactoring opportunities
  app.post('/analyze', {
    preHandler: authenticate,
    schema: {
      description: 'Analyze skill code for refactoring opportunities',
      tags: ['Refactoring'],
    },
  }, async (request, reply) => {
    const body = analyzeRequestSchema.parse(request.body);

    const analysis = await refactoringService.analyzeSkill(body);

    reply.code(201);
    return analysis;
  });

  // Get analysis results
  app.get('/analyses/:analysisId', {
    preHandler: authenticate,
    schema: {
      description: 'Get refactoring analysis results',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const { analysisId } = request.params as { analysisId: string };

    return refactoringService.getAnalysis(analysisId);
  });

  // List analyses for a skill
  app.get('/skills/:skillId/analyses', {
    preHandler: authenticate,
    schema: {
      description: 'List refactoring analyses for a skill',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const query = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(request.query);

    return refactoringService.listAnalyses(skillId, query.limit);
  });

  // Get suggestions for an analysis
  app.get('/analyses/:analysisId/suggestions', {
    preHandler: authenticate,
    schema: {
      description: 'Get refactoring suggestions from an analysis',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const { analysisId } = request.params as { analysisId: string };
    const query = z.object({
      status: z.enum(['PENDING', 'APPLIED', 'DISMISSED', 'FAILED']).optional(),
      type: z.string().optional(),
      minImpact: z.coerce.number().min(0).max(10).optional(),
    }).parse(request.query);

    return refactoringService.getSuggestions(analysisId, query);
  });

  // Preview a refactoring
  app.post('/suggestions/:suggestionId/preview', {
    preHandler: authenticate,
    schema: {
      description: 'Preview changes from applying a refactoring',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const { suggestionId } = request.params as { suggestionId: string };
    const body = previewSchema.omit({ suggestionId: true }).parse(request.body);

    return refactoringService.previewRefactoring({
      skillId: body.skillId,
      suggestionId,
    });
  });

  // Apply a refactoring
  app.post('/suggestions/:suggestionId/apply', {
    preHandler: authenticate,
    schema: {
      description: 'Apply a refactoring suggestion',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const { suggestionId } = request.params as { suggestionId: string };
    const body = applySuggestionSchema.omit({ suggestionId: true }).parse(request.body);

    return refactoringService.applyRefactoring({
      skillId: body.skillId,
      suggestionId,
      dryRun: body.dryRun,
    });
  });

  // Apply multiple refactorings
  app.post('/apply-bulk', {
    preHandler: authenticate,
    schema: {
      description: 'Apply multiple refactoring suggestions in order',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const body = applyBulkSchema.parse(request.body);

    return refactoringService.applyBulkRefactorings(body);
  });

  // Dismiss a suggestion
  app.post('/suggestions/:suggestionId/dismiss', {
    preHandler: authenticate,
    schema: {
      description: 'Dismiss a refactoring suggestion',
      tags: ['Refactoring'],
    },
  }, async (request, reply) => {
    const { suggestionId } = request.params as { suggestionId: string };
    const body = dismissSchema.parse(request.body);

    await refactoringService.dismissSuggestion(suggestionId, body.reason, body.doNotSuggestAgain);
    reply.code(204);
  });

  // Run custom refactoring
  app.post('/custom', {
    preHandler: authenticate,
    schema: {
      description: 'Run a custom refactoring operation',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const body = customRefactoringSchema.parse(request.body);

    return refactoringService.runCustomRefactoring(body);
  });

  // Get refactoring statistics
  app.get('/skills/:skillId/stats', {
    preHandler: authenticate,
    schema: {
      description: 'Get refactoring statistics for a skill',
      tags: ['Refactoring'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return refactoringService.getStats(skillId);
  });
}
