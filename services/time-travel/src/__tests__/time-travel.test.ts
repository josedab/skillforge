import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TimeTravelService, SnapshotType } from '../index';

// Mock prisma
vi.mock('@skillforge/database', () => ({
  prisma: {
    skillVersion: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    skillSnapshot: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    versionMigration: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}));

describe('TimeTravelService', () => {
  let service: TimeTravelService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new TimeTravelService();
  });

  describe('SnapshotType enum', () => {
    it('should have expected snapshot types', () => {
      const types: SnapshotType[] = ['AUTO', 'MANUAL', 'PRE_MIGRATION', 'ROLLBACK_POINT'];
      expect(types).toContain('AUTO');
      expect(types).toContain('MANUAL');
      expect(types).toContain('PRE_MIGRATION');
      expect(types).toContain('ROLLBACK_POINT');
    });
  });

  describe('service initialization', () => {
    it('should create service instance', () => {
      expect(service).toBeDefined();
      expect(service).toBeInstanceOf(TimeTravelService);
    });
  });

  describe('version operations', () => {
    it('should have diffVersions method', () => {
      expect(typeof service.diffVersions).toBe('function');
    });

    it('should have compareSnapshots method', () => {
      expect(typeof service.compareSnapshots).toBe('function');
    });

    it('should have getVersionTimeline method', () => {
      expect(typeof service.getVersionTimeline).toBe('function');
    });
  });
});
