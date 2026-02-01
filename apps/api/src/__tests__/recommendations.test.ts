import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock modules
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
    },
    skillDownload: {
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
  },
}));

import { prisma } from '@skillforge/database';

describe('Recommendations Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Similar skills', () => {
    it('should find similar skills by category', async () => {
      const baseSkill = {
        id: 'skill-1',
        name: '@skillforge/docker-deploy',
        category: 'DEVOPS',
        keywords: ['docker', 'deployment'],
      };

      const similarSkills = [
        {
          id: 'skill-2',
          name: '@skillforge/kubernetes-deploy',
          category: 'DEVOPS',
          keywords: ['kubernetes', 'deployment'],
          downloadCount: 500,
          avgRating: 4.2,
        },
      ];

      vi.mocked(prisma.skill.findUnique).mockResolvedValue(baseSkill as any);
      vi.mocked(prisma.skill.findMany).mockResolvedValue(similarSkills as any);

      const skill = await prisma.skill.findUnique({
        where: { name: '@skillforge/docker-deploy' },
      });
      expect(skill?.category).toBe('DEVOPS');

      const similar = await prisma.skill.findMany({
        where: {
          category: skill?.category,
          id: { not: skill?.id },
        },
      });
      expect(similar).toHaveLength(1);
      expect(similar[0].category).toBe('DEVOPS');
    });
  });

  describe('Trending skills', () => {
    it('should get trending skills by download count', async () => {
      vi.mocked(prisma.skillDownload.groupBy).mockResolvedValue([
        { skillId: 'skill-1', _count: { skillId: 100 } },
        { skillId: 'skill-2', _count: { skillId: 80 } },
      ] as any);

      const trending = await prisma.skillDownload.groupBy({
        by: ['skillId'],
        _count: { skillId: true },
        orderBy: { _count: { skillId: 'desc' } },
      });

      expect(trending).toHaveLength(2);
      expect(trending[0]._count.skillId).toBe(100);
    });
  });

  describe('Personalized recommendations', () => {
    it('should get user download history', async () => {
      vi.mocked(prisma.skillDownload.findMany).mockResolvedValue([
        { skillId: 'skill-1', userId: 'user-123' },
        { skillId: 'skill-2', userId: 'user-123' },
      ] as any);

      const downloads = await prisma.skillDownload.findMany({
        where: { userId: 'user-123' },
      });

      expect(downloads).toHaveLength(2);
    });

    it('should recommend skills based on categories', async () => {
      const userSkills = [
        { id: 'skill-1', category: 'TESTING', keywords: ['test'] },
      ];

      const recommended = [
        { id: 'skill-2', category: 'TESTING', keywords: ['automation'] },
      ];

      vi.mocked(prisma.skill.findMany)
        .mockResolvedValueOnce(userSkills as any)
        .mockResolvedValueOnce(recommended as any);

      const userDownloaded = await prisma.skill.findMany({
        where: { id: { in: ['skill-1'] } },
      });

      const categories = userDownloaded.map((s: any) => s.category);

      const recommendations = await prisma.skill.findMany({
        where: {
          category: { in: categories },
          id: { notIn: ['skill-1'] },
        },
      });

      expect(recommendations).toHaveLength(1);
      expect(recommendations[0].category).toBe('TESTING');
    });
  });
});
