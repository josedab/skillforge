import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { registrySyncService } from '@skillforge/registry-sync';
import { authenticate, requireAdmin } from '../middleware/auth';

// Validation schemas
const createRegistrySchema = z.object({
  name: z.string().min(3).max(100),
  type: z.enum(['NPM', 'PYPI', 'MAVEN', 'NUGET', 'CRATES', 'GO', 'GITHUB', 'GITLAB', 'CUSTOM']),
  url: z.string().url(),
  description: z.string().max(500).optional(),
  authType: z.enum(['NONE', 'API_KEY', 'BASIC', 'OAUTH', 'TOKEN']).default('NONE'),
  authConfig: z.object({
    apiKey: z.string().optional(),
    username: z.string().optional(),
    password: z.string().optional(),
    token: z.string().optional(),
    clientId: z.string().optional(),
    clientSecret: z.string().optional(),
  }).optional(),
  syncConfig: z.object({
    autoSync: z.boolean().default(true),
    syncInterval: z.number().int().min(60).max(86400).default(3600),
    filters: z.object({
      namePattern: z.string().optional(),
      tags: z.array(z.string()).optional(),
      minVersion: z.string().optional(),
      excludePrerelease: z.boolean().default(false),
    }).optional(),
  }).optional(),
  public: z.boolean().default(false),
});

const updateRegistrySchema = createRegistrySchema.partial();

const createConnectionSchema = z.object({
  registryId: z.string(),
  organizationId: z.string(),
  publishEnabled: z.boolean().default(false),
  autoUpdate: z.boolean().default(true),
  versionPolicy: z.enum(['LATEST', 'STABLE', 'PINNED', 'SEMVER']).default('STABLE'),
  pinnedVersions: z.record(z.string()).optional(),
});

const updateConnectionSchema = z.object({
  publishEnabled: z.boolean().optional(),
  autoUpdate: z.boolean().optional(),
  versionPolicy: z.enum(['LATEST', 'STABLE', 'PINNED', 'SEMVER']).optional(),
  pinnedVersions: z.record(z.string()).optional(),
});

const importPackageSchema = z.object({
  connectionId: z.string(),
  packageName: z.string(),
  version: z.string().optional(),
  includeAllVersions: z.boolean().default(false),
});

const publishPackageSchema = z.object({
  connectionId: z.string(),
  skillId: z.string(),
  version: z.string(),
  readme: z.string().optional(),
  changelog: z.string().optional(),
});

const startSyncJobSchema = z.object({
  connectionId: z.string(),
  mode: z.enum(['FULL', 'INCREMENTAL', 'SELECTIVE']).default('INCREMENTAL'),
  packages: z.array(z.string()).optional(),
});

