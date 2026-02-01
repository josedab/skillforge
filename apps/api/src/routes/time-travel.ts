import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { timeTravelService, SnapshotTypeSchema } from '@skillforge/time-travel-service';
import { authenticate } from '../middleware/auth';

const createSnapshotSchema = z.object({
  versionId: z.string(),
  type: SnapshotTypeSchema,
  description: z.string().max(500).optional(),
});

export async function timeTravelRoutes(app: FastifyInstance): Promise<void> {
  // Create a snapshot
  app.post('/skills/:skillId/snapshots', {
    preHandler: authenticate,
    schema: {
      description: 'Create a version snapshot',
      tags: ['Time Travel'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request, reply) => {
    const { skillId } = request.params as { skillId: string };
    const body = createSnapshotSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await timeTravelService.createSnapshot(skillId, body.versionId, body.type, {
      description: body.description,
      createdById: userId,
    });
    return reply.status(201).send(result);
  });

  // List snapshots
  app.get('/skills/:skillId/snapshots', {
    schema: {
      description: 'List snapshots for a skill',
      tags: ['Time Travel'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    return timeTravelService.listSnapshots(skillId);
  });

  // Rollback to snapshot
  app.post('/skills/:skillId/snapshots/:snapshotId/rollback', {
    preHandler: authenticate,
    schema: {
      description: 'Rollback to a snapshot',
      tags: ['Time Travel'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request) => {
    const { skillId, snapshotId } = request.params as { skillId: string; snapshotId: string };
    const userId = request.user!.id;

    return timeTravelService.rollbackToSnapshot(skillId, snapshotId, userId);
  });

  // Get migration guide
  app.get('/skills/:skillId/migration/:fromVersion/:toVersion', {
    schema: {
      description: 'Get migration guide between versions',
      tags: ['Time Travel'],
    },
  }, async (request) => {
    const { skillId, fromVersion, toVersion } = request.params as {
      skillId: string;
      fromVersion: string;
      toVersion: string;
    };

    return timeTravelService.generateMigrationGuide(skillId, fromVersion, toVersion);
  });

  // Get version history
  app.get('/skills/:skillId/history', {
    schema: {
      description: 'Get version history with snapshot status',
      tags: ['Time Travel'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    return timeTravelService.getVersionHistory(skillId);
  });
}
