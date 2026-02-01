import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { trustScoreService, CertificationLevelSchema } from '@skillforge/trust-score-service';
import { authenticate, optionalAuth } from '../middleware/auth';

const certifySkillSchema = z.object({
  level: CertificationLevelSchema,
  notes: z.string().max(1000).optional(),
});

export async function trustScoreRoutes(app: FastifyInstance): Promise<void> {
  // Get skill trust score
  app.get('/skills/:skillId', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get trust score for a skill',
      tags: ['Trust Score'],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
        },
        required: ['skillId'],
      },
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    const score = await trustScoreService.getSkillTrustScore(skillId);
    
    if (!score) {
      // Calculate if not exists
      return trustScoreService.calculateSkillTrustScore(skillId);
    }

    return score;
  });

  // Recalculate skill trust score
  app.post('/skills/:skillId/recalculate', {
    preHandler: authenticate,
    schema: {
      description: 'Recalculate trust score for a skill',
      tags: ['Trust Score'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
        },
        required: ['skillId'],
      },
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    return trustScoreService.calculateSkillTrustScore(skillId);
  });

  // Certify a skill (admin only)
  app.post('/skills/:skillId/certify', {
    preHandler: authenticate,
    schema: {
      description: 'Certify a skill (admin only)',
      tags: ['Trust Score'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
        },
        required: ['skillId'],
      },
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const body = certifySkillSchema.parse(request.body);
    const userId = request.user!.id;

    // TODO: Check admin permissions

    await trustScoreService.certifySkill(skillId, body.level, userId, body.notes);

    return { message: 'Skill certified successfully', level: body.level };
  });

  // Get author trust score
  app.get('/authors/:userId', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get trust score for an author',
      tags: ['Trust Score'],
      params: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
        },
        required: ['userId'],
      },
    },
  }, async (request) => {
    const { userId } = request.params as { userId: string };

    return trustScoreService.calculateAuthorTrustScore(userId);
  });

  // Verify publisher (admin only)
  app.post('/authors/:userId/verify', {
    preHandler: authenticate,
    schema: {
      description: 'Verify a publisher (admin only)',
      tags: ['Trust Score'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          userId: { type: 'string' },
        },
        required: ['userId'],
      },
    },
  }, async (request) => {
    const { userId } = request.params as { userId: string };
    const adminId = request.user!.id;

    // TODO: Check admin permissions

    await trustScoreService.verifyPublisher(userId, adminId);

    return { message: 'Publisher verified successfully' };
  });

  // Recalculate all scores (admin only, background job)
  app.post('/recalculate-all', {
    preHandler: authenticate,
    schema: {
      description: 'Recalculate all trust scores (admin only)',
      tags: ['Trust Score'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (_request) => {
    // TODO: Check admin permissions
    // TODO: Run as background job

    const result = await trustScoreService.recalculateAllScores();

    return {
      message: 'Trust scores recalculated',
      ...result,
    };
  });
}
