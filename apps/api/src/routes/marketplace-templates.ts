import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { marketplaceTemplatesService } from '@skillforge/marketplace-templates';
import { authenticate, optionalAuth, requireAdmin } from '../middleware/auth';

// Validation schemas
const createTemplateSchema = z.object({
  name: z.string().min(3).max(200),
  slug: z.string().min(3).max(100).regex(/^[a-z0-9-]+$/),
  description: z.string().max(5000),
  category: z.enum([
    'STARTER',
    'ENTERPRISE',
    'ECOMMERCE',
    'SAAS',
    'EDUCATION',
    'HEALTHCARE',
    'FINANCE',
    'CUSTOM',
  ]),
  tier: z.enum(['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE']).default('FREE'),
  features: z.array(z.string()),
  skills: z.array(z.object({
    skillId: z.string(),
    version: z.string(),
    config: z.record(z.unknown()).optional(),
    required: z.boolean().default(true),
  })),
  infrastructure: z.object({
    provider: z.enum(['AWS', 'GCP', 'AZURE', 'DOCKER', 'KUBERNETES']),
    resources: z.array(z.object({
      type: z.string(),
      name: z.string(),
      config: z.record(z.unknown()),
    })),
    networking: z.record(z.unknown()).optional(),
    storage: z.record(z.unknown()).optional(),
  }),
  pricing: z.object({
    monthly: z.number().min(0),
    yearly: z.number().min(0).optional(),
    setup: z.number().min(0).default(0),
    perUser: z.number().min(0).optional(),
  }).optional(),
  demoUrl: z.string().url().optional(),
  documentation: z.string().url().optional(),
});

const updateTemplateSchema = createTemplateSchema.partial();

const deploySchema = z.object({
  templateId: z.string(),
  organizationId: z.string(),
  name: z.string().min(3).max(100),
  config: z.object({
    provider: z.enum(['AWS', 'GCP', 'AZURE', 'DOCKER', 'KUBERNETES']),
    region: z.string(),
    environment: z.enum(['DEVELOPMENT', 'STAGING', 'PRODUCTION']).default('DEVELOPMENT'),
    scaling: z.object({
      minInstances: z.number().int().min(1).default(1),
      maxInstances: z.number().int().min(1).default(3),
      targetCpuUtilization: z.number().min(0).max(100).default(70),
    }).optional(),
    customDomain: z.string().optional(),
    sslEnabled: z.boolean().default(true),
    variables: z.record(z.string()).optional(),
  }),
  skillConfigs: z.record(z.record(z.unknown())).optional(),
});

const updateDeploymentSchema = z.object({
  config: z.record(z.unknown()).optional(),
  skillConfigs: z.record(z.record(z.unknown())).optional(),
});

