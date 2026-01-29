import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { Errors } from '@skillforge/shared/errors';
import { authenticate } from '../middleware/auth';

const updateProfileSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  bio: z.string().max(500).optional(),
  website: z.string().url().optional().or(z.literal('')),
  avatarUrl: z.string().url().optional().or(z.literal('')),
});

export async function userRoutes(app: FastifyInstance): Promise<void> {
  // Get user by username
  app.get('/:username', {
    schema: {
      description: 'Get user profile by username',
      tags: ['Users'],
      params: {
        type: 'object',
        properties: {
          username: { type: 'string' },
        },
        required: ['username'],
      },
    },
  }, async (request) => {
    const { username } = request.params as { username: string };

    const user = await prisma.user.findUnique({
      where: { username },
      select: {
        id: true,
        username: true,
        displayName: true,
        bio: true,
        website: true,
        avatarUrl: true,
        githubUsername: true,
        createdAt: true,
        _count: {
          select: { skills: true },
        },
      },
    });

    if (!user) {
      throw Errors.userNotFound(username);
    }

    return {
      id: user.id,
      username: user.username,
      displayName: user.displayName,
      bio: user.bio,
      website: user.website,
      avatarUrl: user.avatarUrl,
      githubUsername: user.githubUsername,
      createdAt: user.createdAt.toISOString(),
      skillCount: user._count.skills,
    };
  });

  // Get user's published skills
  app.get('/:username/skills', {
    schema: {
      description: 'Get skills published by a user',
      tags: ['Users'],
      params: {
        type: 'object',
        properties: {
          username: { type: 'string' },
        },
        required: ['username'],
      },
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
        },
      },
    },
  }, async (request) => {
    const { username } = request.params as { username: string };
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };

    const user = await prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });

    if (!user) {
      throw Errors.userNotFound(username);
    }

    const [skills, total] = await Promise.all([
      prisma.skill.findMany({
        where: { authorId: user.id },
        select: {
          id: true,
          name: true,
          description: true,
          downloadCount: true,
          avgRating: true,
          category: true,
          createdAt: true,
          updatedAt: true,
          versions: {
            orderBy: { publishedAt: 'desc' },
            take: 1,
            select: { version: true },
          },
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { downloadCount: 'desc' },
      }),
      prisma.skill.count({ where: { authorId: user.id } }),
    ]);

    return {
      username,
      skills: skills.map(s => ({
        id: s.id,
        name: s.name,
        description: s.description,
        latestVersion: s.versions[0]?.version || '0.0.0',
        downloads: s.downloadCount,
        rating: s.avgRating ? Number(s.avgRating) : null,
        category: s.category,
        createdAt: s.createdAt.toISOString(),
        updatedAt: s.updatedAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // Update current user's profile
  app.patch('/me', {
    preHandler: authenticate,
    schema: {
      description: 'Update current user profile',
      tags: ['Users'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        properties: {
          displayName: { type: 'string' },
          bio: { type: 'string' },
          website: { type: 'string' },
          avatarUrl: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const body = updateProfileSchema.parse(request.body);
    const currentUser = request.user!;

    const user = await prisma.user.update({
      where: { id: currentUser.id },
      data: {
        displayName: body.displayName,
        bio: body.bio,
        website: body.website || null,
        avatarUrl: body.avatarUrl || null,
      },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        bio: true,
        website: true,
        avatarUrl: true,
      },
    });

    return {
      message: 'Profile updated',
      user,
    };
  });
}
