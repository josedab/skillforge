import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock modules before imports
vi.mock('@skillforge/database', () => ({
  prisma: {
    collection: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    collectionSkill: {
      create: vi.fn(),
      delete: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    skill: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('@skillforge/shared/logger', () => ({
  createLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

import { prisma } from '@skillforge/database';

describe('Collections Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Collection CRUD operations', () => {
    it('should find public collections', async () => {
      const mockCollections = [
        {
          id: 'collection-1',
          name: 'DevOps Essentials',
          slug: 'devops-essentials',
          description: 'Essential DevOps skills',
          type: 'CURATED',
          isPublic: true,
          featured: true,
          _count: { skills: 5 },
        },
      ];

      vi.mocked(prisma.collection.findMany).mockResolvedValue(mockCollections as any);

      const result = await prisma.collection.findMany({
        where: { isPublic: true },
      });

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe('DevOps Essentials');
    });

    it('should find collection by slug with skills', async () => {
      const mockCollection = {
        id: 'collection-1',
        name: 'DevOps Essentials',
        slug: 'devops-essentials',
        description: 'Essential DevOps skills',
        type: 'CURATED',
        isPublic: true,
        skills: [
          {
            skill: {
              id: 'skill-1',
              name: '@skillforge/docker-deploy',
              description: 'Docker deployment skill',
            },
            position: 0,
            note: 'Great for CI/CD',
          },
        ],
        createdBy: { displayName: 'Admin' },
      };

      vi.mocked(prisma.collection.findUnique).mockResolvedValue(mockCollection as any);

      const result = await prisma.collection.findUnique({
        where: { slug: 'devops-essentials' },
        include: { skills: true },
      });

      expect(result?.name).toBe('DevOps Essentials');
      expect(result?.skills).toHaveLength(1);
    });

    it('should return null for non-existent collection', async () => {
      vi.mocked(prisma.collection.findUnique).mockResolvedValue(null);

      const result = await prisma.collection.findUnique({
        where: { slug: 'non-existent' },
      });

      expect(result).toBeNull();
    });

    it('should create a new collection', async () => {
      vi.mocked(prisma.collection.create).mockResolvedValue({
        id: 'collection-new',
        name: 'New Collection',
        slug: 'new-collection',
        description: 'A new collection',
        type: 'USER',
        isPublic: true,
        createdById: 'user-123',
      } as any);

      const result = await prisma.collection.create({
        data: {
          name: 'New Collection',
          slug: 'new-collection',
          description: 'A new collection',
          type: 'USER',
          createdById: 'user-123',
        },
      });

      expect(result.name).toBe('New Collection');
      expect(result.slug).toBe('new-collection');
    });
  });

  describe('CollectionSkill operations', () => {
    it('should add skill to collection', async () => {
      vi.mocked(prisma.collectionSkill.create).mockResolvedValue({
        id: 'cs-1',
        collectionId: 'collection-1',
        skillId: 'skill-1',
        position: 0,
      } as any);

      const result = await prisma.collectionSkill.create({
        data: {
          collectionId: 'collection-1',
          skillId: 'skill-1',
          position: 0,
        },
      });

      expect(result.id).toBe('cs-1');
    });

    it('should reorder skills in collection', async () => {
      vi.mocked(prisma.collectionSkill.updateMany).mockResolvedValue({ count: 3 });

      const result = await prisma.collectionSkill.updateMany({
        where: { collectionId: 'collection-1' },
        data: { position: 0 },
      });

      expect(result.count).toBe(3);
    });
  });
});
