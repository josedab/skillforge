import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { debuggingService } from '@skillforge/debugging';
import { authenticate } from '../middleware/auth';

// Validation schemas
const createSessionSchema = z.object({
  skillId: z.string(),
  version: z.string().optional(),
  config: z.object({
    breakOnEntry: z.boolean().default(false),
    breakOnError: z.boolean().default(true),
    breakOnOutput: z.boolean().default(false),
    captureConsole: z.boolean().default(true),
    captureNetwork: z.boolean().default(false),
    capturePerformance: z.boolean().default(false),
    maxExecutionTime: z.number().default(300000),
    maxMemoryMb: z.number().default(512),
  }).optional(),
  input: z.record(z.unknown()).optional(),
});

const setBreakpointsSchema = z.object({
  breakpoints: z.array(z.object({
    file: z.string(),
    line: z.number().int().positive(),
    condition: z.string().optional(),
    hitCount: z.number().int().positive().optional(),
    logMessage: z.string().optional(),
  })),
});

const setWatchExpressionSchema = z.object({
  expression: z.string().min(1),
});

const evaluateExpressionSchema = z.object({
  expression: z.string().min(1),
  frameId: z.number().int().optional(),
});

const stepSchema = z.object({
  type: z.enum(['INTO', 'OVER', 'OUT']),
});

export async function debuggingRoutes(app: FastifyInstance): Promise<void> {
  // Create debug session
  app.post('/sessions', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new debug session',
      tags: ['Debugging'],
    },
  }, async (request, reply) => {
    const body = createSessionSchema.parse(request.body);
    const userId = request.user!.id;

    const session = await debuggingService.createSession(userId, body);

    reply.code(201);
    return session;
  });

  // Get session
  app.get('/sessions/:sessionId', {
    preHandler: authenticate,
    schema: {
      description: 'Get debug session details',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const userId = request.user!.id;

    return debuggingService.getSession(sessionId, userId);
  });

  // List sessions
  app.get('/sessions', {
    preHandler: authenticate,
    schema: {
      description: 'List debug sessions for the authenticated user',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const userId = request.user!.id;
    const query = z.object({
      skillId: z.string().optional(),
      status: z.enum(['CREATED', 'RUNNING', 'PAUSED', 'COMPLETED', 'ERROR', 'TERMINATED']).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(request.query);

    return debuggingService.listSessions(userId, query);
  });

  // Start session
  app.post('/sessions/:sessionId/start', {
    preHandler: authenticate,
    schema: {
      description: 'Start a debug session',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const userId = request.user!.id;

    return debuggingService.startSession(sessionId, userId);
  });

  // Pause session
  app.post('/sessions/:sessionId/pause', {
    preHandler: authenticate,
    schema: {
      description: 'Pause a running debug session',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const userId = request.user!.id;

    return debuggingService.pauseSession(sessionId, userId);
  });

  // Resume session
  app.post('/sessions/:sessionId/resume', {
    preHandler: authenticate,
    schema: {
      description: 'Resume a paused debug session',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const userId = request.user!.id;

    return debuggingService.resumeSession(sessionId, userId);
  });

  // Step execution
  app.post('/sessions/:sessionId/step', {
    preHandler: authenticate,
    schema: {
      description: 'Step through code execution',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const body = stepSchema.parse(request.body);
    const userId = request.user!.id;

    return debuggingService.step(sessionId, userId, body.type);
  });

  // Terminate session
  app.post('/sessions/:sessionId/terminate', {
    preHandler: authenticate,
    schema: {
      description: 'Terminate a debug session',
      tags: ['Debugging'],
    },
  }, async (request, reply) => {
    const { sessionId } = request.params as { sessionId: string };
    const userId = request.user!.id;

    await debuggingService.terminateSession(sessionId, userId);
    reply.code(204);
  });

  // Set breakpoints
  app.put('/sessions/:sessionId/breakpoints', {
    preHandler: authenticate,
    schema: {
      description: 'Set breakpoints for a debug session',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const body = setBreakpointsSchema.parse(request.body);
    const userId = request.user!.id;

    return debuggingService.setBreakpoints(sessionId, userId, body.breakpoints);
  });

  // Remove breakpoint
  app.delete('/sessions/:sessionId/breakpoints/:breakpointId', {
    preHandler: authenticate,
    schema: {
      description: 'Remove a breakpoint',
      tags: ['Debugging'],
    },
  }, async (request, reply) => {
    const { sessionId, breakpointId } = request.params as { sessionId: string; breakpointId: string };
    const userId = request.user!.id;

    await debuggingService.removeBreakpoint(sessionId, userId, breakpointId);
    reply.code(204);
  });

  // Add watch expression
  app.post('/sessions/:sessionId/watch', {
    preHandler: authenticate,
    schema: {
      description: 'Add a watch expression',
      tags: ['Debugging'],
    },
  }, async (request, reply) => {
    const { sessionId } = request.params as { sessionId: string };
    const body = setWatchExpressionSchema.parse(request.body);
    const userId = request.user!.id;

    const watch = await debuggingService.addWatchExpression(sessionId, userId, body.expression);

    reply.code(201);
    return watch;
  });

  // Remove watch expression
  app.delete('/sessions/:sessionId/watch/:watchId', {
    preHandler: authenticate,
    schema: {
      description: 'Remove a watch expression',
      tags: ['Debugging'],
    },
  }, async (request, reply) => {
    const { sessionId, watchId } = request.params as { sessionId: string; watchId: string };
    const userId = request.user!.id;

    await debuggingService.removeWatchExpression(sessionId, userId, watchId);
    reply.code(204);
  });

  // Evaluate expression
  app.post('/sessions/:sessionId/evaluate', {
    preHandler: authenticate,
    schema: {
      description: 'Evaluate an expression in the current context',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const body = evaluateExpressionSchema.parse(request.body);
    const userId = request.user!.id;

    return debuggingService.evaluateExpression(sessionId, userId, body.expression, body.frameId);
  });

  // Get call stack
  app.get('/sessions/:sessionId/callstack', {
    preHandler: authenticate,
    schema: {
      description: 'Get the current call stack',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const userId = request.user!.id;

    return debuggingService.getCallStack(sessionId, userId);
  });

  // Get variables
  app.get('/sessions/:sessionId/variables', {
    preHandler: authenticate,
    schema: {
      description: 'Get variables in the current scope',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const query = z.object({
      frameId: z.coerce.number().int().optional(),
      scope: z.enum(['local', 'closure', 'global']).optional(),
    }).parse(request.query);
    const userId = request.user!.id;

    return debuggingService.getVariables(sessionId, userId, query.frameId, query.scope);
  });

  // Get console output
  app.get('/sessions/:sessionId/console', {
    preHandler: authenticate,
    schema: {
      description: 'Get console output from the debug session',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const query = z.object({
      since: z.coerce.number().optional(),
      limit: z.coerce.number().int().min(1).max(1000).default(100),
    }).parse(request.query);
    const userId = request.user!.id;

    return debuggingService.getConsoleOutput(sessionId, userId, query.since, query.limit);
  });

  // Get events
  app.get('/sessions/:sessionId/events', {
    preHandler: authenticate,
    schema: {
      description: 'Get debug events',
      tags: ['Debugging'],
    },
  }, async (request) => {
    const { sessionId } = request.params as { sessionId: string };
    const query = z.object({
      since: z.coerce.number().optional(),
      types: z.string().optional(),
    }).parse(request.query);
    const userId = request.user!.id;

    const types = query.types?.split(',') as never[];
    return debuggingService.getEvents(sessionId, userId, { since: query.since, types });
  });
}
