import fastify, { FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';

import { createLogger } from '@skillforge/shared/logger';
import { getApiConfig } from '@skillforge/shared/config';
import metricsPlugin from './plugins/metrics';
import websocketPlugin from './plugins/websocket';
import { errorHandler } from './middleware/error-handler';
import { healthRoutes } from './routes/health';
import { skillRoutes } from './routes/skills';
import { authRoutes } from './routes/auth';
import { searchRoutes } from './routes/search';
import { userRoutes } from './routes/users';
import { paymentsRoutes } from './routes/payments';
import { reviewRoutes } from './routes/reviews';
import { analyticsRoutes } from './routes/analytics';
import { organizationRoutes } from './routes/organizations';
import auditRoutes from './routes/audit';
import ssoRoutes from './routes/sso';
import adminRoutes from './routes/admin';
import complianceRoutes from './routes/compliance';
import webhookRoutes from './routes/webhooks';
import collectionRoutes from './routes/collections';
import recommendationRoutes from './routes/recommendations';
import resolveRoutes from './routes/resolve';
import { aiSearchRoutes } from './routes/ai-search';
import { aiAssistantRoutes } from './routes/ai-assistant';
import { qualityRoutes } from './routes/quality';

// Next-Gen Feature Routes
import { compositionRoutes } from './routes/compositions';
import { playgroundRoutes } from './routes/playground';
import { aiGenerationRoutes } from './routes/ai-generation';
import { trustScoreRoutes } from './routes/trust-scores';
import { governanceRoutes } from './routes/governance';
import { adaptersRoutes } from './routes/adapters';
import { timeTravelRoutes } from './routes/time-travel';
import { embeddedRoutes } from './routes/embedded';
import { mcpRoutes } from './routes/mcp';
import { visualBuilderRoutes } from './routes/visual-builder';
import { analyticsDashboardRoutes } from './routes/analytics-dashboard';

// Next-Gen Feature Routes (v4.0)
import { orchestrationRoutes } from './routes/orchestration';
import { debuggingRoutes } from './routes/debugging';
import { marketplaceIntelligenceRoutes } from './routes/marketplace-intelligence';
import { ssoHubRoutes } from './routes/sso-hub';
import { dependencyGraphRoutes } from './routes/dependency-graph';
import { refactoringRoutes } from './routes/refactoring';
import { ideRoutes } from './routes/ide';
import { certificationRoutes } from './routes/certification';
import { marketplaceTemplatesRoutes } from './routes/marketplace-templates';
import { registrySyncRoutes } from './routes/registry-sync';

const logger = createLogger({ name: 'skillforge-api' });

export async function buildApp(): Promise<FastifyInstance> {
  const apiConfig = getApiConfig();
  
  const app = fastify({
    logger: false, // We use our own logger
    trustProxy: true,
  });

  // Security middleware
  await app.register(helmet, {
    contentSecurityPolicy: false, // Disable for API
  });

  await app.register(cors, {
    origin: apiConfig.WEB_URL,
    credentials: true,
  });

  await app.register(rateLimit, {
    max: apiConfig.RATE_LIMIT_MAX,
    timeWindow: apiConfig.RATE_LIMIT_WINDOW,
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
          url: apiConfig.API_URL,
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

  // Prometheus metrics
  await app.register(metricsPlugin);

  // WebSocket support for real-time collaboration
  await app.register(websocketPlugin);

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
  await app.register(reviewRoutes, { prefix: '/api/v1/skills' });
  await app.register(searchRoutes, { prefix: '/api/v1/search' });
  await app.register(paymentsRoutes, { prefix: '/api/v1/payments' });
  await app.register(analyticsRoutes, { prefix: '/api/v1/analytics' });
  await app.register(organizationRoutes, { prefix: '/api/v1/organizations' });
  
  // Enterprise routes
  await app.register(auditRoutes, { prefix: '/api/v1' });
  await app.register(ssoRoutes, { prefix: '/api/v1' });
  await app.register(adminRoutes, { prefix: '/api/v1' });
  await app.register(complianceRoutes, { prefix: '/api/v1' });
  
  // V1.5 routes
  await app.register(webhookRoutes, { prefix: '/api/v1' });
  await app.register(collectionRoutes, { prefix: '/api/v1' });
  await app.register(recommendationRoutes, { prefix: '/api/v1' });
  await app.register(resolveRoutes, { prefix: '/api/v1' });
  
  // V2.0 AI routes
  await app.register(aiSearchRoutes, { prefix: '/api/v1' });
  await app.register(aiAssistantRoutes, { prefix: '/api/v1/ai' });
  await app.register(qualityRoutes, { prefix: '/api/v1' });

  // Next-Gen Feature Routes (v3.0)
  await app.register(compositionRoutes, { prefix: '/api/v1/compositions' });
  await app.register(playgroundRoutes, { prefix: '/api/v1/playground' });
  await app.register(aiGenerationRoutes, { prefix: '/api/v1/ai/generate' });
  await app.register(trustScoreRoutes, { prefix: '/api/v1/trust-scores' });
  await app.register(governanceRoutes, { prefix: '/api/v1/governance' });
  await app.register(adaptersRoutes, { prefix: '/api/v1/adapters' });
  await app.register(timeTravelRoutes, { prefix: '/api/v1/time-travel' });
  await app.register(embeddedRoutes, { prefix: '/api/v1/embedded' });
  await app.register(mcpRoutes, { prefix: '/api/v1/mcp' });
  await app.register(visualBuilderRoutes, { prefix: '/api/v1/builder' });
  await app.register(analyticsDashboardRoutes, { prefix: '/api/v1/analytics/dashboard' });

  // Next-Gen Feature Routes (v4.0)
  await app.register(orchestrationRoutes, { prefix: '/api/v1/orchestration' });
  await app.register(debuggingRoutes, { prefix: '/api/v1/debug' });
  await app.register(marketplaceIntelligenceRoutes, { prefix: '/api/v1/intelligence' });
  await app.register(ssoHubRoutes, { prefix: '/api/v1/sso' });
  await app.register(dependencyGraphRoutes, { prefix: '/api/v1/dependencies' });
  await app.register(refactoringRoutes, { prefix: '/api/v1/refactoring' });
  await app.register(ideRoutes, { prefix: '/api/v1/ide' });
  await app.register(certificationRoutes, { prefix: '/api/v1/certification' });
  await app.register(marketplaceTemplatesRoutes, { prefix: '/api/v1/templates' });
  await app.register(registrySyncRoutes, { prefix: '/api/v1/registry' });

  return app;
}
