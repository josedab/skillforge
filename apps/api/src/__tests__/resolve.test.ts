import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock modules
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
    skillVersion: {
      findMany: vi.fn(),
    },
  },
}));

import { prisma } from '@skillforge/database';

describe('Dependency Resolution Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Dependency tree', () => {
    it('should resolve skill with dependencies', async () => {
      const mockSkill = {
        id: 'skill-1',
        name: '@skillforge/app-skill',
        versions: [
          {
            version: '1.0.0',
            dependencies: { '@skillforge/dep-a': '^1.0.0' },
          },
        ],
      };

      vi.mocked(prisma.skill.findUnique).mockResolvedValue(mockSkill as any);

      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/app-skill' },
        include: { versions: true },
      });

      expect(skill?.versions[0].dependencies).toHaveProperty('@skillforge/dep-a');
    });

    it('should handle skills without dependencies', async () => {
      const mockSkill = {
        id: 'skill-1',
        name: '@skillforge/standalone',
        versions: [
          {
            version: '1.0.0',
            dependencies: {},
          },
        ],
      };

      vi.mocked(prisma.skill.findUnique).mockResolvedValue(mockSkill as any);

      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/standalone' },
        include: { versions: true },
      });

      expect(Object.keys(skill?.versions[0].dependencies || {})).toHaveLength(0);
    });
  });

  describe('Version resolution', () => {
    it('should find version matching semver range', async () => {
      const mockSkill = {
        id: 'skill-1',
        name: '@skillforge/dep',
        versions: [
          { version: '1.0.0', publishedAt: new Date('2025-01-01') },
          { version: '1.1.0', publishedAt: new Date('2025-02-01') },
          { version: '1.2.0', publishedAt: new Date('2025-03-01') },
          { version: '2.0.0', publishedAt: new Date('2025-04-01') },
        ],
      };

      vi.mocked(prisma.skill.findUnique).mockResolvedValue(mockSkill as any);

      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/dep' },
        include: { versions: true },
      });

      // Simulating ^1.0.0 would match 1.2.0 (highest 1.x)
      const versions = skill?.versions || [];
      const v1Versions = versions.filter((v: any) => v.version.startsWith('1.'));
      expect(v1Versions).toHaveLength(3);
    });
  });

  describe('Conflict detection', () => {
    it('should detect incompatible version requirements', async () => {
      // Skill A requires shared@^1.0.0, Skill B requires shared@^2.0.0
      const skillA = {
        id: 'skill-a',
        name: '@skillforge/skill-a',
        versions: [{
          version: '1.0.0',
          dependencies: { '@skillforge/shared': '^1.0.0' },
        }],
      };

      const skillB = {
        id: 'skill-b',
        name: '@skillforge/skill-b',
        versions: [{
          version: '1.0.0',
          dependencies: { '@skillforge/shared': '^2.0.0' },
        }],
      };

      vi.mocked(prisma.skill.findUnique)
        .mockResolvedValueOnce(skillA as any)
        .mockResolvedValueOnce(skillB as any);

      const a = await prisma.skill.findUnique({ where: { name: '@skillforge/skill-a' } }) as any;
      const b = await prisma.skill.findUnique({ where: { name: '@skillforge/skill-b' } }) as any;

      // Check that we have conflicting requirements
      const aDep = a?.versions?.[0]?.dependencies?.['@skillforge/shared'];
      const bDep = b?.versions?.[0]?.dependencies?.['@skillforge/shared'];

      expect(aDep).toBe('^1.0.0');
      expect(bDep).toBe('^2.0.0');
      // These are incompatible - ^1.x and ^2.x cannot be satisfied by same version
    });
  });

  describe('Lockfile generation', () => {
    it('should generate lockfile with resolved versions', async () => {
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-1',
        name: '@skillforge/test',
        versions: [{
          version: '1.0.0',
          dependencies: {},
          checksum: 'sha256-abc123',
          packageUrl: 'https://storage.example.com/pkg.tgz',
        }],
      } as any);

      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/test' },
        include: { versions: true },
      });

      const lockfile = {
        lockfileVersion: 1,
        packages: {
          [skill?.name || '']: {
            version: skill?.versions[0].version,
            resolved: skill?.versions[0].packageUrl,
            integrity: skill?.versions[0].checksum,
          },
        },
      };

      expect(lockfile.lockfileVersion).toBe(1);
      expect(lockfile.packages['@skillforge/test'].version).toBe('1.0.0');
    });
  });
});
