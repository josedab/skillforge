import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma, Prisma } from '@skillforge/database';
import { authenticate, optionalAuth } from '../middleware/auth';

// Validation schemas
const createCollectionSchema = z.object({
  name: z.string().min(1).max(100),
  slug: z.string().min(1).max(100).regex(/^[a-z0-9-]+$/),
  description: z.string().min(1).max(1000),
  coverImage: z.string().url().optional(),
  type: z.enum(['CURATED', 'FEATURED', 'TRENDING', 'CATEGORY', 'USER']).default('USER'),
  isPublic: z.boolean().default(true),
});

const updateCollectionSchema = createCollectionSchema.partial().extend({
  featured: z.boolean().optional(),
});

const addSkillSchema = z.object({
  skillId: z.string(),
  note: z.string().max(500).optional(),
  position: z.number().int().min(0).optional(),
});

const collectionRoutes: FastifyPluginAsync = async (fastify) => {
  // List public collections
  fastify.get<{
    Querystring: {
      type?: string;
      featured?: string;
      limit?: string;
      cursor?: string;
    };
  }>('/collections', {
    preHandler: optionalAuth,
  }, async (request, reply) => {
    const { type, featured, limit = '20', cursor } = request.query;
    const take = Math.min(parseInt(limit), 50);

    const where: Prisma.CollectionWhereInput = {
      isPublic: true,
    };

    if (type) {
      where.type = type as 'CURATED' | 'FEATURED' | 'TRENDING' | 'CATEGORY' | 'USER';
    }

    if (featured === 'true') {
      where.featured = true;
    }

    const collections = await prisma.collection.findMany({
      where,
      include: {
        createdBy: {
          select: { id: true, displayName: true, avatarUrl: true },
        },
        _count: {
          select: { skills: true },
        },
      },
      orderBy: [
        { featured: 'desc' },
        { createdAt: 'desc' },
      ],
      take: take + 1,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });

    const hasMore = collections.length > take;
    const results = hasMore ? collections.slice(0, -1) : collections;
    const nextCursor = hasMore ? results[results.length - 1]?.id : undefined;

    return reply.send({
      collections: results.map(c => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        coverImage: c.coverImage,
        type: c.type,
        featured: c.featured,
        skillCount: c._count.skills,
        createdBy: c.createdBy,
        createdAt: c.createdAt,
      })),
      pagination: { hasMore, nextCursor },
    });
  });

  // Get collection by slug with skills
  fastify.get<{
    Params: { slug: string };
  }>('/collections/:slug', {
    preHandler: optionalAuth,
  }, async (request, reply) => {
    const { slug } = request.params;

    const collection = await prisma.collection.findUnique({
      where: { slug },
      include: {
        createdBy: {
          select: { id: true, displayName: true, avatarUrl: true },
        },
        skills: {
          include: {
            skill: {
              select: {
                id: true,
                name: true,
                description: true,
                category: true,
                downloadCount: true,
                avgRating: true,
                reviewCount: true,
                pricingType: true,
                price: true,
                verified: true,
                author: {
                  select: { id: true, displayName: true, avatarUrl: true },
                },
              },
            },
          },
          orderBy: { position: 'asc' },
        },
      },
    });

    if (!collection) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Collection not found',
      });
    }

    if (!collection.isPublic && collection.createdById !== request.user?.id) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'This collection is private',
      });
    }

    return reply.send({
      collection: {
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        description: collection.description,
        coverImage: collection.coverImage,
        type: collection.type,
        featured: collection.featured,
        isPublic: collection.isPublic,
        createdBy: collection.createdBy,
        createdAt: collection.createdAt,
        skills: collection.skills.map(cs => ({
          ...cs.skill,
          note: cs.note,
          position: cs.position,
          addedAt: cs.addedAt,
        })),
      },
    });
  });

  // Create a collection
  fastify.post<{
    Body: z.infer<typeof createCollectionSchema>;
  }>('/collections', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const body = createCollectionSchema.parse(request.body);
    const userId = request.user!.id;

    // Check if slug is available
    const existing = await prisma.collection.findUnique({
      where: { slug: body.slug },
    });

    if (existing) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'A collection with this slug already exists',
      });
    }

    // Only admins can create FEATURED/CURATED/TRENDING collections
    if (['FEATURED', 'CURATED', 'TRENDING'].includes(body.type)) {
      // In production, would check admin role
      // For now, downgrade to USER type
      body.type = 'USER';
    }

    const collection = await prisma.collection.create({
      data: {
        name: body.name,
        slug: body.slug,
        description: body.description,
        coverImage: body.coverImage,
        type: body.type,
        isPublic: body.isPublic,
        createdById: userId,
      },
    });

    return reply.status(201).send({
      collection: {
        id: collection.id,
        name: collection.name,
        slug: collection.slug,
        type: collection.type,
      },
    });
  });

  // Update a collection
  fastify.patch<{
    Params: { id: string };
    Body: z.infer<typeof updateCollectionSchema>;
  }>('/collections/:id', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    const body = updateCollectionSchema.parse(request.body);
    const userId = request.user!.id;

    const collection = await prisma.collection.findUnique({
      where: { id },
    });

    if (!collection) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Collection not found',
      });
    }

    if (collection.createdById !== userId) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'You can only edit your own collections',
      });
    }

    // Check slug uniqueness if changing
    if (body.slug && body.slug !== collection.slug) {
      const existing = await prisma.collection.findUnique({
        where: { slug: body.slug },
      });
      if (existing) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'A collection with this slug already exists',
        });
      }
    }

    const updated = await prisma.collection.update({
      where: { id },
      data: {
        ...(body.name && { name: body.name }),
        ...(body.slug && { slug: body.slug }),
        ...(body.description && { description: body.description }),
        ...(body.coverImage !== undefined && { coverImage: body.coverImage }),
        ...(body.isPublic !== undefined && { isPublic: body.isPublic }),
      },
    });

    return reply.send({
      collection: {
        id: updated.id,
        name: updated.name,
        slug: updated.slug,
      },
    });
  });

  // Delete a collection
  fastify.delete<{
    Params: { id: string };
  }>('/collections/:id', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    const userId = request.user!.id;

    const collection = await prisma.collection.findUnique({
      where: { id },
    });

    if (!collection) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Collection not found',
      });
    }

    if (collection.createdById !== userId) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'You can only delete your own collections',
      });
    }

    await prisma.collection.delete({
      where: { id },
    });

    return reply.send({ message: 'Collection deleted' });
  });

  // Add skill to collection
  fastify.post<{
    Params: { id: string };
    Body: z.infer<typeof addSkillSchema>;
  }>('/collections/:id/skills', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    const body = addSkillSchema.parse(request.body);
    const userId = request.user!.id;

    const collection = await prisma.collection.findUnique({
      where: { id },
    });

    if (!collection) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Collection not found',
      });
    }

    if (collection.createdById !== userId) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'You can only add skills to your own collections',
      });
    }

    // Verify skill exists
    const skill = await prisma.skill.findUnique({
      where: { id: body.skillId },
    });

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    // Check if already in collection
    const existing = await prisma.collectionSkill.findUnique({
      where: {
        collectionId_skillId: {
          collectionId: id,
          skillId: body.skillId,
        },
      },
    });

    if (existing) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'Skill is already in this collection',
      });
    }

    // Get max position if not specified
    let position = body.position;
    if (position === undefined) {
      const maxPosition = await prisma.collectionSkill.aggregate({
        where: { collectionId: id },
        _max: { position: true },
      });
      position = (maxPosition._max.position ?? -1) + 1;
    }

    const collectionSkill = await prisma.collectionSkill.create({
      data: {
        collectionId: id,
        skillId: body.skillId,
        note: body.note,
        position,
      },
      include: {
        skill: {
          select: {
            id: true,
            name: true,
            description: true,
          },
        },
      },
    });

    return reply.status(201).send({
      skill: {
        id: collectionSkill.skill.id,
        name: collectionSkill.skill.name,
        note: collectionSkill.note,
        position: collectionSkill.position,
      },
    });
  });

  // Remove skill from collection
  fastify.delete<{
    Params: { id: string; skillId: string };
  }>('/collections/:id/skills/:skillId', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id, skillId } = request.params;
    const userId = request.user!.id;

    const collection = await prisma.collection.findUnique({
      where: { id },
    });

    if (!collection) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Collection not found',
      });
    }

    if (collection.createdById !== userId) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'You can only remove skills from your own collections',
      });
    }

    const collectionSkill = await prisma.collectionSkill.findUnique({
      where: {
        collectionId_skillId: {
          collectionId: id,
          skillId,
        },
      },
    });

    if (!collectionSkill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found in collection',
      });
    }

    await prisma.collectionSkill.delete({
      where: { id: collectionSkill.id },
    });

    return reply.send({ message: 'Skill removed from collection' });
  });

  // Reorder skills in collection
  fastify.put<{
    Params: { id: string };
    Body: { skillIds: string[] };
  }>('/collections/:id/skills/reorder', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { id } = request.params;
    const { skillIds } = request.body;
    const userId = request.user!.id;

    const collection = await prisma.collection.findUnique({
      where: { id },
    });

    if (!collection) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Collection not found',
      });
    }

    if (collection.createdById !== userId) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'You can only reorder skills in your own collections',
      });
    }

    // Update positions
    await prisma.$transaction(
      skillIds.map((skillId, index) =>
        prisma.collectionSkill.updateMany({
          where: {
            collectionId: id,
            skillId,
          },
          data: { position: index },
        })
      )
    );

    return reply.send({ message: 'Skills reordered' });
  });

  // Get my collections
  fastify.get('/me/collections', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const userId = request.user!.id;

    const collections = await prisma.collection.findMany({
      where: { createdById: userId },
      include: {
        _count: { select: { skills: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    return reply.send({
      collections: collections.map(c => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        type: c.type,
        isPublic: c.isPublic,
        skillCount: c._count.skills,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt,
      })),
    });
  });

  // Get featured collections for homepage
  fastify.get('/collections/featured', async (_request, reply) => {
    const featured = await prisma.collection.findMany({
      where: {
        isPublic: true,
        featured: true,
      },
      include: {
        skills: {
          include: {
            skill: {
              select: {
                id: true,
                name: true,
                description: true,
                avgRating: true,
              },
            },
          },
          take: 4,
          orderBy: { position: 'asc' },
        },
        _count: { select: { skills: true } },
      },
      take: 6,
      orderBy: { updatedAt: 'desc' },
    });

    return reply.send({
      collections: featured.map(c => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        coverImage: c.coverImage,
        skillCount: c._count.skills,
        previewSkills: c.skills.map(cs => cs.skill),
      })),
    });
  });
};

export default collectionRoutes;
