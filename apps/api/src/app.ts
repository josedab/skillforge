import fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

import { createLogger } from '@skillforge/shared/logger';
import { errorHandler } from './middleware/error-handler';
import { healthRoutes } from './routes/health';
import { skillRoutes } from './routes/skills';
import { authRoutes } from './routes/auth';
import { searchRoutes } from './routes/search';
import { userRoutes } from './routes/users';

const logger = createLogger({ name: 'skillforge-api' });

export async function buildApp(): Promise<FastifyInstance> {
  const app = fastify({
    logger: false, // We use our own logger
    trustProxy: true,
  });

  // Security middleware
  await app.register(helmet, {
    contentSecurityPolicy: false, // Disable for API
  });

  await app.register(cors, {
    origin: process.env.WEB_URL || 'http://localhost:3000',
    credentials: true,
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: (request) => {
      return request.headers['x-api-key']?.toString() || request.ip;
    },
  });

  // OpenAPI documentation
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'SkillForge API',
        description: 'API for the SkillForge Copilot Agent Skills Marketplace',
        version: '0.0.1',
      },
      servers: [
        {
          url: process.env.API_URL || 'http://localhost:4000',
          description: 'API Server',
        },
      ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
          apiKey: {
            type: 'apiKey',
            in: 'header',
            name: 'X-API-Key',
          },
        },
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
    uiConfig: {
      docExpansion: 'list',
      deepLinking: true,
    },
  });

  // Error handling
  app.setErrorHandler(errorHandler);

  // Request logging
  app.addHook('onRequest', async (request) => {
    logger.debug({
      method: request.method,
      url: request.url,
      ip: request.ip,
    }, 'Incoming request');
  });

  app.addHook('onResponse', async (request, reply) => {
    logger.info({
      method: request.method,
      url: request.url,
      statusCode: reply.statusCode,
      responseTime: reply.elapsedTime,
    }, 'Request completed');
  });

  // Register routes
  await app.register(healthRoutes, { prefix: '/health' });
  await app.register(authRoutes, { prefix: '/api/v1/auth' });
  await app.register(userRoutes, { prefix: '/api/v1/users' });
  await app.register(skillRoutes, { prefix: '/api/v1/skills' });
  await app.register(searchRoutes, { prefix: '/api/v1/search' });

  return app;
}
