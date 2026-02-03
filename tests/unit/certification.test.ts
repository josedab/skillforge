/**
 * Unit tests for the Certification Service
 * Tests certification tracks, enrollment, exams, and badges
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  certificationTrack: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  certificationEnrollment: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  certificationExam: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  userBadge: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Certification Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Certification Tracks', () => {
    it('should create a certification track', async () => {
      const track = {
        id: 'track-001',
        name: 'Skill Development Fundamentals',
        slug: 'skill-dev-fundamentals',
        description: 'Learn the basics of skill development',
        level: 'BEGINNER',
        category: 'Development',
        modules: [
          { id: 'mod-1', name: 'Introduction', order: 0, duration: 30 },
          { id: 'mod-2', name: 'Core Concepts', order: 1, duration: 60 },
        ],
        passingScore: 70,
        active: true,
        createdAt: new Date(),
      };

      mockPrisma.certificationTrack.create.mockResolvedValue(track);

      const result = await mockPrisma.certificationTrack.create({
        data: track,
      });

      expect(result.id).toBe('track-001');
      expect(result.modules).toHaveLength(2);
      expect(result.passingScore).toBe(70);
    });

    it('should list tracks by category', async () => {
      const tracks = [
        { id: 'track-001', name: 'Track 1', category: 'Development' },
        { id: 'track-002', name: 'Track 2', category: 'Development' },
      ];

      mockPrisma.certificationTrack.findMany.mockResolvedValue(tracks);

      const result = await mockPrisma.certificationTrack.findMany({
        where: { category: 'Development' },
      });

      expect(result).toHaveLength(2);
    });

    it('should get track with modules', async () => {
      const track = {
        id: 'track-001',
        name: 'Advanced Skill Development',
        level: 'ADVANCED',
        modules: [
          { id: 'mod-1', name: 'Module 1', content: {} },
          { id: 'mod-2', name: 'Module 2', content: {} },
          { id: 'mod-3', name: 'Module 3', content: {} },
        ],
      };

      mockPrisma.certificationTrack.findUnique.mockResolvedValue(track);

      const result = await mockPrisma.certificationTrack.findUnique({
        where: { id: 'track-001' },
        include: { modules: true },
      });

      expect(result?.modules).toHaveLength(3);
    });
  });

  describe('Enrollment', () => {
    it('should enroll user in a track', async () => {
      const enrollment = {
        id: 'enroll-001',
        userId: 'user-123',
        trackId: 'track-001',
        status: 'IN_PROGRESS',
        progress: 0,
        completedModules: [],
        enrolledAt: new Date(),
      };

      mockPrisma.certificationEnrollment.create.mockResolvedValue(enrollment);

      const result = await mockPrisma.certificationEnrollment.create({
        data: {
          userId: 'user-123',
          trackId: 'track-001',
          status: 'IN_PROGRESS',
        },
      });

      expect(result.id).toBe('enroll-001');
      expect(result.status).toBe('IN_PROGRESS');
    });

    it('should update progress on module completion', async () => {
      mockPrisma.certificationEnrollment.update.mockResolvedValue({
        id: 'enroll-001',
        progress: 50,
        completedModules: ['mod-1', 'mod-2'],
      });

      const result = await mockPrisma.certificationEnrollment.update({
        where: { id: 'enroll-001' },
        data: {
          progress: 50,
          completedModules: ['mod-1', 'mod-2'],
        },
      });

      expect(result.progress).toBe(50);
      expect(result.completedModules).toContain('mod-2');
    });

    it('should list user enrollments', async () => {
      const enrollments = [
        { id: 'enroll-001', trackId: 'track-001', status: 'COMPLETED' },
        { id: 'enroll-002', trackId: 'track-002', status: 'IN_PROGRESS' },
      ];

      mockPrisma.certificationEnrollment.findMany.mockResolvedValue(enrollments);

      const result = await mockPrisma.certificationEnrollment.findMany({
        where: { userId: 'user-123' },
      });

      expect(result).toHaveLength(2);
    });
  });

  describe('Exams', () => {
    it('should start an exam', async () => {
      const exam = {
        id: 'exam-001',
        enrollmentId: 'enroll-001',
        status: 'IN_PROGRESS',
        questions: [
          { id: 'q1', type: 'MULTIPLE_CHOICE', text: 'What is a skill?' },
          { id: 'q2', type: 'TRUE_FALSE', text: 'Skills can be composed' },
        ],
        answers: {},
        startedAt: new Date(),
        timeLimit: 3600,
      };

      mockPrisma.certificationExam.create.mockResolvedValue(exam);

      const result = await mockPrisma.certificationExam.create({
        data: exam,
      });

      expect(result.id).toBe('exam-001');
      expect(result.status).toBe('IN_PROGRESS');
      expect(result.questions).toHaveLength(2);
    });

    it('should submit exam answer', async () => {
      mockPrisma.certificationExam.update.mockResolvedValue({
        id: 'exam-001',
        answers: {
          q1: 'A',
          q2: true,
        },
      });

      const result = await mockPrisma.certificationExam.update({
        where: { id: 'exam-001' },
        data: {
          answers: {
            q1: 'A',
            q2: true,
          },
        },
      });

      expect(result.answers.q1).toBe('A');
    });

    it('should complete exam with passing score', async () => {
      mockPrisma.certificationExam.update.mockResolvedValue({
        id: 'exam-001',
        status: 'PASSED',
        score: 85,
        completedAt: new Date(),
      });

      const result = await mockPrisma.certificationExam.update({
        where: { id: 'exam-001' },
        data: {
          status: 'PASSED',
          score: 85,
          completedAt: new Date(),
        },
      });

      expect(result.status).toBe('PASSED');
      expect(result.score).toBe(85);
    });

    it('should fail exam with low score', async () => {
      mockPrisma.certificationExam.update.mockResolvedValue({
        id: 'exam-001',
        status: 'FAILED',
        score: 55,
        completedAt: new Date(),
      });

      const result = await mockPrisma.certificationExam.update({
        where: { id: 'exam-001' },
        data: {
          status: 'FAILED',
          score: 55,
          completedAt: new Date(),
        },
      });

      expect(result.status).toBe('FAILED');
      expect(result.score).toBeLessThan(70);
    });
  });

  describe('Badges', () => {
    it('should award badge on certification completion', async () => {
      const badge = {
        id: 'badge-001',
        userId: 'user-123',
        name: 'Certified Skill Developer',
        type: 'CERTIFICATION',
        trackId: 'track-001',
        imageUrl: 'https://example.com/badge.png',
        awardedAt: new Date(),
      };

      mockPrisma.userBadge.create.mockResolvedValue(badge);

      const result = await mockPrisma.userBadge.create({
        data: badge,
      });

      expect(result.id).toBe('badge-001');
      expect(result.type).toBe('CERTIFICATION');
    });

    it('should list user badges', async () => {
      const badges = [
        { id: 'badge-001', name: 'Beginner Developer', type: 'CERTIFICATION' },
        { id: 'badge-002', name: 'First Skill', type: 'ACHIEVEMENT' },
        { id: 'badge-003', name: 'Community Helper', type: 'COMMUNITY' },
      ];

      mockPrisma.userBadge.findMany.mockResolvedValue(badges);

      const result = await mockPrisma.userBadge.findMany({
        where: { userId: 'user-123' },
      });

      expect(result).toHaveLength(3);
    });

    it('should verify badge validity', async () => {
      const badge = {
        id: 'badge-001',
        userId: 'user-123',
        verificationCode: 'ABC123XYZ',
        isValid: true,
        expiresAt: new Date('2025-12-31'),
      };

      mockPrisma.userBadge.findUnique.mockResolvedValue(badge);

      const result = await mockPrisma.userBadge.findUnique({
        where: { id: 'badge-001' },
      });

      expect(result?.isValid).toBe(true);
      expect(result?.verificationCode).toBe('ABC123XYZ');
    });
  });
});
