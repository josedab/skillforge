import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { playgroundService } from '@skillforge/playground-service';
import { optionalAuth } from '../middleware/auth';

const createSessionSchema = z.object({
  skillId: z.string().optional(),
  skillVersion: z.string().optional(),
  config: z.record(z.unknown()).optional(),
  ttlMinutes: z.number().min(5).max(120).optional(),
});

const setMockDataSchema = z.object({
  mocks: z.array(z.object({
    toolName: z.string(),
    response: z.unknown().default(null),
    delay: z.number().optional(),
    shouldError: z.boolean().optional(),
    errorMessage: z.string().optional(),
  })).transform(mocks => mocks.map(m => ({ ...m, response: m.response ?? null }))),
});

const executeToolSchema = z.object({
  toolName: z.string(),
  parameters: z.record(z.unknown()),
  useMock: z.boolean().optional(),
});

export async function playgroundRoutes(app: FastifyInstance): Promise<void> {
  // Create a new playground session
  app.post('/sessions', {
    preHandler: optionalAuth,
    schema: {
      description: 'Create a new playground session',
      tags: ['Playground'],
    },
  }, async (request, reply) => {
    const body = createSessionSchema.parse(request.body);
    const userId = request.user?.id;

    const session = await playgroundService.createSession(userId, body);

    return reply.status(201).send({
      message: 'Playground session created',
      session: {
        id: session.id,
        sessionToken: session.sessionToken,
        expiresAt: session.expiresAt,
        skillId: session.skillId,
        skillVersion: session.skillVersion,
      },
    });
  });

  // Get session details
  app.get('/sessions/:sessionToken', {
    schema: {
      description: 'Get playground session details',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          sessionToken: { type: 'string' },
        },
        required: ['sessionToken'],
      },
    },
  }, async (request) => {
    const { sessionToken } = request.params as { sessionToken: string };

    const session = await playgroundService.getSession(sessionToken);

    return {
      id: session.id,
      skillId: session.skillId,
      skillVersion: session.skillVersion,
      config: session.config,
      mockData: session.mockData,
      cpuLimitMs: session.cpuLimitMs,
      memoryLimitMb: session.memoryLimitMb,
      expiresAt: session.expiresAt,
      lastActiveAt: session.lastActiveAt,
    };
  });

  // Delete a session
  app.delete('/sessions/:sessionToken', {
    schema: {
      description: 'Delete a playground session',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          sessionToken: { type: 'string' },
        },
        required: ['sessionToken'],
      },
    },
  }, async (request, reply) => {
    const { sessionToken } = request.params as { sessionToken: string };

    await playgroundService.deleteSession(sessionToken);

    return reply.status(204).send();
  });

  // Set mock data for a session
  app.post('/sessions/:sessionToken/mocks', {
    schema: {
      description: 'Set mock responses for tool invocations',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          sessionToken: { type: 'string' },
        },
        required: ['sessionToken'],
      },
    },
  }, async (request) => {
    const { sessionToken } = request.params as { sessionToken: string };
    const body = setMockDataSchema.parse(request.body);

    await playgroundService.setMockData(sessionToken, body.mocks);

    return { message: 'Mock data updated' };
  });

  // Clear mock data
  app.delete('/sessions/:sessionToken/mocks', {
    schema: {
      description: 'Clear mock data for a session',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          sessionToken: { type: 'string' },
        },
        required: ['sessionToken'],
      },
      querystring: {
        type: 'object',
        properties: {
          toolName: { type: 'string' },
        },
      },
    },
  }, async (request, reply) => {
    const { sessionToken } = request.params as { sessionToken: string };
    const { toolName } = request.query as { toolName?: string };

    await playgroundService.clearMockData(sessionToken, toolName);

    return reply.status(204).send();
  });

  // Execute a tool
  app.post('/sessions/:sessionToken/execute', {
    schema: {
      description: 'Execute a tool in the playground sandbox',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          sessionToken: { type: 'string' },
        },
        required: ['sessionToken'],
      },
    },
  }, async (request) => {
    const { sessionToken } = request.params as { sessionToken: string };
    const body = executeToolSchema.parse(request.body);

    const result = await playgroundService.executeTool({
      sessionToken,
      toolName: body.toolName,
      parameters: body.parameters,
      useMock: body.useMock,
    });

    return result;
  });

  // Get available tools for a skill
  app.get('/skills/:skillId/tools', {
    schema: {
      description: 'Get available tools for a skill',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
        },
        required: ['skillId'],
      },
      querystring: {
        type: 'object',
        properties: {
          version: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const { version } = request.query as { version?: string };

    const tools = await playgroundService.getSkillTools(skillId, version);

    return { tools };
  });

  // Get execution history for a session
  app.get('/sessions/:sessionToken/executions', {
    schema: {
      description: 'Get execution history for a playground session',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          sessionToken: { type: 'string' },
        },
        required: ['sessionToken'],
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
    const { sessionToken } = request.params as { sessionToken: string };
    const { page, limit } = request.query as { page?: number; limit?: number };

    return playgroundService.getExecutionHistory(sessionToken, { page, limit });
  });

  // Get execution detail
  app.get('/sessions/:sessionToken/executions/:executionId', {
    schema: {
      description: 'Get details of a specific execution',
      tags: ['Playground'],
      params: {
        type: 'object',
        properties: {
          sessionToken: { type: 'string' },
          executionId: { type: 'string' },
        },
        required: ['sessionToken', 'executionId'],
      },
    },
  }, async (request) => {
    const { sessionToken, executionId } = request.params as {
      sessionToken: string;
      executionId: string;
    };

    return playgroundService.getExecutionDetail(sessionToken, executionId);
  });
}
