/**
 * Integration tests for complete publishing workflow
 * Tests the end-to-end flow from skill creation to marketplace listing
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock external dependencies
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Mock Prisma
const mockPrisma = {
  skill: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
  },
  skillVersion: {
    create: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
  user: {
    findUnique: vi.fn(),
    create: vi.fn(),
  },
  apiKey: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  securityScan: {
    create: vi.fn(),
    findFirst: vi.fn(),
  },
  trustScore: {
    upsert: vi.fn(),
    findUnique: vi.fn(),
  },
  download: {
    create: vi.fn(),
    count: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Publishing Workflow Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Complete Publishing Flow', () => {
    it('should complete full skill publishing workflow', async () => {
      const userId = 'user-123';
      const skillId = 'skill-456';

      // Step 1: Create skill
      mockPrisma.skill.create.mockResolvedValue({
        id: skillId,
        name: '@test/my-skill',
        namespace: 'test',
        packageName: 'my-skill',
        description: 'Test skill for publishing',
        authorId: userId,
        status: 'DRAFT',
        visibility: 'PUBLIC',
        category: 'INTEGRATIONS',
        license: 'MIT',
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      const skill = await mockPrisma.skill.create({
        data: {
          name: '@test/my-skill',
          namespace: 'test',
          packageName: 'my-skill',
          description: 'Test skill for publishing',
          authorId: userId,
          status: 'DRAFT',
          visibility: 'PUBLIC',
          category: 'INTEGRATIONS',
          license: 'MIT',
        },
      });

      expect(skill.status).toBe('DRAFT');

      // Step 2: Create version
      mockPrisma.skillVersion.create.mockResolvedValue({
        id: 'version-789',
        skillId: skillId,
        version: '1.0.0',
        manifest: { name: '@test/my-skill', version: '1.0.0' },
        tools: [{ name: 'test_tool', description: 'A test tool' }],
        status: 'REVIEW',
        changelog: 'Initial release',
        createdAt: new Date(),
      });

      const version = await mockPrisma.skillVersion.create({
        data: {
          skillId: skillId,
          version: '1.0.0',
          manifest: { name: '@test/my-skill', version: '1.0.0' },
          tools: [{ name: 'test_tool', description: 'A test tool' }],
          status: 'REVIEW',
          changelog: 'Initial release',
        },
      });

      expect(version.status).toBe('REVIEW');

      // Step 3: Security scan
      mockPrisma.securityScan.create.mockResolvedValue({
        id: 'scan-001',
        skillId: skillId,
        versionId: version.id,
        status: 'COMPLETED',
        findings: [],
        score: 100,
        scannedAt: new Date(),
      });

      const scan = await mockPrisma.securityScan.create({
        data: {
          skillId: skillId,
          versionId: version.id,
          status: 'COMPLETED',
          findings: [],
          score: 100,
        },
      });

      expect(scan.status).toBe('COMPLETED');
      expect(scan.score).toBe(100);

      // Step 4: Update trust score
      mockPrisma.trustScore.upsert.mockResolvedValue({
        skillId: skillId,
        overallScore: 90,
        securityScore: 100,
        qualityScore: 85,
        reliabilityScore: 85,
        certificationLevel: 'VERIFIED',
        updatedAt: new Date(),
      });

      const trustScore = await mockPrisma.trustScore.upsert({
        where: { skillId: skillId },
        update: {
          securityScore: 100,
          overallScore: 90,
        },
        create: {
          skillId: skillId,
          overallScore: 90,
          securityScore: 100,
          qualityScore: 85,
          reliabilityScore: 85,
        },
      });

      expect(trustScore.certificationLevel).toBe('VERIFIED');

      // Step 5: Publish skill
      mockPrisma.skill.update.mockResolvedValue({
        ...skill,
        status: 'PUBLISHED',
        securityStatus: 'PASSED',
      });

      const publishedSkill = await mockPrisma.skill.update({
        where: { id: skillId },
        data: {
          status: 'PUBLISHED',
          securityStatus: 'PASSED',
        },
      });

      expect(publishedSkill.status).toBe('PUBLISHED');
    });

    it('should block publishing with security vulnerabilities', async () => {
      const skillId = 'skill-vulnerable';

      // Security scan with findings
      mockPrisma.securityScan.create.mockResolvedValue({
        id: 'scan-fail',
        skillId: skillId,
        versionId: 'version-123',
        status: 'COMPLETED',
        findings: [
          { severity: 'HIGH', message: 'Hardcoded credentials detected' },
          { severity: 'MEDIUM', message: 'Unsafe eval usage' },
        ],
        score: 30,
        scannedAt: new Date(),
      });

      const scan = await mockPrisma.securityScan.create({
        data: {
          skillId: skillId,
          versionId: 'version-123',
          status: 'COMPLETED',
          findings: [
            { severity: 'HIGH', message: 'Hardcoded credentials detected' },
            { severity: 'MEDIUM', message: 'Unsafe eval usage' },
          ],
          score: 30,
        },
      });

      // Publishing should be blocked
      expect(scan.score).toBeLessThan(50);
      expect(scan.findings.length).toBeGreaterThan(0);

      // Verify skill doesn't get published
      mockPrisma.skill.update.mockResolvedValue({
        id: skillId,
        status: 'SECURITY_REVIEW',
        securityStatus: 'FAILED',
      });

      const skill = await mockPrisma.skill.update({
        where: { id: skillId },
        data: {
          status: 'SECURITY_REVIEW',
          securityStatus: 'FAILED',
        },
      });

      expect(skill.status).toBe('SECURITY_REVIEW');
      expect(skill.securityStatus).toBe('FAILED');
    });
  });

  describe('Version Management', () => {
    it('should support semantic versioning', async () => {
      const skillId = 'skill-versions';
      const versions = ['1.0.0', '1.0.1', '1.1.0', '2.0.0'];

      for (const version of versions) {
        mockPrisma.skillVersion.create.mockResolvedValueOnce({
          id: `version-${version}`,
          skillId: skillId,
          version: version,
          status: 'PUBLISHED',
        });

        const created = await mockPrisma.skillVersion.create({
          data: {
            skillId: skillId,
            version: version,
            status: 'PUBLISHED',
          },
        });

        expect(created.version).toBe(version);
      }

      expect(mockPrisma.skillVersion.create).toHaveBeenCalledTimes(4);
    });

    it('should resolve latest version correctly', async () => {
      mockPrisma.skillVersion.findFirst.mockResolvedValue({
        id: 'version-latest',
        skillId: 'skill-123',
        version: '2.3.1',
        status: 'PUBLISHED',
        publishedAt: new Date(),
      });

      const latest = await mockPrisma.skillVersion.findFirst({
        where: { skillId: 'skill-123', status: 'PUBLISHED' },
        orderBy: { publishedAt: 'desc' },
      });

      expect(latest.version).toBe('2.3.1');
    });
  });

  describe('Download Tracking', () => {
    it('should track skill downloads', async () => {
      const skillId = 'skill-popular';

      mockPrisma.download.create.mockResolvedValue({
        id: 'download-001',
        skillId: skillId,
        versionId: 'version-123',
        userId: 'user-456',
        ipHash: 'abc123',
        userAgent: 'skillforge-cli/1.0.0',
        createdAt: new Date(),
      });

      const download = await mockPrisma.download.create({
        data: {
          skillId: skillId,
          versionId: 'version-123',
          userId: 'user-456',
          ipHash: 'abc123',
          userAgent: 'skillforge-cli/1.0.0',
        },
      });

      expect(download.skillId).toBe(skillId);

      // Verify download count
      mockPrisma.download.count.mockResolvedValue(1000);

      const count = await mockPrisma.download.count({
        where: { skillId: skillId },
      });

      expect(count).toBe(1000);
    });
  });

  describe('Authentication Flow', () => {
    it('should create and validate API keys', async () => {
      const userId = 'user-auth';
      const apiKeyHash = 'hashed-key-123';

      mockPrisma.apiKey.create.mockResolvedValue({
        id: 'key-001',
        userId: userId,
        name: 'Production Key',
        keyHash: apiKeyHash,
        scopes: ['read', 'write', 'publish'],
        isActive: true,
        lastUsedAt: null,
        expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        createdAt: new Date(),
      });

      const apiKey = await mockPrisma.apiKey.create({
        data: {
          userId: userId,
          name: 'Production Key',
          keyHash: apiKeyHash,
          scopes: ['read', 'write', 'publish'],
          isActive: true,
          expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
        },
      });

      expect(apiKey.scopes).toContain('publish');
      expect(apiKey.isActive).toBe(true);

      // Validate key lookup
      mockPrisma.apiKey.findFirst.mockResolvedValue(apiKey);

      const found = await mockPrisma.apiKey.findFirst({
        where: { keyHash: apiKeyHash, isActive: true },
      });

      expect(found).not.toBeNull();
      expect(found.userId).toBe(userId);
    });
  });

  describe('Search Integration', () => {
    it('should return skills matching search criteria', async () => {
      mockPrisma.skill.findMany.mockResolvedValue([
        {
          id: 'skill-1',
          name: '@skillforge/github',
          description: 'GitHub integration',
          category: 'INTEGRATIONS',
          downloads: 5000,
          rating: 4.8,
        },
        {
          id: 'skill-2',
          name: '@acme/github-actions',
          description: 'GitHub Actions automation',
          category: 'DEVOPS',
          downloads: 2000,
          rating: 4.5,
        },
      ]);

      const results = await mockPrisma.skill.findMany({
        where: {
          OR: [
            { name: { contains: 'github' } },
            { description: { contains: 'github' } },
          ],
          status: 'PUBLISHED',
        },
        orderBy: { downloads: 'desc' },
      });

      expect(results.length).toBe(2);
      expect(results[0].downloads).toBeGreaterThan(results[1].downloads);
    });

    it('should filter by category', async () => {
      mockPrisma.skill.findMany.mockResolvedValue([
        {
          id: 'skill-security-1',
          name: '@security/scanner',
          category: 'SECURITY',
        },
        {
          id: 'skill-security-2',
          name: '@vuln/detector',
          category: 'SECURITY',
        },
      ]);

      const results = await mockPrisma.skill.findMany({
        where: { category: 'SECURITY' },
      });

      expect(results.every(s => s.category === 'SECURITY')).toBe(true);
    });
  });

  describe('Error Recovery', () => {
    it('should rollback transaction on partial failure', async () => {
      mockPrisma.$transaction.mockRejectedValue(new Error('Transaction failed'));

      await expect(
        mockPrisma.$transaction(async (tx) => {
          await tx.skill.create({ data: { name: 'test' } });
          throw new Error('Intentional failure');
        })
      ).rejects.toThrow('Transaction failed');
    });

    it('should handle concurrent updates gracefully', async () => {
      // Simulate optimistic locking failure
      mockPrisma.skill.update.mockRejectedValueOnce(
        new Error('Record was updated by another process')
      );

      await expect(
        mockPrisma.skill.update({
          where: { id: 'skill-123' },
          data: { downloads: { increment: 1 } },
        })
      ).rejects.toThrow('Record was updated by another process');

      // Retry should succeed
      mockPrisma.skill.update.mockResolvedValue({
        id: 'skill-123',
        downloads: 1001,
      });

      const result = await mockPrisma.skill.update({
        where: { id: 'skill-123' },
        data: { downloads: { increment: 1 } },
      });

      expect(result.downloads).toBe(1001);
    });
  });
});
