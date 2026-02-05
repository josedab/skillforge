import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { Errors } from '@skillforge/shared/errors';
import {
  workflowChainService,
  WorkflowChainDefinitionSchema,
  ChainTemplateCategorySchema,
} from '@skillforge/workflow-chains';
import { authenticate, optionalAuth } from '../middleware/auth';

const createChainSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().max(2000).optional(),
  definition: WorkflowChainDefinitionSchema,
  organizationId: z.string().optional(),
  isTemplate: z.boolean().optional(),
  templateCategory: ChainTemplateCategorySchema.optional(),
});

const updateChainSchema = z.object({
  name: z.string().min(3).max(100).optional(),
  description: z.string().max(2000).optional(),
  definition: WorkflowChainDefinitionSchema.optional(),
});

const executeChainSchema = z.object({
  input: z.record(z.unknown()),
  dryRun: z.boolean().optional(),
  triggeredBy: z.enum(['MANUAL', 'SCHEDULE', 'WEBHOOK', 'EVENT', 'API']).optional(),
});

const forkChainSchema = z.object({
  sourceChainId: z.string(),
  name: z.string().min(3).max(100),
  description: z.string().max(2000).optional(),
});

const createFromTemplateSchema = z.object({
  templateId: z.string(),
  name: z.string().min(3).max(100),
  description: z.string().max(2000).optional(),
  customizations: z.object({
    variables: z.record(z.unknown()).optional(),
    skillMappings: z.record(z.string()).optional(),
  }).optional(),
});

const listQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  category: z.string().optional(),
  isTemplate: z.coerce.boolean().optional(),
  search: z.string().optional(),
  tags: z.string().optional(),
});

