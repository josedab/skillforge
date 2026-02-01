import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { Errors } from '@skillforge/shared/errors';
import {
  compositionService,
  CompositionDefinitionSchema,
} from '@skillforge/composition-service';
import { authenticate, optionalAuth } from '../middleware/auth';

const createComposedSkillSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().min(10).max(1000),
  definition: CompositionDefinitionSchema,
  organizationId: z.string().optional(),
});

const updateComposedSkillSchema = z.object({
  name: z.string().min(3).max(100).optional(),
  description: z.string().min(10).max(1000).optional(),
  definition: CompositionDefinitionSchema.optional(),
});

const executeCompositionSchema = z.object({
  input: z.record(z.unknown()),
  dryRun: z.boolean().optional(),
});

export async function compositionRoutes(app: FastifyInstance): Promise<void> {
  // List composed skills
  app.get('/', {
    preHandler: optionalAuth,
    schema: {
      description: 'List composed skills',
      tags: ['Compositions'],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
        },
      },
    },
  }, async (request) => {
    const { page, limit } = request.query as { page?: number; limit?: number };
    const userId = request.user?.id;

    const result = await compositionService.listComposedSkills({
      page,
      limit,
      authorId: userId,
      includeUnpublished: !!userId,
    });

    return result;
  });

  // Get composed skill by ID or slug
  app.get('/:idOrSlug', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get a composed skill by ID or slug',
      tags: ['Compositions'],
      params: {
        type: 'object',
        properties: {
          idOrSlug: { type: 'string' },
        },
        required: ['idOrSlug'],
      },
    },
  }, async (request) => {
    const { idOrSlug } = request.params as { idOrSlug: string };
    const userId = request.user?.id;

    return compositionService.getComposedSkill(idOrSlug, userId);
  });

  // Create a new composed skill
  app.post('/', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new composed skill',
      tags: ['Compositions'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = createComposedSkillSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await compositionService.createComposedSkill(userId, body);

    return reply.status(201).send({
      message: 'Composed skill created successfully',
      ...result,
    });
  });

  // Update a composed skill
  app.put('/:idOrSlug', {
    preHandler: authenticate,
    schema: {
      description: 'Update a composed skill',
      tags: ['Compositions'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          idOrSlug: { type: 'string' },
        },
        required: ['idOrSlug'],
      },
    },
  }, async (request) => {
    const { idOrSlug } = request.params as { idOrSlug: string };
    const body = updateComposedSkillSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await compositionService.updateComposedSkill(idOrSlug, userId, body);

    return {
      message: 'Composed skill updated successfully',
      ...result,
    };
  });

  // Delete a composed skill
  app.delete('/:idOrSlug', {
    preHandler: authenticate,
    schema: {
      description: 'Delete a composed skill',
      tags: ['Compositions'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          idOrSlug: { type: 'string' },
        },
        required: ['idOrSlug'],
      },
    },
  }, async (request, reply) => {
    const { idOrSlug } = request.params as { idOrSlug: string };
    const userId = request.user!.id;

    await compositionService.deleteComposedSkill(idOrSlug, userId);

    return reply.status(204).send();
  });

  // Publish a composed skill
  app.post('/:idOrSlug/publish', {
    preHandler: authenticate,
    schema: {
      description: 'Publish a composed skill',
      tags: ['Compositions'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          idOrSlug: { type: 'string' },
        },
        required: ['idOrSlug'],
      },
    },
  }, async (request) => {
    const { idOrSlug } = request.params as { idOrSlug: string };
    const userId = request.user!.id;

    const result = await compositionService.publishComposedSkill(idOrSlug, userId);

    return {
      message: 'Composed skill published successfully',
      ...result,
    };
  });

  // Validate a composition definition
  app.post('/validate', {
    preHandler: optionalAuth,
    schema: {
      description: 'Validate a composition definition without saving',
      tags: ['Compositions'],
    },
  }, async (request) => {
    const { definition } = request.body as { definition: unknown };
    
    if (!definition) {
      throw Errors.validation('Definition is required');
    }

    const result = await compositionService.validateComposition(definition as never);

    return {
      isValid: result.isValid,
      errors: result.errors,
      warnings: result.warnings,
    };
  });

  // Execute a composed skill
  app.post('/:idOrSlug/execute', {
    preHandler: optionalAuth,
    schema: {
      description: 'Execute a composed skill',
      tags: ['Compositions'],
      params: {
        type: 'object',
        properties: {
          idOrSlug: { type: 'string' },
        },
        required: ['idOrSlug'],
      },
    },
  }, async (request) => {
    const { idOrSlug } = request.params as { idOrSlug: string };
    const body = executeCompositionSchema.parse(request.body);
    const userId = request.user?.id;

    // Get the composed skill to get its ID
    const composedSkill = await compositionService.getComposedSkill(idOrSlug, userId);

    const result = await compositionService.executeComposition(userId, {
      composedSkillId: composedSkill.id,
      input: body.input,
      dryRun: body.dryRun,
    });

    return result;
  });

  // Get execution history
  app.get('/:idOrSlug/executions', {
    preHandler: authenticate,
    schema: {
      description: 'Get execution history for a composed skill',
      tags: ['Compositions'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          idOrSlug: { type: 'string' },
        },
        required: ['idOrSlug'],
      },
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
        },
      },
    },
  }, async (request) => {
    const { idOrSlug } = request.params as { idOrSlug: string };
    const { page, limit } = request.query as { page?: number; limit?: number };
    const userId = request.user!.id;

    // Verify access
    const composedSkill = await compositionService.getComposedSkill(idOrSlug, userId);

    return compositionService.getExecutionHistory(composedSkill.id, { page, limit });
  });
}
