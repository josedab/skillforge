import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';
import crypto from 'crypto';

import {
  RegistryType,
  ConnectionStatus,
  SyncDirection,
  SyncStatus,
  ConflictResolution,
  PackageStatus,
  ExternalRegistry,
  RegistryConnection,
  RegistryCredentials,
  SyncConfig,
  SyncFilters,
  PackageMapping,
  ConnectionStats,
  SyncedPackage,
  PackageMetadata,
  SyncHistoryEntry,
  SyncJob,
  SyncJobPackage,
  SyncProgress,
  SyncLogEntry,
  SyncConflict,
  RegistryWebhook,
  CreateConnectionInput,
  StartSyncInput,
  ResolveConflictInput,
  AddMappingInput,
  BUILTIN_REGISTRIES,
} from './types';

const logger = createChildLogger('registry-sync-service');

// In-memory job tracking
const activeSyncJobs = new Map<string, SyncJob>();

export class RegistrySyncService {
  // ============================================================================
  // Registry Management
  // ============================================================================

  async listRegistries(): Promise<ExternalRegistry[]> {
    const customRegistries = await prisma.externalRegistry.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
    });

    const custom = customRegistries.map(r => this.mapRegistry(r));
    const builtin = BUILTIN_REGISTRIES.map((r, i) => ({
      id: `builtin-${r.name}`,
      ...r,
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    return [...builtin, ...custom];
  }

  async getRegistry(registryId: string): Promise<ExternalRegistry> {
    // Check built-in first
    if (registryId.startsWith('builtin-')) {
      const name = registryId.replace('builtin-', '');
      const builtin = BUILTIN_REGISTRIES.find(r => r.name === name);
      if (builtin) {
        return { id: registryId, ...builtin, createdAt: new Date(), updatedAt: new Date() };
      }
    }

    const registry = await prisma.externalRegistry.findUnique({
      where: { id: registryId },
    });

    if (!registry) {
      throw Errors.notFound('Registry not found');
    }

    return this.mapRegistry(registry);
  }

  // ============================================================================
  // Connection Management
  // ============================================================================

  async createConnection(userId: string, input: CreateConnectionInput): Promise<RegistryConnection> {
    // Verify organization access
    const orgMember = await prisma.organizationMember.findFirst({
      where: {
        organizationId: input.organizationId,
        userId,
        role: { in: ['OWNER', 'ADMIN'] },
      },
    });

    if (!orgMember) {
      throw Errors.forbidden('You must be an admin to create registry connections');
    }

    // Get registry
    const registry = await this.getRegistry(input.registryId);

    // Validate credentials
    const authMethod = registry.authMethods.find(m => m.type === input.credentials.authMethod);
    if (!authMethod) {
      throw Errors.validation(`Invalid auth method: ${input.credentials.authMethod}`);
    }

    // Encrypt credentials
    const encryptedCredentials = this.encryptCredentials(input.credentials.values);

    const connection = await prisma.registryConnection.create({
      data: {
        organizationId: input.organizationId,
        registryId: input.registryId,
        registryType: registry.type,
        registryName: registry.displayName,
        name: input.name,
        status: 'PENDING',
        direction: input.direction,
        conflictResolution: input.conflictResolution,
        credentials: {
          authMethod: input.credentials.authMethod,
          encryptedCredentials,
          scope: input.credentials.scope,
        } as Prisma.JsonObject,
        syncConfig: (input.syncConfig || {
          autoSync: true,
          syncIntervalMinutes: 60,
          syncOnPublish: true,
          syncOnWebhook: true,
          filters: { includePatterns: ['*'], excludePatterns: [] },
          transformations: [],
        }) as Prisma.JsonObject,
        mappings: [],
        stats: {
          totalPackages: 0,
          syncedPackages: 0,
          pendingPackages: 0,
          errorPackages: 0,
          totalSyncs: 0,
          failedSyncs: 0,
        } as Prisma.JsonObject,
      },
    });

    // Test connection
    this.testConnection(connection.id);

    logger.info({
      connectionId: connection.id,
      registryType: registry.type,
      organizationId: input.organizationId,
    }, 'Registry connection created');

    return this.mapConnection(connection);
  }

  async getConnection(connectionId: string, userId: string): Promise<RegistryConnection> {
    const connection = await prisma.registryConnection.findUnique({
      where: { id: connectionId },
    });

    if (!connection) {
      throw Errors.notFound('Connection not found');
    }

    // Verify access
    const hasAccess = await prisma.organizationMember.findFirst({
      where: {
        organizationId: connection.organizationId,
        userId,
      },
    });

    if (!hasAccess) {
      throw Errors.forbidden('You do not have access to this connection');
    }

    return this.mapConnection(connection);
  }

  async getOrganizationConnections(organizationId: string, userId: string): Promise<RegistryConnection[]> {
    // Verify access
    const hasAccess = await prisma.organizationMember.findFirst({
      where: { organizationId, userId },
    });

    if (!hasAccess) {
      throw Errors.forbidden('You do not have access to this organization');
    }

    const connections = await prisma.registryConnection.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });

    return connections.map(c => this.mapConnection(c));
  }

  async deleteConnection(connectionId: string, userId: string): Promise<void> {
    const connection = await this.getConnection(connectionId, userId);

    // Verify admin access
    const isAdmin = await prisma.organizationMember.findFirst({
      where: {
        organizationId: connection.organizationId,
        userId,
        role: { in: ['OWNER', 'ADMIN'] },
      },
    });

    if (!isAdmin) {
      throw Errors.forbidden('Only admins can delete connections');
    }

    await prisma.registryConnection.delete({
      where: { id: connectionId },
    });

    logger.info({ connectionId }, 'Registry connection deleted');
  }

  private async testConnection(connectionId: string): Promise<boolean> {
    try {
      const connection = await prisma.registryConnection.findUnique({
        where: { id: connectionId },
      });

      if (!connection) return false;

      // Decrypt credentials and test
      const credentials = connection.credentials as unknown as RegistryCredentials;
      const decrypted = this.decryptCredentials(credentials.encryptedCredentials);

      // In production, make actual API call to registry
      // For now, simulate success
      const success = true;

      await prisma.registryConnection.update({
        where: { id: connectionId },
        data: {
          status: success ? 'CONNECTED' : 'ERROR',
          errorMessage: success ? null : 'Connection test failed',
        },
      });

      return success;
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      await prisma.registryConnection.update({
        where: { id: connectionId },
        data: {
          status: 'ERROR',
          errorMessage: error,
          lastErrorAt: new Date(),
        },
      });
      return false;
    }
  }

  // ============================================================================
  // Package Mapping
  // ============================================================================

  async addMapping(userId: string, input: AddMappingInput): Promise<PackageMapping> {
    const connection = await this.getConnection(input.connectionId, userId);

    // Check for existing mapping
    const mappings = connection.mappings;
    const existing = mappings.find(
      m => m.localPackage === input.localPackage || m.remotePackage === input.remotePackage
    );

    if (existing) {
      throw Errors.conflict('A mapping for this package already exists');
    }

    const mapping: PackageMapping = {
      id: uuidv4(),
      localPackage: input.localPackage,
      remotePackage: input.remotePackage,
      direction: input.direction,
      status: 'PENDING',
    };

    mappings.push(mapping);

    await prisma.registryConnection.update({
      where: { id: input.connectionId },
      data: {
        mappings: mappings as unknown as Prisma.JsonArray,
      },
    });

    logger.info({
      connectionId: input.connectionId,
      localPackage: input.localPackage,
      remotePackage: input.remotePackage,
    }, 'Package mapping added');

    return mapping;
  }

  async removeMapping(connectionId: string, userId: string, mappingId: string): Promise<void> {
    const connection = await this.getConnection(connectionId, userId);

    const mappings = connection.mappings.filter(m => m.id !== mappingId);

    await prisma.registryConnection.update({
      where: { id: connectionId },
      data: {
        mappings: mappings as unknown as Prisma.JsonArray,
      },
    });

    logger.info({ connectionId, mappingId }, 'Package mapping removed');
  }

  // ============================================================================
  // Sync Operations
  // ============================================================================

  async startSync(userId: string, input: StartSyncInput): Promise<SyncJob> {
    const connection = await this.getConnection(input.connectionId, userId);

    if (connection.status === 'SYNCING') {
      throw Errors.conflict('Sync already in progress');
    }

    // Determine packages to sync
    let packagesToSync: SyncJobPackage[] = [];

    if (input.packages && input.packages.length > 0) {
      // Sync specific packages
      packagesToSync = input.packages.map(pkg => {
        const mapping = connection.mappings.find(m => m.localPackage === pkg || m.remotePackage === pkg);
        return {
          localPackage: mapping?.localPackage || pkg,
          remotePackage: mapping?.remotePackage || pkg,
          version: 'latest',
          status: 'PENDING' as const,
        };
      });
    } else {
      // Sync all mapped packages
      packagesToSync = connection.mappings.map(m => ({
        localPackage: m.localPackage,
        remotePackage: m.remotePackage,
        version: 'latest',
        status: 'PENDING' as const,
      }));
    }

    const job: SyncJob = {
      id: uuidv4(),
      connectionId: input.connectionId,
      status: 'IN_PROGRESS',
      direction: input.direction || connection.direction,
      trigger: 'MANUAL',
      packages: packagesToSync,
      progress: {
        total: packagesToSync.length,
        completed: 0,
        failed: 0,
        skipped: 0,
        percentage: 0,
      },
      logs: [
        { timestamp: new Date(), level: 'INFO', message: 'Sync job started' },
      ],
      startedAt: new Date(),
    };

    activeSyncJobs.set(job.id, job);

    // Update connection status
    await prisma.registryConnection.update({
      where: { id: input.connectionId },
      data: { status: 'SYNCING' },
    });

    // Store job in database
    await prisma.syncJob.create({
      data: {
        id: job.id,
        connectionId: job.connectionId,
        status: job.status,
        direction: job.direction,
        trigger: job.trigger,
        packages: job.packages as unknown as Prisma.JsonArray,
        progress: job.progress as unknown as Prisma.JsonObject,
        logs: job.logs as unknown as Prisma.JsonArray,
        startedAt: job.startedAt,
      },
    });

    // Run sync asynchronously
    this.runSync(job.id, connection, packagesToSync, input.force || false);

    logger.info({
      jobId: job.id,
      connectionId: input.connectionId,
      packageCount: packagesToSync.length,
    }, 'Sync job started');

    return job;
  }

  async getSyncJob(jobId: string, userId: string): Promise<SyncJob> {
    const job = activeSyncJobs.get(jobId);
    if (job) {
      // Verify access
      await this.getConnection(job.connectionId, userId);
      return job;
    }

    const dbJob = await prisma.syncJob.findUnique({
      where: { id: jobId },
    });

    if (!dbJob) {
      throw Errors.notFound('Sync job not found');
    }

    // Verify access
    await this.getConnection(dbJob.connectionId, userId);

    return {
      id: dbJob.id,
      connectionId: dbJob.connectionId,
      status: dbJob.status as SyncStatus,
      direction: dbJob.direction as SyncDirection,
      trigger: dbJob.trigger as SyncJob['trigger'],
      packages: dbJob.packages as unknown as SyncJobPackage[],
      progress: dbJob.progress as unknown as SyncProgress,
      logs: dbJob.logs as unknown as SyncLogEntry[],
      startedAt: dbJob.startedAt,
      completedAt: dbJob.completedAt || undefined,
      error: dbJob.error || undefined,
    };
  }

  async cancelSync(jobId: string, userId: string): Promise<void> {
    const job = await this.getSyncJob(jobId, userId);

    if (job.status !== 'IN_PROGRESS') {
      throw Errors.validation('Only in-progress jobs can be cancelled');
    }

    job.status = 'CANCELLED';
    job.completedAt = new Date();

    activeSyncJobs.set(jobId, job);

    await prisma.syncJob.update({
      where: { id: jobId },
      data: {
        status: 'CANCELLED',
        completedAt: new Date(),
      },
    });

    await prisma.registryConnection.update({
      where: { id: job.connectionId },
      data: { status: 'CONNECTED' },
    });

    logger.info({ jobId }, 'Sync job cancelled');
  }

  private async runSync(
    jobId: string,
    connection: RegistryConnection,
    packages: SyncJobPackage[],
    force: boolean
  ): Promise<void> {
    const job = activeSyncJobs.get(jobId);
    if (!job) return;

    try {
      for (let i = 0; i < packages.length; i++) {
        // Check if cancelled
        if (job.status === 'CANCELLED') break;

        const pkg = packages[i];
        job.progress.currentPackage = pkg.localPackage;

        try {
          // Simulate sync operation
          await new Promise(resolve => setTimeout(resolve, 500));

          // Check for conflicts (mock)
          const hasConflict = false;

          if (hasConflict && !force && connection.conflictResolution === 'MANUAL') {
            // Create conflict record
            pkg.status = 'FAILED';
            pkg.error = 'Conflict detected';
            job.progress.failed++;
          } else {
            pkg.status = 'COMPLETED';
            job.progress.completed++;
          }
        } catch (err) {
          pkg.status = 'FAILED';
          pkg.error = err instanceof Error ? err.message : 'Unknown error';
          job.progress.failed++;
        }

        job.progress.percentage = Math.round(((i + 1) / packages.length) * 100);
        job.logs.push({
          timestamp: new Date(),
          level: pkg.status === 'COMPLETED' ? 'INFO' : 'ERROR',
          message: pkg.status === 'COMPLETED'
            ? `Synced ${pkg.localPackage}`
            : `Failed to sync ${pkg.localPackage}: ${pkg.error}`,
          package: pkg.localPackage,
        });
      }

      // Complete job
      job.status = job.progress.failed > 0 && job.progress.completed === 0 ? 'FAILED' : 'COMPLETED';
      job.completedAt = new Date();
      job.progress.currentPackage = undefined;

      // Update database
      await prisma.syncJob.update({
        where: { id: jobId },
        data: {
          status: job.status,
          packages: job.packages as unknown as Prisma.JsonArray,
          progress: job.progress as unknown as Prisma.JsonObject,
          logs: job.logs as unknown as Prisma.JsonArray,
          completedAt: job.completedAt,
        },
      });

      // Update connection
      const stats = connection.stats;
      stats.totalSyncs++;
      if (job.status === 'FAILED') stats.failedSyncs++;
      stats.syncedPackages += job.progress.completed;

      await prisma.registryConnection.update({
        where: { id: connection.id },
        data: {
          status: 'CONNECTED',
          lastSyncAt: new Date(),
          stats: stats as unknown as Prisma.JsonObject,
        },
      });

      logger.info({
        jobId,
        completed: job.progress.completed,
        failed: job.progress.failed,
      }, 'Sync job completed');
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      job.status = 'FAILED';
      job.error = error;
      job.completedAt = new Date();

      await prisma.syncJob.update({
        where: { id: jobId },
        data: {
          status: 'FAILED',
          error,
          completedAt: new Date(),
        },
      });

      await prisma.registryConnection.update({
        where: { id: connection.id },
        data: {
          status: 'ERROR',
          errorMessage: error,
          lastErrorAt: new Date(),
        },
      });

      logger.error({ jobId, error }, 'Sync job failed');
    }
  }

  // ============================================================================
  // Conflict Resolution
  // ============================================================================

  async getConflicts(connectionId: string, userId: string): Promise<SyncConflict[]> {
    await this.getConnection(connectionId, userId);

    const conflicts = await prisma.syncConflict.findMany({
      where: { connectionId, resolvedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    return conflicts.map(c => ({
      id: c.id,
      connectionId: c.connectionId,
      packageId: c.packageId,
      localPackage: c.localPackage,
      remotePackage: c.remotePackage,
      localVersion: c.localVersion,
      remoteVersion: c.remoteVersion,
      conflictType: c.conflictType as SyncConflict['conflictType'],
      localChanges: c.localChanges as unknown as SyncConflict['localChanges'],
      remoteChanges: c.remoteChanges as unknown as SyncConflict['remoteChanges'],
      resolvedAt: c.resolvedAt || undefined,
      resolvedBy: c.resolvedBy || undefined,
      resolution: c.resolution as SyncConflict['resolution'] | undefined,
      createdAt: c.createdAt,
    }));
  }

  async resolveConflict(userId: string, input: ResolveConflictInput): Promise<void> {
    const conflict = await prisma.syncConflict.findUnique({
      where: { id: input.conflictId },
    });

    if (!conflict) {
      throw Errors.notFound('Conflict not found');
    }

    // Verify access
    await this.getConnection(conflict.connectionId, userId);

    await prisma.syncConflict.update({
      where: { id: input.conflictId },
      data: {
        resolvedAt: new Date(),
        resolvedBy: userId,
        resolution: input.resolution,
      },
    });

    logger.info({
      conflictId: input.conflictId,
      resolution: input.resolution,
    }, 'Conflict resolved');
  }

  // ============================================================================
  // Synced Packages
  // ============================================================================

  async getSyncedPackages(
    connectionId: string,
    userId: string,
    options: { status?: PackageStatus; page?: number; limit?: number } = {}
  ): Promise<{ packages: SyncedPackage[]; total: number }> {
    await this.getConnection(connectionId, userId);

    const where: Prisma.SyncedPackageWhereInput = { connectionId };
    if (options.status) where.status = options.status;

    const [packages, total] = await Promise.all([
      prisma.syncedPackage.findMany({
        where,
        skip: ((options.page || 1) - 1) * (options.limit || 20),
        take: options.limit || 20,
        orderBy: { lastSyncedAt: 'desc' },
      }),
      prisma.syncedPackage.count({ where }),
    ]);

    return {
      packages: packages.map(p => ({
        id: p.id,
        connectionId: p.connectionId,
        localSkillId: p.localSkillId,
        localVersion: p.localVersion,
        remotePackage: p.remotePackage,
        remoteVersion: p.remoteVersion,
        status: p.status as PackageStatus,
        metadata: p.metadata as unknown as PackageMetadata,
        syncHistory: (p.syncHistory as unknown as SyncHistoryEntry[]) || [],
        lastSyncedAt: p.lastSyncedAt,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
      total,
    };
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private mapRegistry(record: {
    id: string;
    type: string;
    name: string;
    displayName: string;
    url: string;
    apiUrl: string | null;
    logoUrl: string | null;
    description: string;
    features: Prisma.JsonValue;
    authMethods: Prisma.JsonValue;
    rateLimit: Prisma.JsonValue;
    isBuiltin: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): ExternalRegistry {
    return {
      id: record.id,
      type: record.type as RegistryType,
      name: record.name,
      displayName: record.displayName,
      url: record.url,
      apiUrl: record.apiUrl || undefined,
      logoUrl: record.logoUrl || undefined,
      description: record.description,
      features: record.features as unknown as ExternalRegistry['features'],
      authMethods: record.authMethods as unknown as ExternalRegistry['authMethods'],
      rateLimit: record.rateLimit as unknown as ExternalRegistry['rateLimit'],
      isBuiltin: record.isBuiltin,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private mapConnection(record: {
    id: string;
    organizationId: string;
    registryId: string;
    registryType: string;
    registryName: string;
    name: string;
    status: string;
    direction: string;
    conflictResolution: string;
    credentials: Prisma.JsonValue;
    syncConfig: Prisma.JsonValue;
    mappings: Prisma.JsonValue;
    stats: Prisma.JsonValue;
    lastSyncAt: Date | null;
    lastErrorAt: Date | null;
    errorMessage: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): RegistryConnection {
    return {
      id: record.id,
      organizationId: record.organizationId,
      registryId: record.registryId,
      registryType: record.registryType as RegistryType,
      registryName: record.registryName,
      name: record.name,
      status: record.status as ConnectionStatus,
      direction: record.direction as SyncDirection,
      conflictResolution: record.conflictResolution as ConflictResolution,
      credentials: record.credentials as unknown as RegistryCredentials,
      syncConfig: (record.syncConfig as unknown as SyncConfig) || { autoSync: true, syncIntervalMinutes: 60, syncOnPublish: true, syncOnWebhook: true, filters: { includePatterns: ['*'], excludePatterns: [] }, transformations: [] },
      mappings: (record.mappings as unknown as PackageMapping[]) || [],
      stats: (record.stats as unknown as ConnectionStats) || { totalPackages: 0, syncedPackages: 0, pendingPackages: 0, errorPackages: 0, totalSyncs: 0, failedSyncs: 0 },
      lastSyncAt: record.lastSyncAt || undefined,
      lastErrorAt: record.lastErrorAt || undefined,
      errorMessage: record.errorMessage || undefined,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private encryptCredentials(credentials: Record<string, string>): Record<string, unknown> {
    // In production, use proper encryption (AWS KMS, HashiCorp Vault)
    // For now, return as-is
    return credentials;
  }

  private decryptCredentials(encrypted: Record<string, unknown>): Record<string, string> {
    // In production, decrypt the credentials
    return encrypted as Record<string, string>;
  }
}

export const registrySyncService = new RegistrySyncService();
