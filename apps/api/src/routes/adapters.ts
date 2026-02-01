import { FastifyInstance } from 'fastify';

import { adaptersService, AdapterFrameworkSchema } from '@skillforge/adapters-service';

export async function adaptersRoutes(app: FastifyInstance): Promise<void> {
  // Generate adapter for a skill
  app.post('/skills/:skillId/adapters/:framework', {
    schema: {
      description: 'Generate a framework adapter for a skill',
      tags: ['Adapters'],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
          framework: { type: 'string' },
        },
        required: ['skillId', 'framework'],
      },
    },
  }, async (request, reply) => {
    const { skillId, framework } = request.params as { skillId: string; framework: string };
    const validatedFramework = AdapterFrameworkSchema.parse(framework);

    const result = await adaptersService.generateAdapter(skillId, validatedFramework);
    return reply.status(201).send(result);
  });

  // Get adapter for a skill
  app.get('/skills/:skillId/adapters/:framework', {
    schema: {
      description: 'Get a framework adapter for a skill',
      tags: ['Adapters'],
    },
  }, async (request, reply) => {
    const { skillId, framework } = request.params as { skillId: string; framework: string };
    const validatedFramework = AdapterFrameworkSchema.parse(framework);

    const adapter = await adaptersService.getAdapter(skillId, validatedFramework);
    if (!adapter) {
      return reply.status(404).send({ error: 'Adapter not found' });
    }
    return adapter;
  });

  // List available adapters
  app.get('/skills/:skillId/adapters', {
    schema: {
      description: 'List available adapters for a skill',
      tags: ['Adapters'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    return adaptersService.listAvailableAdapters(skillId);
  });
}