export async function workflowChainRoutes(app: FastifyInstance): Promise<void> {
  // ============================================================================
  // Chain CRUD
  // ============================================================================

  // List workflow chains
  app.get('/', {
    preHandler: optionalAuth,
    schema: {
      description: 'List workflow chains',
      tags: ['Workflow Chains'],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
          category: { type: 'string' },
          isTemplate: { type: 'boolean' },
          search: { type: 'string' },
          tags: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const query = listQuerySchema.parse(request.query);
    const userId = request.user?.id;

    const result = await workflowChainService.listChains({
      page: query.page,
      limit: query.limit,
      category: query.category,
      isTemplate: query.isTemplate,
      search: query.search,
      tags: query.tags ? query.tags.split(',') : undefined,
      includeUnpublished: !!userId,
      authorId: userId,
    });

    return result;
  });

  // Get workflow chain by ID or slug
  app.get('/:idOrSlug', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get a workflow chain by ID or slug',
      tags: ['Workflow Chains'],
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

    return workflowChainService.getChain(idOrSlug, userId);
  });

  // Create a new workflow chain
  app.post('/', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new workflow chain',
      tags: ['Workflow Chains'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = createChainSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await workflowChainService.createChain(userId, body);

    return reply.status(201).send({
      message: 'Workflow chain created successfully',
      ...result,
    });
  });

  // Update a workflow chain
  app.put('/:idOrSlug', {
    preHandler: authenticate,
    schema: {
      description: 'Update a workflow chain',
      tags: ['Workflow Chains'],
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
    const body = updateChainSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await workflowChainService.updateChain(idOrSlug, userId, body);

    return {
      message: 'Workflow chain updated successfully',
      ...result,
    };
  });

  // Delete a workflow chain
  app.delete('/:idOrSlug', {
    preHandler: authenticate,
    schema: {
      description: 'Delete a workflow chain',
      tags: ['Workflow Chains'],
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

    await workflowChainService.deleteChain(idOrSlug, userId);

    return reply.status(204).send();
  });

  // Publish a workflow chain
  app.post('/:idOrSlug/publish', {
    preHandler: authenticate,
    schema: {
      description: 'Publish a workflow chain to the marketplace',
      tags: ['Workflow Chains'],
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

    const result = await workflowChainService.publishChain(idOrSlug, userId);

    return {
      message: 'Workflow chain published successfully',
      ...result,
    };
  });

  // ============================================================================
  // Fork and Templates
  // ============================================================================

  // Fork a workflow chain
  app.post('/fork', {
    preHandler: authenticate,
    schema: {
      description: 'Fork an existing workflow chain',
      tags: ['Workflow Chains'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = forkChainSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await workflowChainService.forkChain(userId, body);

    return reply.status(201).send({
      message: 'Workflow chain forked successfully',
      ...result,
    });
  });

  // Create from template
  app.post('/from-template', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new workflow chain from a template',
      tags: ['Workflow Chains'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = createFromTemplateSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await workflowChainService.createFromTemplate(userId, body);

    return reply.status(201).send({
      message: 'Workflow chain created from template successfully',
      ...result,
    });
  });

  // List templates
  app.get('/templates', {
    schema: {
      description: 'List available workflow chain templates',
      tags: ['Workflow Chains'],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
          category: { type: 'string' },
          search: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { page, limit, category, search } = request.query as {
      page?: number;
      limit?: number;
      category?: string;
      search?: string;
    };

    return workflowChainService.listTemplates({
      page,
      limit,
      category: category as any,
      search,
    });
  });

  // ============================================================================
  // Execution
  // ============================================================================

  // Execute a workflow chain
  app.post('/:idOrSlug/execute', {
    preHandler: optionalAuth,
    schema: {
      description: 'Execute a workflow chain',
      tags: ['Workflow Chains'],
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
    const body = executeChainSchema.parse(request.body);
    const userId = request.user?.id;

    const chain = await workflowChainService.getChain(idOrSlug, userId);

    const result = await workflowChainService.executeChain(userId, {
      chainId: chain.id,
      input: body.input,
      dryRun: body.dryRun,
      triggeredBy: body.triggeredBy,
    });

    return result;
  });

  // Get execution by ID
  app.get('/executions/:executionId', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get execution details by ID',
      tags: ['Workflow Chains'],
      params: {
        type: 'object',
        properties: {
          executionId: { type: 'string' },
        },
        required: ['executionId'],
      },
    },
  }, async (request) => {
    const { executionId } = request.params as { executionId: string };
    const userId = request.user?.id;

    return workflowChainService.getExecution(executionId, userId);
  });

  // List executions for a chain
  app.get('/:idOrSlug/executions', {
    preHandler: authenticate,
    schema: {
      description: 'List executions for a workflow chain',
      tags: ['Workflow Chains'],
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
          status: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { idOrSlug } = request.params as { idOrSlug: string };
    const { page, limit, status } = request.query as {
      page?: number;
      limit?: number;
      status?: string;
    };
    const userId = request.user!.id;

    const chain = await workflowChainService.getChain(idOrSlug, userId);

    return workflowChainService.listExecutions(chain.id, { page, limit, status });
  });

  // ============================================================================
  // Analytics
  // ============================================================================

  // Get analytics for a chain
  app.get('/:idOrSlug/analytics', {
    preHandler: authenticate,
    schema: {
      description: 'Get analytics for a workflow chain',
      tags: ['Workflow Chains'],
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

    const chain = await workflowChainService.getChain(idOrSlug, userId);

    return workflowChainService.getAnalytics(chain.id);
  });

  // ============================================================================
  // Validation
  // ============================================================================

  // Validate a chain definition
  app.post('/validate', {
    preHandler: optionalAuth,
    schema: {
      description: 'Validate a workflow chain definition without saving',
      tags: ['Workflow Chains'],
    },
  }, async (request) => {
    const { definition } = request.body as { definition: unknown };

    if (!definition) {
      throw Errors.validation('Definition is required');
    }

    const result = await workflowChainService.validateDefinition(definition as any);

    return {
      isValid: result.isValid,
      errors: result.errors,
      warnings: result.warnings,
    };
  });
}
