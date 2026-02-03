import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { orchestrationService } from '@skillforge/orchestration';
import { authenticate, requireAdmin } from '../middleware/auth';

// Validation schemas
const createWorkflowSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().max(1000).optional(),
  definition: z.object({
    version: z.string().default('1.0'),
    steps: z.array(z.object({
      id: z.string(),
      type: z.enum(['SKILL', 'PARALLEL', 'LOOP', 'CONDITION', 'WAIT', 'WEBHOOK', 'TRANSFORM', 'HUMAN_APPROVAL']),
      name: z.string(),
      config: z.record(z.unknown()).optional(),
      onError: z.enum(['FAIL', 'CONTINUE', 'RETRY', 'SKIP']).optional(),
      retryPolicy: z.object({
        maxAttempts: z.number(),
        backoffMultiplier: z.number().optional(),
        initialDelayMs: z.number().optional(),
        maxDelayMs: z.number().optional(),
      }).optional(),
      timeout: z.number().optional(),
      dependsOn: z.array(z.string()).optional(),
    })),
    triggers: z.array(z.object({
      type: z.enum(['MANUAL', 'SCHEDULE', 'WEBHOOK', 'EVENT']),
      config: z.record(z.unknown()).optional(),
    })).optional(),
    variables: z.record(z.unknown()).optional(),
    timeout: z.number().optional(),
    retryPolicy: z.object({
      maxAttempts: z.number(),
      backoffMultiplier: z.number().optional(),
    }).optional(),
  }),
  isActive: z.boolean().default(true),
});

const listWorkflowsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(['ACTIVE', 'INACTIVE', 'ARCHIVED']).optional(),
});

const executeWorkflowSchema = z.object({
  input: z.record(z.unknown()).optional(),
  dryRun: z.boolean().default(false),
});

const scheduleWorkflowSchema = z.object({
  cron: z.string(),
  timezone: z.string().default('UTC'),
  input: z.record(z.unknown()).optional(),
  startAt: z.string().datetime().optional(),
  endAt: z.string().datetime().optional(),
});

