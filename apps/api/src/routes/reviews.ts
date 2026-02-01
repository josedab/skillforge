import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { Errors } from '@skillforge/shared/errors';
import { authenticate, optionalAuth } from '../middleware/auth';

// Validation schemas
const createReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().max(100).optional(),
  content: z.string().min(10).max(5000),
});

const updateReviewSchema = z.object({
  rating: z.number().int().min(1).max(5).optional(),
  title: z.string().max(100).optional(),
  content: z.string().min(10).max(5000).optional(),
});

const creatorResponseSchema = z.object({
  response: z.string().min(1).max(2000),
});

const listReviewsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  sort: z.enum(['newest', 'oldest', 'highest', 'lowest', 'helpful']).default('newest'),
});

export async function reviewRoutes(app: FastifyInstance): Promise<void> {
  // Get reviews for a skill
  app.get('/:skillName/reviews', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get reviews for a skill',
      tags: ['Reviews'],
      params: {
        type: 'object',
        properties: {
          skillName: { type: 'string' },
        },
        required: ['skillName'],
      },
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 10 },
          sort: { type: 'string', enum: ['newest', 'oldest', 'highest', 'lowest', 'helpful'] },
        },
      },
    },
  }, async (request) => {
    const { skillName } = request.params as { skillName: string };
    const query = listReviewsQuerySchema.parse(request.query);
    const decodedName = decodeURIComponent(skillName);

    // Get skill
    const skill = await prisma.skill.findUnique({
      where: { name: decodedName },
      select: { id: true },
    });

    if (!skill) {
      throw Errors.skillNotFound(decodedName);
    }

    // Build sort order
    const orderBy = (() => {
      switch (query.sort) {
        case 'oldest': return { createdAt: 'asc' as const };
        case 'highest': return { rating: 'desc' as const };
        case 'lowest': return { rating: 'asc' as const };
        case 'helpful': return { helpfulCount: 'desc' as const };
        case 'newest':
        default: return { createdAt: 'desc' as const };
      }
    })();

    // Get reviews with pagination
    const [reviews, total] = await Promise.all([
      prisma.review.findMany({
        where: {
          skillId: skill.id,
          isHidden: false,
        },
        include: {
          user: {
            select: {
              id: true,
              username: true,
              displayName: true,
              avatarUrl: true,
            },
          },
        },
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.review.count({
        where: {
          skillId: skill.id,
          isHidden: false,
        },
      }),
    ]);

    // Get rating distribution
    const distribution = await prisma.review.groupBy({
      by: ['rating'],
      where: {
        skillId: skill.id,
        isHidden: false,
      },
      _count: true,
    });

    const ratingDistribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    distribution.forEach(d => {
      ratingDistribution[d.rating] = d._count;
    });

    // Calculate average
    const avgResult = await prisma.review.aggregate({
      where: {
        skillId: skill.id,
        isHidden: false,
      },
      _avg: { rating: true },
    });

    return {
      reviews: reviews.map(r => ({
        id: r.id,
        userId: r.user.id,
        userName: r.user.displayName,
        userUsername: r.user.username,
        userAvatar: r.user.avatarUrl,
        rating: r.rating,
        title: r.title,
        content: r.content,
        isVerifiedPurchase: r.isVerifiedPurchase,
        helpfulCount: r.helpfulCount,
        creatorResponse: r.creatorResponse,
        creatorRespondedAt: r.creatorRespondedAt,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
      summary: {
        avgRating: avgResult._avg.rating || 0,
        totalReviews: total,
        distribution: ratingDistribution,
      },
    };
  });

  // Create a review
  app.post('/:skillName/reviews', {
    preHandler: authenticate,
    schema: {
      description: 'Create a review for a skill',
      tags: ['Reviews'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillName: { type: 'string' },
        },
        required: ['skillName'],
      },
      body: {
        type: 'object',
        required: ['rating', 'content'],
        properties: {
          rating: { type: 'integer', minimum: 1, maximum: 5 },
          title: { type: 'string' },
          content: { type: 'string' },
        },
      },
    },
  }, async (request, reply) => {
    const { skillName } = request.params as { skillName: string };
    const body = createReviewSchema.parse(request.body);
    const user = request.user!;
    const decodedName = decodeURIComponent(skillName);

    // Get skill
    const skill = await prisma.skill.findUnique({
      where: { name: decodedName },
      select: { id: true, authorId: true },
    });

    if (!skill) {
      throw Errors.skillNotFound(decodedName);
    }

    // Can't review your own skill
    if (skill.authorId === user.id) {
      throw Errors.validation('You cannot review your own skill');
    }

    // Check for existing review
    const existingReview = await prisma.review.findUnique({
      where: {
        skillId_userId: {
          skillId: skill.id,
          userId: user.id,
        },
      },
    });

    if (existingReview) {
      throw Errors.validation('You have already reviewed this skill');
    }

    // Check if user has purchased/installed the skill
    const purchase = await prisma.purchase.findFirst({
      where: {
        skillId: skill.id,
        userId: user.id,
        status: 'ACTIVE',
      },
    });

    // Create review
    const review = await prisma.review.create({
      data: {
        skillId: skill.id,
        userId: user.id,
        rating: body.rating,
        title: body.title,
        content: body.content,
        isVerifiedPurchase: !!purchase,
      },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
    });

    // Update skill stats
    await updateSkillRatingStats(skill.id);

    return reply.status(201).send({
      message: 'Review created successfully',
      review: {
        id: review.id,
        userId: review.user.id,
        userName: review.user.displayName,
        rating: review.rating,
        title: review.title,
        content: review.content,
        isVerifiedPurchase: review.isVerifiedPurchase,
        createdAt: review.createdAt.toISOString(),
      },
    });
  });

  // Update a review
  app.patch('/:skillName/reviews/:reviewId', {
    preHandler: authenticate,
    schema: {
      description: 'Update your review',
      tags: ['Reviews'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillName: { type: 'string' },
          reviewId: { type: 'string' },
        },
        required: ['skillName', 'reviewId'],
      },
      body: {
        type: 'object',
        properties: {
          rating: { type: 'integer', minimum: 1, maximum: 5 },
          title: { type: 'string' },
          content: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { skillName, reviewId } = request.params as { skillName: string; reviewId: string };
    const body = updateReviewSchema.parse(request.body);
    const user = request.user!;
    const decodedName = decodeURIComponent(skillName);

    // Get skill
    const skill = await prisma.skill.findUnique({
      where: { name: decodedName },
      select: { id: true },
    });

    if (!skill) {
      throw Errors.skillNotFound(decodedName);
    }

    // Get review
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
    });

    if (!review || review.skillId !== skill.id) {
      throw Errors.notFound('Review not found');
    }

    // Must be the review author
    if (review.userId !== user.id) {
      throw Errors.forbidden('You can only edit your own reviews');
    }

    // Update review
    const updated = await prisma.review.update({
      where: { id: reviewId },
      data: {
        ...(body.rating !== undefined && { rating: body.rating }),
        ...(body.title !== undefined && { title: body.title }),
        ...(body.content !== undefined && { content: body.content }),
      },
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
          },
        },
      },
    });

    // Update skill stats if rating changed
    if (body.rating !== undefined) {
      await updateSkillRatingStats(skill.id);
    }

    return {
      message: 'Review updated successfully',
      review: {
        id: updated.id,
        rating: updated.rating,
        title: updated.title,
        content: updated.content,
        updatedAt: updated.updatedAt.toISOString(),
      },
    };
  });

  // Delete a review
  app.delete('/:skillName/reviews/:reviewId', {
    preHandler: authenticate,
    schema: {
      description: 'Delete your review',
      tags: ['Reviews'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillName: { type: 'string' },
          reviewId: { type: 'string' },
        },
        required: ['skillName', 'reviewId'],
      },
    },
  }, async (request, reply) => {
    const { skillName, reviewId } = request.params as { skillName: string; reviewId: string };
    const user = request.user!;
    const decodedName = decodeURIComponent(skillName);

    // Get skill
    const skill = await prisma.skill.findUnique({
      where: { name: decodedName },
      select: { id: true },
    });

    if (!skill) {
      throw Errors.skillNotFound(decodedName);
    }

    // Get review
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
    });

    if (!review || review.skillId !== skill.id) {
      throw Errors.notFound('Review not found');
    }

    // Must be the review author
    if (review.userId !== user.id) {
      throw Errors.forbidden('You can only delete your own reviews');
    }

    await prisma.review.delete({
      where: { id: reviewId },
    });

    // Update skill stats
    await updateSkillRatingStats(skill.id);

    return reply.status(204).send();
  });

  // Mark review as helpful
  app.post('/:skillName/reviews/:reviewId/helpful', {
    preHandler: authenticate,
    schema: {
      description: 'Mark a review as helpful',
      tags: ['Reviews'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillName: { type: 'string' },
          reviewId: { type: 'string' },
        },
        required: ['skillName', 'reviewId'],
      },
    },
  }, async (request) => {
    const { reviewId } = request.params as { reviewId: string };

    const review = await prisma.review.findUnique({
      where: { id: reviewId },
    });

    if (!review) {
      throw Errors.notFound('Review not found');
    }

    // Increment helpful count
    await prisma.review.update({
      where: { id: reviewId },
      data: { helpfulCount: { increment: 1 } },
    });

    return { message: 'Marked as helpful' };
  });

  // Creator responds to a review
  app.post('/:skillName/reviews/:reviewId/respond', {
    preHandler: authenticate,
    schema: {
      description: 'Respond to a review (skill creator only)',
      tags: ['Reviews'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillName: { type: 'string' },
          reviewId: { type: 'string' },
        },
        required: ['skillName', 'reviewId'],
      },
      body: {
        type: 'object',
        required: ['response'],
        properties: {
          response: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { skillName, reviewId } = request.params as { skillName: string; reviewId: string };
    const body = creatorResponseSchema.parse(request.body);
    const user = request.user!;
    const decodedName = decodeURIComponent(skillName);

    // Get skill
    const skill = await prisma.skill.findUnique({
      where: { name: decodedName },
      select: { id: true, authorId: true },
    });

    if (!skill) {
      throw Errors.skillNotFound(decodedName);
    }

    // Must be the skill author
    if (skill.authorId !== user.id) {
      throw Errors.forbidden('Only the skill creator can respond to reviews');
    }

    // Get review
    const review = await prisma.review.findUnique({
      where: { id: reviewId },
    });

    if (!review || review.skillId !== skill.id) {
      throw Errors.notFound('Review not found');
    }

    // Update with creator response
    await prisma.review.update({
      where: { id: reviewId },
      data: {
        creatorResponse: body.response,
        creatorRespondedAt: new Date(),
      },
    });

    return { message: 'Response added successfully' };
  });
}

// Helper to update skill rating stats
async function updateSkillRatingStats(skillId: string): Promise<void> {
  const stats = await prisma.review.aggregate({
    where: { skillId, isHidden: false },
    _avg: { rating: true },
    _count: true,
  });

  await prisma.skill.update({
    where: { id: skillId },
    data: {
      avgRating: stats._avg.rating,
      reviewCount: stats._count,
    },
  });
}
