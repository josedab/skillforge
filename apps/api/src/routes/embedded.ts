import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { embeddedMarketplaceService, EmbeddedEventTypeSchema } from '@skillforge/embedded-service';
import { authenticate } from '../middleware/auth';

const createMarketplaceSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().max(500).optional(),
  logoUrl: z.string().url().optional(),
  primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  secondaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  customCss: z.string().max(10000).optional(),
  customDomain: z.string().optional(),
  featuredSkills: z.array(z.string()).optional(),
  excludedSkills: z.array(z.string()).optional(),
  categoryFilter: z.array(z.string()).optional(),
  enableSearch: z.boolean().optional(),
  enableReviews: z.boolean().optional(),
  enablePurchase: z.boolean().optional(),
});

export async function embeddedRoutes(app: FastifyInstance): Promise<void> {
  // Create embedded marketplace
  app.post('/organizations/:orgId/marketplaces', {
    preHandler: authenticate,
    schema: {
      description: 'Create an embedded marketplace',
      tags: ['Embedded Marketplace'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request, reply) => {
    const { orgId } = request.params as { orgId: string };
    const body = createMarketplaceSchema.parse(request.body);

    const result = await embeddedMarketplaceService.createMarketplace(orgId, body);
    return reply.status(201).send(result);
  });

  // Get marketplace config
  app.get('/marketplaces/:slug', {
    schema: {
      description: 'Get marketplace configuration',
      tags: ['Embedded Marketplace'],
    },
  }, async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const marketplace = await embeddedMarketplaceService.getMarketplace(slug);

    if (!marketplace) {
      return reply.status(404).send({ error: 'Marketplace not found' });
    }
    return marketplace;
  });

  // List skills in marketplace
  app.get('/marketplaces/:slug/skills', {
    schema: {
      description: 'List skills in an embedded marketplace',
      tags: ['Embedded Marketplace'],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
          search: { type: 'string' },
          category: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { slug } = request.params as { slug: string };
    const query = request.query as { page?: number; limit?: number; search?: string; category?: string };

    return embeddedMarketplaceService.listSkills(slug, query);
  });

  // Track event
  app.post('/marketplaces/:slug/events', {
    schema: {
      description: 'Track marketplace event',
      tags: ['Embedded Marketplace'],
    },
  }, async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const { eventType, skillId, referrer, userAgent } = request.body as {
      eventType: string;
      skillId?: string;
      referrer?: string;
      userAgent?: string;
    };

    const validatedEvent = EmbeddedEventTypeSchema.parse(eventType);
    const marketplace = await embeddedMarketplaceService.getMarketplace(slug);

    if (!marketplace) {
      return reply.status(404).send({ error: 'Marketplace not found' });
    }

    await embeddedMarketplaceService.trackEvent(marketplace.id, validatedEvent, {
      skillId,
      referrer,
      userAgent,
    });

    return { success: true };
  });

  // Get marketplace stats
  app.get('/marketplaces/:slug/stats', {
    preHandler: authenticate,
    schema: {
      description: 'Get marketplace statistics',
      tags: ['Embedded Marketplace'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request, reply) => {
    const { slug } = request.params as { slug: string };
    const marketplace = await embeddedMarketplaceService.getMarketplace(slug);

    if (!marketplace) {
      return reply.status(404).send({ error: 'Marketplace not found' });
    }

    return embeddedMarketplaceService.getMarketplaceStats(marketplace.id);
  });

  // Get embed code
  app.get('/marketplaces/:slug/embed-code', {
    schema: {
      description: 'Get embed code for marketplace',
      tags: ['Embedded Marketplace'],
    },
  }, async (request, _reply) => {
    const { slug } = request.params as { slug: string };
    return embeddedMarketplaceService.generateEmbedCode(slug);
  });
}