export async function orchestrationRoutes(app: FastifyInstance): Promise<void> {
  // List workflows
  app.get('/', {
    preHandler: authenticate,
    schema: {
      description: 'List workflows for the authenticated user',
      tags: ['Orchestration'],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
          status: { type: 'string', enum: ['ACTIVE', 'INACTIVE', 'ARCHIVED'] },
        },
      },
    },
  }, async (request) => {
    const query = listWorkflowsQuerySchema.parse(request.query);
    const userId = request.user!.id;

    const result = await orchestrationService.listWorkflows(userId, {
      page: query.page,
      limit: query.limit,
      status: query.status,
    });

    return result;
  });

  // Create workflow
  app.post('/', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new workflow',
      tags: ['Orchestration'],
    },
  }, async (request, reply) => {
    const body = createWorkflowSchema.parse(request.body);
    const userId = request.user!.id;

    const workflow = await orchestrationService.createWorkflow(userId, body);

    reply.code(201);
    return workflow;
  });

  // Get workflow
  app.get('/:workflowId', {
    preHandler: authenticate,
    schema: {
      description: 'Get a workflow by ID',
      tags: ['Orchestration'],
      params: {
        type: 'object',
        properties: { workflowId: { type: 'string' } },
        required: ['workflowId'],
      },
    },
  }, async (request) => {
    const { workflowId } = request.params as { workflowId: string };
    const userId = request.user!.id;

    return orchestrationService.getWorkflow(workflowId, userId);
  });

  // Update workflow
  app.patch('/:workflowId', {
    preHandler: authenticate,
    schema: {
      description: 'Update a workflow',
      tags: ['Orchestration'],
    },
  }, async (request) => {
    const { workflowId } = request.params as { workflowId: string };
    const body = createWorkflowSchema.partial().parse(request.body);
    const userId = request.user!.id;

    return orchestrationService.updateWorkflow(workflowId, userId, body);
  });

  // Delete workflow
  app.delete('/:workflowId', {
    preHandler: authenticate,
    schema: {
      description: 'Delete a workflow',
      tags: ['Orchestration'],
    },
  }, async (request, reply) => {
    const { workflowId } = request.params as { workflowId: string };
    const userId = request.user!.id;

    await orchestrationService.deleteWorkflow(workflowId, userId);
    reply.code(204);
  });

  // Execute workflow
  app.post('/:workflowId/execute', {
    preHandler: authenticate,
    schema: {
      description: 'Execute a workflow',
      tags: ['Orchestration'],
    },
  }, async (request, reply) => {
    const { workflowId } = request.params as { workflowId: string };
    const body = executeWorkflowSchema.parse(request.body);
    const userId = request.user!.id;

    const execution = await orchestrationService.executeWorkflow(workflowId, userId, {
      input: body.input,
      dryRun: body.dryRun,
    });

    reply.code(201);
    return execution;
  });

  // Get execution status
  app.get('/executions/:executionId', {
    preHandler: authenticate,
    schema: {
      description: 'Get workflow execution status',
      tags: ['Orchestration'],
    },
  }, async (request) => {
    const { executionId } = request.params as { executionId: string };
    const userId = request.user!.id;

    return orchestrationService.getExecution(executionId, userId);
  });

  // List executions for a workflow
  app.get('/:workflowId/executions', {
    preHandler: authenticate,
    schema: {
      description: 'List executions for a workflow',
      tags: ['Orchestration'],
    },
  }, async (request) => {
    const { workflowId } = request.params as { workflowId: string };
    const query = listWorkflowsQuerySchema.parse(request.query);
    const userId = request.user!.id;

    return orchestrationService.listExecutions(workflowId, userId, {
      page: query.page,
      limit: query.limit,
    });
  });

  // Cancel execution
  app.post('/executions/:executionId/cancel', {
    preHandler: authenticate,
    schema: {
      description: 'Cancel a running execution',
      tags: ['Orchestration'],
    },
  }, async (request) => {
    const { executionId } = request.params as { executionId: string };
    const userId = request.user!.id;

    return orchestrationService.cancelExecution(executionId, userId);
  });

  // Retry execution
  app.post('/executions/:executionId/retry', {
    preHandler: authenticate,
    schema: {
      description: 'Retry a failed execution',
      tags: ['Orchestration'],
    },
  }, async (request) => {
    const { executionId } = request.params as { executionId: string };
    const userId = request.user!.id;

    return orchestrationService.retryExecution(executionId, userId);
  });

  // Schedule workflow
  app.post('/:workflowId/schedule', {
    preHandler: authenticate,
    schema: {
      description: 'Schedule a workflow for recurring execution',
      tags: ['Orchestration'],
    },
  }, async (request, reply) => {
    const { workflowId } = request.params as { workflowId: string };
    const body = scheduleWorkflowSchema.parse(request.body);
    const userId = request.user!.id;

    const schedule = await orchestrationService.scheduleWorkflow(workflowId, userId, body);

    reply.code(201);
    return schedule;
  });

  // List schedules
  app.get('/:workflowId/schedules', {
    preHandler: authenticate,
    schema: {
      description: 'List schedules for a workflow',
      tags: ['Orchestration'],
    },
  }, async (request) => {
    const { workflowId } = request.params as { workflowId: string };
    const userId = request.user!.id;

    return orchestrationService.listSchedules(workflowId, userId);
  });

  // Delete schedule
  app.delete('/schedules/:scheduleId', {
    preHandler: authenticate,
    schema: {
      description: 'Delete a workflow schedule',
      tags: ['Orchestration'],
    },
  }, async (request, reply) => {
    const { scheduleId } = request.params as { scheduleId: string };
    const userId = request.user!.id;

    await orchestrationService.deleteSchedule(scheduleId, userId);
    reply.code(204);
  });
}
