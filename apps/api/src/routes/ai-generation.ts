import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { aiGenerationService, GenerationComplexitySchema, GenerationFeedbackSchema } from '@skillforge/ai-generation-service';
import { authenticate } from '../middleware/auth';

const generateSkillSchema = z.object({
  prompt: z.string().min(20).max(5000),
  context: z.object({
    apiDocumentation: z.string().optional(),
    codeExamples: z.array(z.string()).optional(),
    targetApis: z.array(z.object({
      method: z.string(),
      endpoint: z.string(),
      description: z.string().optional(),
    })).optional(),
    additionalNotes: z.string().optional(),
  }).optional(),
  targetFramework: z.string().optional(),
  complexity: GenerationComplexitySchema.optional(),
});

const feedbackSchema = z.object({
  feedback: GenerationFeedbackSchema,
  comment: z.string().max(1000).optional(),
});

const regenerateSchema = z.object({
  additionalInstructions: z.string().min(10).max(2000),
});

export async function aiGenerationRoutes(app: FastifyInstance): Promise<void> {
  // Generate a new skill
  app.post('/generate', {
    preHandler: authenticate,
    schema: {
      description: 'Generate a new skill using AI',
      tags: ['AI Generation'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = generateSkillSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await aiGenerationService.generateSkill({
      userId,
      prompt: body.prompt,
      context: body.context,
      targetFramework: body.targetFramework,
      complexity: body.complexity,
    });

    if (result.status === 'FAILED') {
      return reply.status(422).send({
        message: 'Generation failed',
        error: result.error,
        requestId: result.id,
      });
    }

    return reply.status(201).send({
      message: 'Skill generated successfully',
      ...result,
    });
  });

  // Get generation result
  app.get('/requests/:requestId', {
    preHandler: authenticate,
    schema: {
      description: 'Get the result of a generation request',
      tags: ['AI Generation'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          requestId: { type: 'string' },
        },
        required: ['requestId'],
      },
    },
  }, async (request) => {
    const { requestId } = request.params as { requestId: string };
    const userId = request.user!.id;

    return aiGenerationService.getGenerationResult(requestId, userId);
  });

  // List generation history
  app.get('/requests', {
    preHandler: authenticate,
    schema: {
      description: 'List generation request history',
      tags: ['AI Generation'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
        },
      },
    },
  }, async (request) => {
    const userId = request.user!.id;
    const { page, limit } = request.query as { page?: number; limit?: number };

    return aiGenerationService.listGenerationHistory(userId, { page, limit });
  });

  // Submit feedback
  app.post('/requests/:requestId/feedback', {
    preHandler: authenticate,
    schema: {
      description: 'Submit feedback for a generation request',
      tags: ['AI Generation'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          requestId: { type: 'string' },
        },
        required: ['requestId'],
      },
    },
  }, async (request, _reply) => {
    const { requestId } = request.params as { requestId: string };
    const body = feedbackSchema.parse(request.body);
    const userId = request.user!.id;

    await aiGenerationService.submitFeedback(requestId, userId, body.feedback, body.comment);

    return { message: 'Feedback submitted successfully' };
  });

  // Regenerate with feedback
  app.post('/requests/:requestId/regenerate', {
    preHandler: authenticate,
    schema: {
      description: 'Regenerate skill with additional instructions',
      tags: ['AI Generation'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          requestId: { type: 'string' },
        },
        required: ['requestId'],
      },
    },
  }, async (request, reply) => {
    const { requestId } = request.params as { requestId: string };
    const body = regenerateSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await aiGenerationService.regenerateWithFeedback(
      requestId,
      userId,
      body.additionalInstructions
    );

    if (result.status === 'FAILED') {
      return reply.status(422).send({
        message: 'Regeneration failed',
        error: result.error,
        requestId: result.id,
      });
    }

    return reply.status(201).send({
      message: 'Skill regenerated successfully',
      ...result,
    });
  });

  // Get available templates
  app.get('/templates', {
    schema: {
      description: 'Get available generation templates',
      tags: ['AI Generation'],
    },
  }, async () => {
    const { promptBuilder } = await import('@skillforge/ai-generation-service');
    return {
      templates: promptBuilder.getAvailableTemplates(),
    };
  });
}
