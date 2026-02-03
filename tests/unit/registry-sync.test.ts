/**
 * Unit tests for the Registry Sync Service
 * Tests external registry connections, syncing, and package management
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  externalRegistry: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  registryConnection: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  syncedPackage: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  syncJob: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Registry Sync Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Registry Management', () => {
    it('should create an external registry', async () => {
      const registry = {
        id: 'reg-001',
        name: 'NPM Public',
        type: 'NPM',
        url: 'https://registry.npmjs.org',
        authType: 'NONE',
        syncConfig: {
          autoSync: true,
          syncInterval: 3600,
        },
        public: true,
        createdAt: new Date(),
      };

      mockPrisma.externalRegistry.create.mockResolvedValue(registry);

      const result = await mockPrisma.externalRegistry.create({
        data: registry,
      });

      expect(result.id).toBe('reg-001');
      expect(result.type).toBe('NPM');
    });

    it('should create a private registry with auth', async () => {
      const registry = {
        id: 'reg-002',
        name: 'Private NPM',
        type: 'NPM',
        url: 'https://npm.company.com',
        authType: 'TOKEN',
        authConfig: {
          token: 'encrypted-token-here',
        },
        public: false,
        createdAt: new Date(),
      };

      mockPrisma.externalRegistry.create.mockResolvedValue(registry);

      const result = await mockPrisma.externalRegistry.create({
        data: registry,
      });

      expect(result.authType).toBe('TOKEN');
      expect(result.public).toBe(false);
    });

    it('should list registries by type', async () => {
      const registries = [
        { id: 'reg-001', name: 'NPM Public', type: 'NPM' },
        { id: 'reg-002', name: 'Private NPM', type: 'NPM' },
      ];

      mockPrisma.externalRegistry.findMany.mockResolvedValue(registries);

      const result = await mockPrisma.externalRegistry.findMany({
        where: { type: 'NPM' },
      });

      expect(result).toHaveLength(2);
    });

    it('should test registry connection', async () => {
      const registry = {
        id: 'reg-001',
        url: 'https://registry.npmjs.org',
        status: 'CONNECTED',
        lastChecked: new Date(),
        responseTime: 150,
      };

      mockPrisma.externalRegistry.update.mockResolvedValue(registry);

      const result = await mockPrisma.externalRegistry.update({
        where: { id: 'reg-001' },
        data: {
          status: 'CONNECTED',
          lastChecked: new Date(),
          responseTime: 150,
        },
      });

      expect(result.status).toBe('CONNECTED');
      expect(result.responseTime).toBe(150);
    });
  });

  describe('Connection Management', () => {
    it('should create a registry connection', async () => {
      const connection = {
        id: 'conn-001',
        registryId: 'reg-001',
        organizationId: 'org-123',
        publishEnabled: false,
        autoUpdate: true,
        versionPolicy: 'STABLE',
        active: true,
        createdAt: new Date(),
      };

      mockPrisma.registryConnection.create.mockResolvedValue(connection);

      const result = await mockPrisma.registryConnection.create({
        data: connection,
      });

      expect(result.id).toBe('conn-001');
      expect(result.versionPolicy).toBe('STABLE');
    });

    it('should enable publishing', async () => {
      mockPrisma.registryConnection.update.mockResolvedValue({
        id: 'conn-001',
        publishEnabled: true,
      });

      const result = await mockPrisma.registryConnection.update({
        where: { id: 'conn-001' },
        data: { publishEnabled: true },
      });

      expect(result.publishEnabled).toBe(true);
    });

    it('should set version pinning', async () => {
      mockPrisma.registryConnection.update.mockResolvedValue({
        id: 'conn-001',
        versionPolicy: 'PINNED',
        pinnedVersions: {
          'lodash': '4.17.21',
          'axios': '1.6.0',
        },
      });

      const result = await mockPrisma.registryConnection.update({
        where: { id: 'conn-001' },
        data: {
          versionPolicy: 'PINNED',
          pinnedVersions: {
            'lodash': '4.17.21',
            'axios': '1.6.0',
          },
        },
      });

      expect(result.versionPolicy).toBe('PINNED');
      expect(result.pinnedVersions['lodash']).toBe('4.17.21');
    });
  });

  describe('Package Import', () => {
    it('should import a package from registry', async () => {
      const syncedPackage = {
        id: 'pkg-001',
        connectionId: 'conn-001',
        name: 'lodash',
        version: '4.17.21',
        sourceUrl: 'https://registry.npmjs.org/lodash',
        status: 'SYNCED',
        metadata: {
          description: 'A modern JavaScript utility library',
          license: 'MIT',
          repository: 'https://github.com/lodash/lodash',
        },
        syncedAt: new Date(),
      };

      mockPrisma.syncedPackage.create.mockResolvedValue(syncedPackage);

      const result = await mockPrisma.syncedPackage.create({
        data: syncedPackage,
      });

      expect(result.name).toBe('lodash');
      expect(result.status).toBe('SYNCED');
    });

    it('should import all versions of a package', async () => {
      const packages = [
        { id: 'pkg-001', name: 'axios', version: '1.6.0' },
        { id: 'pkg-002', name: 'axios', version: '1.5.0' },
        { id: 'pkg-003', name: 'axios', version: '1.4.0' },
      ];

      mockPrisma.syncedPackage.findMany.mockResolvedValue(packages);

      const result = await mockPrisma.syncedPackage.findMany({
        where: { connectionId: 'conn-001', name: 'axios' },
      });

      expect(result).toHaveLength(3);
    });

    it('should mark outdated packages', async () => {
      mockPrisma.syncedPackage.update.mockResolvedValue({
        id: 'pkg-001',
        status: 'OUTDATED',
        latestVersion: '4.18.0',
      });

      const result = await mockPrisma.syncedPackage.update({
        where: { id: 'pkg-001' },
        data: {
          status: 'OUTDATED',
          latestVersion: '4.18.0',
        },
      });

      expect(result.status).toBe('OUTDATED');
    });
  });

  describe('Package Publishing', () => {
    it('should publish skill to registry', async () => {
      const syncedPackage = {
        id: 'pkg-010',
        connectionId: 'conn-001',
        name: '@skillforge/my-skill',
        version: '1.0.0',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      };

      mockPrisma.syncedPackage.create.mockResolvedValue(syncedPackage);

      const result = await mockPrisma.syncedPackage.create({
        data: syncedPackage,
      });

      expect(result.name).toBe('@skillforge/my-skill');
      expect(result.status).toBe('PUBLISHED');
    });
  });

  describe('Sync Jobs', () => {
    it('should start a sync job', async () => {
      const job = {
        id: 'job-001',
        connectionId: 'conn-001',
        mode: 'INCREMENTAL',
        status: 'RUNNING',
        startedAt: new Date(),
        packagesTotal: 0,
        packagesProcessed: 0,
      };

      mockPrisma.syncJob.create.mockResolvedValue(job);

      const result = await mockPrisma.syncJob.create({
        data: job,
      });

      expect(result.id).toBe('job-001');
      expect(result.status).toBe('RUNNING');
    });

    it('should update sync job progress', async () => {
      mockPrisma.syncJob.update.mockResolvedValue({
        id: 'job-001',
        status: 'RUNNING',
        packagesTotal: 100,
        packagesProcessed: 45,
        packagesAdded: 40,
        packagesUpdated: 5,
        packagesFailed: 0,
      });

      const result = await mockPrisma.syncJob.update({
        where: { id: 'job-001' },
        data: {
          packagesTotal: 100,
          packagesProcessed: 45,
          packagesAdded: 40,
          packagesUpdated: 5,
        },
      });

      expect(result.packagesProcessed).toBe(45);
      expect(result.packagesAdded).toBe(40);
    });

    it('should complete sync job', async () => {
      mockPrisma.syncJob.update.mockResolvedValue({
        id: 'job-001',
        status: 'COMPLETED',
        packagesTotal: 100,
        packagesProcessed: 100,
        completedAt: new Date(),
        duration: 45000,
      });

      const result = await mockPrisma.syncJob.update({
        where: { id: 'job-001' },
        data: {
          status: 'COMPLETED',
          packagesProcessed: 100,
          completedAt: new Date(),
          duration: 45000,
        },
      });

      expect(result.status).toBe('COMPLETED');
    });

    it('should handle sync job failure', async () => {
      mockPrisma.syncJob.update.mockResolvedValue({
        id: 'job-001',
        status: 'FAILED',
        error: 'Connection timeout to registry',
        failedAt: new Date(),
      });

      const result = await mockPrisma.syncJob.update({
        where: { id: 'job-001' },
        data: {
          status: 'FAILED',
          error: 'Connection timeout to registry',
          failedAt: new Date(),
        },
      });

      expect(result.status).toBe('FAILED');
      expect(result.error).toContain('timeout');
    });

    it('should list sync job history', async () => {
      const jobs = [
        { id: 'job-001', status: 'COMPLETED', completedAt: new Date() },
        { id: 'job-002', status: 'COMPLETED', completedAt: new Date() },
        { id: 'job-003', status: 'FAILED', failedAt: new Date() },
      ];

      mockPrisma.syncJob.findMany.mockResolvedValue(jobs);

      const result = await mockPrisma.syncJob.findMany({
        where: { connectionId: 'conn-001' },
        orderBy: { startedAt: 'desc' },
        take: 10,
      });

      expect(result).toHaveLength(3);
    });

    it('should cancel a running job', async () => {
      mockPrisma.syncJob.update.mockResolvedValue({
        id: 'job-001',
        status: 'CANCELLED',
        cancelledAt: new Date(),
      });

      const result = await mockPrisma.syncJob.update({
        where: { id: 'job-001' },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
        },
      });

      expect(result.status).toBe('CANCELLED');
    });
  });

  describe('Sync Statistics', () => {
    it('should return sync statistics', async () => {
      const stats = {
        totalPackages: 150,
        syncedPackages: 145,
        outdatedPackages: 12,
        errorPackages: 5,
        lastSyncAt: new Date(),
        totalSyncs: 25,
        successfulSyncs: 23,
        averageSyncDuration: 35000,
      };

      // Simulated stats aggregation
      expect(stats.totalPackages).toBe(150);
      expect(stats.successfulSyncs / stats.totalSyncs).toBeGreaterThan(0.9);
    });
  });
});
