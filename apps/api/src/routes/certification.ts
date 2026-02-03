import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { certificationService } from '@skillforge/certification';
import { authenticate, optionalAuth, requireAdmin } from '../middleware/auth';

// Validation schemas
const createTrackSchema = z.object({
  name: z.string().min(3).max(200),
  slug: z.string().min(3).max(100).regex(/^[a-z0-9-]+$/),
  description: z.string().max(2000),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT']),
  category: z.string(),
  prerequisites: z.array(z.string()).optional(),
  skills: z.array(z.string()).optional(),
  modules: z.array(z.object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    order: z.number().int().min(0),
    content: z.record(z.unknown()),
    duration: z.number().int().min(1),
  })),
  passingScore: z.number().int().min(0).max(100).default(70),
  certificateTemplate: z.string().optional(),
  badgeTemplate: z.string().optional(),
  price: z.number().min(0).optional(),
  active: z.boolean().default(true),
});

const updateTrackSchema = createTrackSchema.partial();

const enrollSchema = z.object({
  trackId: z.string(),
});

const submitAnswerSchema = z.object({
  questionId: z.string(),
  answer: z.union([z.string(), z.array(z.string()), z.number()]),
});

const completeModuleSchema = z.object({
  moduleId: z.string(),
});

export async function certificationRoutes(app: FastifyInstance): Promise<void> {
  // List certification tracks
  app.get('/tracks', {
    preHandler: optionalAuth,
    schema: {
      description: 'List available certification tracks',
      tags: ['Certification'],
    },
  }, async (request) => {
    const query = z.object({
      category: z.string().optional(),
      level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT']).optional(),
      active: z.coerce.boolean().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      offset: z.coerce.number().int().min(0).default(0),
    }).parse(request.query);

    return certificationService.listTracks(query);
  });

  // Get track details
  app.get('/tracks/:trackId', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get certification track details',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { trackId } = request.params as { trackId: string };

    return certificationService.getTrack(trackId);
  });

  // Create track (admin only)
  app.post('/tracks', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Create a new certification track',
      tags: ['Certification'],
    },
  }, async (request, reply) => {
    const body = createTrackSchema.parse(request.body);

    const track = await certificationService.createTrack({
      ...body,
      createdBy: request.user!.id,
    });

    reply.code(201);
    return track;
  });

  // Update track (admin only)
  app.patch('/tracks/:trackId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Update a certification track',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { trackId } = request.params as { trackId: string };
    const body = updateTrackSchema.parse(request.body);

    return certificationService.updateTrack(trackId, body);
  });

  // Delete track (admin only)
  app.delete('/tracks/:trackId', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Delete a certification track',
      tags: ['Certification'],
    },
  }, async (request, reply) => {
    const { trackId } = request.params as { trackId: string };

    await certificationService.deleteTrack(trackId);
    reply.code(204);
  });

  // Enroll in track
  app.post('/enrollments', {
    preHandler: authenticate,
    schema: {
      description: 'Enroll in a certification track',
      tags: ['Certification'],
    },
  }, async (request, reply) => {
    const body = enrollSchema.parse(request.body);

    const enrollment = await certificationService.enroll({
      userId: request.user!.id,
      trackId: body.trackId,
    });

    reply.code(201);
    return enrollment;
  });

  // Get enrollment
  app.get('/enrollments/:enrollmentId', {
    preHandler: authenticate,
    schema: {
      description: 'Get enrollment details',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { enrollmentId } = request.params as { enrollmentId: string };

    return certificationService.getEnrollment(enrollmentId, request.user!.id);
  });

  // List user enrollments
  app.get('/users/:userId/enrollments', {
    preHandler: authenticate,
    schema: {
      description: 'List user enrollments',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { userId } = request.params as { userId: string };

    // Users can only see their own enrollments unless admin
    if (userId !== request.user!.id && !request.user!.isAdmin) {
      throw new Error('Unauthorized');
    }

    return certificationService.listEnrollments(userId);
  });

  // Complete module
  app.post('/enrollments/:enrollmentId/modules', {
    preHandler: authenticate,
    schema: {
      description: 'Mark a module as completed',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { enrollmentId } = request.params as { enrollmentId: string };
    const body = completeModuleSchema.parse(request.body);

    return certificationService.completeModule(enrollmentId, request.user!.id, body.moduleId);
  });

  // Start exam
  app.post('/enrollments/:enrollmentId/exam', {
    preHandler: authenticate,
    schema: {
      description: 'Start the certification exam',
      tags: ['Certification'],
    },
  }, async (request, reply) => {
    const { enrollmentId } = request.params as { enrollmentId: string };

    const exam = await certificationService.startExam(enrollmentId, request.user!.id);

    reply.code(201);
    return exam;
  });

  // Get exam
  app.get('/exams/:examId', {
    preHandler: authenticate,
    schema: {
      description: 'Get exam details and questions',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { examId } = request.params as { examId: string };

    return certificationService.getExam(examId, request.user!.id);
  });

  // Submit answer
  app.post('/exams/:examId/answers', {
    preHandler: authenticate,
    schema: {
      description: 'Submit an answer to an exam question',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { examId } = request.params as { examId: string };
    const body = submitAnswerSchema.parse(request.body);

    return certificationService.submitAnswer(examId, request.user!.id, body);
  });

  // Submit exam
  app.post('/exams/:examId/submit', {
    preHandler: authenticate,
    schema: {
      description: 'Submit the completed exam for grading',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { examId } = request.params as { examId: string };

    return certificationService.submitExam(examId, request.user!.id);
  });

  // Get exam results
  app.get('/exams/:examId/results', {
    preHandler: authenticate,
    schema: {
      description: 'Get exam results',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { examId } = request.params as { examId: string };

    return certificationService.getExamResults(examId, request.user!.id);
  });

  // List user badges
  app.get('/users/:userId/badges', {
    preHandler: optionalAuth,
    schema: {
      description: 'List badges earned by a user',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { userId } = request.params as { userId: string };

    return certificationService.listBadges(userId);
  });

  // Get badge details
  app.get('/badges/:badgeId', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get badge details',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { badgeId } = request.params as { badgeId: string };

    return certificationService.getBadge(badgeId);
  });

  // Verify certificate
  app.get('/verify/:certificateId', {
    schema: {
      description: 'Verify a certificate authenticity',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { certificateId } = request.params as { certificateId: string };

    return certificationService.verifyCertificate(certificateId);
  });

  // Get certificate
  app.get('/certificates/:certificateId', {
    preHandler: authenticate,
    schema: {
      description: 'Get certificate details',
      tags: ['Certification'],
    },
  }, async (request) => {
    const { certificateId } = request.params as { certificateId: string };

    return certificationService.getCertificate(certificateId, request.user!.id);
  });

  // Download certificate PDF
  app.get('/certificates/:certificateId/pdf', {
    preHandler: authenticate,
    schema: {
      description: 'Download certificate as PDF',
      tags: ['Certification'],
    },
  }, async (request, reply) => {
    const { certificateId } = request.params as { certificateId: string };

    const pdf = await certificationService.generateCertificatePdf(certificateId, request.user!.id);

    reply.header('Content-Type', 'application/pdf');
    reply.header('Content-Disposition', `attachment; filename="certificate-${certificateId}.pdf"`);
    return pdf;
  });

  // Get leaderboard
  app.get('/leaderboard', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get certification leaderboard',
      tags: ['Certification'],
    },
  }, async (request) => {
    const query = z.object({
      trackId: z.string().optional(),
      period: z.enum(['ALL_TIME', 'MONTHLY', 'WEEKLY']).default('ALL_TIME'),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }).parse(request.query);

    return certificationService.getLeaderboard(query);
  });
}