export async function registrySyncRoutes(app: FastifyInstance): Promise<void> {
  // List registries
  app.get('/registries', {
    preHandler: authenticate,
    schema: {
      description: 'List available external registries',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const query = z.object({
      type: z.enum(['NPM', 'PYPI', 'MAVEN', 'NUGET', 'CRATES', 'GO', 'GITHUB', 'GITLAB', 'CUSTOM']).optional(),
      public: z.coerce.boolean().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    return registrySyncService.listRegistries(query);
  });

  // Get registry
  app.get('/registries/:registryId', {
    preHandler: authenticate,
    schema: {
      description: 'Get registry details',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { registryId } = request.params as { registryId: string };

    return registrySyncService.getRegistry(registryId);
  });

  // Create registry (admin only)
  app.post('/registries', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Create a new external registry',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const body = createRegistrySchema.parse(request.body);

    const registry = await registrySyncService.createRegistry({
      ...body,
      createdBy: request.user!.id,
    });

    reply.code(201);
    return registry;
  });

  // Update registry (admin only)
  app.patch('/registries/:registryId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Update an external registry',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { registryId } = request.params as { registryId: string };
    const body = updateRegistrySchema.parse(request.body);

    return registrySyncService.updateRegistry(registryId, body);
  });

  // Delete registry (admin only)
  app.delete('/registries/:registryId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Delete an external registry',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const { registryId } = request.params as { registryId: string };

    await registrySyncService.deleteRegistry(registryId);
    reply.code(204);
  });

  // Test registry connection
  app.post('/registries/:registryId/test', {
    preHandler: authenticate,
    schema: {
      description: 'Test connection to an external registry',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { registryId } = request.params as { registryId: string };

    return registrySyncService.testConnection(registryId);
  });

  // Create connection
  app.post('/connections', {
    preHandler: authenticate,
    schema: {
      description: 'Create a connection to an external registry',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const body = createConnectionSchema.parse(request.body);

    const connection = await registrySyncService.createConnection({
      ...body,
      userId: request.user!.id,
    });

    reply.code(201);
    return connection;
  });

  // List connections
  app.get('/connections', {
    preHandler: authenticate,
    schema: {
      description: 'List registry connections',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const query = z.object({
      organizationId: z.string().optional(),
      registryId: z.string().optional(),
      active: z.coerce.boolean().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    return registrySyncService.listConnections(request.user!.id, query);
  });

  // Get connection
  app.get('/connections/:connectionId', {
    preHandler: authenticate,
    schema: {
      description: 'Get connection details',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };

    return registrySyncService.getConnection(connectionId, request.user!.id);
  });

  // Update connection
  app.patch('/connections/:connectionId', {
    preHandler: authenticate,
    schema: {
      description: 'Update a registry connection',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const body = updateConnectionSchema.parse(request.body);

    return registrySyncService.updateConnection(connectionId, request.user!.id, body);
  });

  // Delete connection
  app.delete('/connections/:connectionId', {
    preHandler: authenticate,
    schema: {
      description: 'Delete a registry connection',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const { connectionId } = request.params as { connectionId: string };

    await registrySyncService.deleteConnection(connectionId, request.user!.id);
    reply.code(204);
  });

  // Toggle connection
  app.post('/connections/:connectionId/toggle', {
    preHandler: authenticate,
    schema: {
      description: 'Enable or disable a connection',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const body = z.object({
      active: z.boolean(),
    }).parse(request.body);

    return registrySyncService.toggleConnection(connectionId, request.user!.id, body.active);
  });

  // Import package
  app.post('/import', {
    preHandler: authenticate,
    schema: {
      description: 'Import a package from an external registry',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const body = importPackageSchema.parse(request.body);

    const result = await registrySyncService.importPackage({
      ...body,
      userId: request.user!.id,
    });

    reply.code(201);
    return result;
  });

  // Publish package
  app.post('/publish', {
    preHandler: authenticate,
    schema: {
      description: 'Publish a skill to an external registry',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const body = publishPackageSchema.parse(request.body);

    const result = await registrySyncService.publishPackage({
      ...body,
      userId: request.user!.id,
    });

    reply.code(201);
    return result;
  });

  // List synced packages
  app.get('/connections/:connectionId/packages', {
    preHandler: authenticate,
    schema: {
      description: 'List packages synced from a connection',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const query = z.object({
      search: z.string().optional(),
      status: z.enum(['SYNCED', 'PENDING', 'ERROR', 'OUTDATED']).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    return registrySyncService.listSyncedPackages(connectionId, request.user!.id, query);
  });

  // Get synced package
  app.get('/packages/:packageId', {
    preHandler: authenticate,
    schema: {
      description: 'Get synced package details',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { packageId } = request.params as { packageId: string };

    return registrySyncService.getSyncedPackage(packageId, request.user!.id);
  });

  // Update synced package
  app.post('/packages/:packageId/update', {
    preHandler: authenticate,
    schema: {
      description: 'Update a synced package to the latest version',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { packageId } = request.params as { packageId: string };
    const body = z.object({
      targetVersion: z.string().optional(),
    }).parse(request.body);

    return registrySyncService.updateSyncedPackage(packageId, request.user!.id, body.targetVersion);
  });

  // Remove synced package
  app.delete('/packages/:packageId', {
    preHandler: authenticate,
    schema: {
      description: 'Remove a synced package',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const { packageId } = request.params as { packageId: string };

    await registrySyncService.removeSyncedPackage(packageId, request.user!.id);
    reply.code(204);
  });

  // Start sync job
  app.post('/sync', {
    preHandler: authenticate,
    schema: {
      description: 'Start a sync job',
      tags: ['Registry Sync'],
    },
  }, async (request, reply) => {
    const body = startSyncJobSchema.parse(request.body);

    const job = await registrySyncService.startSyncJob({
      ...body,
      userId: request.user!.id,
    });

    reply.code(201);
    return job;
  });

  // List sync jobs
  app.get('/connections/:connectionId/jobs', {
    preHandler: authenticate,
    schema: {
      description: 'List sync jobs for a connection',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };
    const query = z.object({
      status: z.enum(['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED']).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    return registrySyncService.listSyncJobs(connectionId, request.user!.id, query);
  });

  // Get sync job
  app.get('/jobs/:jobId', {
    preHandler: authenticate,
    schema: {
      description: 'Get sync job details',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { jobId } = request.params as { jobId: string };

    return registrySyncService.getSyncJob(jobId, request.user!.id);
  });

  // Cancel sync job
  app.post('/jobs/:jobId/cancel', {
    preHandler: authenticate,
    schema: {
      description: 'Cancel a running sync job',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { jobId } = request.params as { jobId: string };

    return registrySyncService.cancelSyncJob(jobId, request.user!.id);
  });

  // Get sync statistics
  app.get('/connections/:connectionId/stats', {
    preHandler: authenticate,
    schema: {
      description: 'Get sync statistics for a connection',
      tags: ['Registry Sync'],
    },
  }, async (request) => {
    const { connectionId } = request.params as { connectionId: string };

    return registrySyncService.getSyncStats(connectionId, request.user!.id);
  });
}