export async function marketplaceTemplatesRoutes(app: FastifyInstance): Promise<void> {
  // List templates
  app.get('/templates', {
    preHandler: optionalAuth,
    schema: {
      description: 'List marketplace templates',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const query = z.object({
      category: z.enum([
        'STARTER', 'ENTERPRISE', 'ECOMMERCE', 'SAAS',
        'EDUCATION', 'HEALTHCARE', 'FINANCE', 'CUSTOM',
      ]).optional(),
      tier: z.enum(['FREE', 'STARTER', 'PROFESSIONAL', 'ENTERPRISE']).optional(),
      featured: z.coerce.boolean().optional(),
      search: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    return marketplaceTemplatesService.listTemplates(query);
  });

  // Get template
  app.get('/templates/:templateId', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get template details',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { templateId } = request.params as { templateId: string };

    return marketplaceTemplatesService.getTemplate(templateId);
  });

  // Create template (admin only)
  app.post('/templates', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Create a new marketplace template',
      tags: ['Marketplace Templates'],
    },
  }, async (request, reply) => {
    const body = createTemplateSchema.parse(request.body);

    const template = await marketplaceTemplatesService.createTemplate({
      ...body,
      createdBy: request.user!.id,
    });

    reply.code(201);
    return template;
  });

  // Update template (admin only)
  app.patch('/templates/:templateId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Update a marketplace template',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { templateId } = request.params as { templateId: string };
    const body = updateTemplateSchema.parse(request.body);

    return marketplaceTemplatesService.updateTemplate(templateId, body);
  });

  // Delete template (admin only)
  app.delete('/templates/:templateId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Delete a marketplace template',
      tags: ['Marketplace Templates'],
    },
  }, async (request, reply) => {
    const { templateId } = request.params as { templateId: string };

    await marketplaceTemplatesService.deleteTemplate(templateId);
    reply.code(204);
  });

  // Deploy template
  app.post('/deployments', {
    preHandler: authenticate,
    schema: {
      description: 'Deploy a template',
      tags: ['Marketplace Templates'],
    },
  }, async (request, reply) => {
    const body = deploySchema.parse(request.body);

    const deployment = await marketplaceTemplatesService.deploy({
      ...body,
      userId: request.user!.id,
    });

    reply.code(201);
    return deployment;
  });

  // List deployments
  app.get('/deployments', {
    preHandler: authenticate,
    schema: {
      description: 'List template deployments',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const query = z.object({
      organizationId: z.string().optional(),
      templateId: z.string().optional(),
      status: z.enum(['PENDING', 'PROVISIONING', 'RUNNING', 'STOPPED', 'FAILED', 'TERMINATED']).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    return marketplaceTemplatesService.listDeployments(request.user!.id, query);
  });

  // Get deployment
  app.get('/deployments/:deploymentId', {
    preHandler: authenticate,
    schema: {
      description: 'Get deployment details',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };

    return marketplaceTemplatesService.getDeployment(deploymentId, request.user!.id);
  });

  // Update deployment
  app.patch('/deployments/:deploymentId', {
    preHandler: authenticate,
    schema: {
      description: 'Update deployment configuration',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };
    const body = updateDeploymentSchema.parse(request.body);

    return marketplaceTemplatesService.updateDeployment(deploymentId, request.user!.id, body);
  });

  // Start deployment
  app.post('/deployments/:deploymentId/start', {
    preHandler: authenticate,
    schema: {
      description: 'Start a stopped deployment',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };

    return marketplaceTemplatesService.startDeployment(deploymentId, request.user!.id);
  });

  // Stop deployment
  app.post('/deployments/:deploymentId/stop', {
    preHandler: authenticate,
    schema: {
      description: 'Stop a running deployment',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };

    return marketplaceTemplatesService.stopDeployment(deploymentId, request.user!.id);
  });

  // Restart deployment
  app.post('/deployments/:deploymentId/restart', {
    preHandler: authenticate,
    schema: {
      description: 'Restart a deployment',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };

    return marketplaceTemplatesService.restartDeployment(deploymentId, request.user!.id);
  });

  // Terminate deployment
  app.delete('/deployments/:deploymentId', {
    preHandler: authenticate,
    schema: {
      description: 'Terminate a deployment',
      tags: ['Marketplace Templates'],
    },
  }, async (request, reply) => {
    const { deploymentId } = request.params as { deploymentId: string };

    await marketplaceTemplatesService.terminateDeployment(deploymentId, request.user!.id);
    reply.code(204);
  });

  // Get deployment logs
  app.get('/deployments/:deploymentId/logs', {
    preHandler: authenticate,
    schema: {
      description: 'Get deployment logs',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };
    const query = z.object({
      since: z.coerce.date().optional(),
      tail: z.coerce.number().int().min(1).max(1000).default(100),
      level: z.enum(['DEBUG', 'INFO', 'WARN', 'ERROR']).optional(),
    }).parse(request.query);

    return marketplaceTemplatesService.getDeploymentLogs(deploymentId, request.user!.id, query);
  });

  // Get deployment metrics
  app.get('/deployments/:deploymentId/metrics', {
    preHandler: authenticate,
    schema: {
      description: 'Get deployment metrics',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };
    const query = z.object({
      period: z.enum(['1h', '6h', '24h', '7d', '30d']).default('24h'),
      metrics: z.string().optional(),
    }).parse(request.query);

    const metricsList = query.metrics?.split(',');

    return marketplaceTemplatesService.getDeploymentMetrics(deploymentId, request.user!.id, {
      period: query.period,
      metrics: metricsList,
    });
  });

  // Scale deployment
  app.post('/deployments/:deploymentId/scale', {
    preHandler: authenticate,
    schema: {
      description: 'Scale deployment instances',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { deploymentId } = request.params as { deploymentId: string };
    const body = z.object({
      minInstances: z.number().int().min(0).optional(),
      maxInstances: z.number().int().min(1).optional(),
      targetInstances: z.number().int().min(0).optional(),
    }).parse(request.body);

    return marketplaceTemplatesService.scaleDeployment(deploymentId, request.user!.id, body);
  });

  // Get cost estimate
  app.post('/templates/:templateId/cost-estimate', {
    preHandler: authenticate,
    schema: {
      description: 'Get cost estimate for deploying a template',
      tags: ['Marketplace Templates'],
    },
  }, async (request) => {
    const { templateId } = request.params as { templateId: string };
    const body = z.object({
      provider: z.enum(['AWS', 'GCP', 'AZURE', 'DOCKER', 'KUBERNETES']),
      region: z.string(),
      instances: z.number().int().min(1).default(1),
      period: z.enum(['MONTHLY', 'YEARLY']).default('MONTHLY'),
    }).parse(request.body);

    return marketplaceTemplatesService.getCostEstimate(templateId, body);
  });
}
