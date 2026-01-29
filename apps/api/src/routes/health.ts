import { FastifyInstance } from 'fastify';
import { prisma } from '@skillforge/database';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', {
    schema: {
      description: 'Health check endpoint',
      tags: ['Health'],
      response: {
        200: {
          type: 'object',
          properties: {
            status: { type: 'string' },
            timestamp: { type: 'string' },
            version: { type: 'string' },
          },
        },
      },
    },
  }, async () => {
    return {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      version: process.env.npm_package_version || '0.0.1',
    };
  });

  app.get('/ready', {
    schema: {
      description: 'Readiness check endpoint',
      tags: ['Health'],
      response: {
        200: {
          type: 'object',
          properties: {
            ready: { type: 'boolean' },
            checks: {
              type: 'object',
              properties: {
                database: { type: 'boolean' },
                search: { type: 'boolean' },
              },
            },
          },
        },
      },
    },
  }, async () => {
    const checks = {
      database: false,
      search: true, // Assume search is ready if not critical
    };

    // Check database connectivity
    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.database = true;
    } catch {
      checks.database = false;
    }

    const ready = checks.database;

    return {
      ready,
      checks,
    };
  });
}
