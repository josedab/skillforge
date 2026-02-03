import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';

import {
  CertificationLevel,
  TrackStatus,
  EnrollmentStatus,
  ExamStatus,
  ExamResult,
  BadgeRarity,
  CertificationTrack,
  CertificationModule,
  ExamConfig,
  BadgeConfig,
  Enrollment,
  EnrollmentProgress,
  ExamAttempt,
  ExamAnswer,
  ExamFeedback,
  Certificate,
  Badge,
  LeaderboardEntry,
  UserStats,
  CreateTrackInput,
  EnrollInput,
  SubmitModuleQuizInput,
  StartExamInput,
  SubmitExamInput,
  calculateLevel,
  LEVEL_THRESHOLDS,
} from './types';

const logger = createChildLogger('certification-service');

export class CertificationService {
  // ============================================================================
  // Track Management
  // ============================================================================

  async createTrack(input: CreateTrackInput): Promise<CertificationTrack> {
    // Check for slug uniqueness
    const existing = await prisma.certificationTrack.findUnique({
      where: { slug: input.slug },
    });

    if (existing) {
      throw Errors.conflict('Track with this slug already exists');
    }

    const track = await prisma.certificationTrack.create({
      data: {
        name: input.name,
        slug: input.slug,
        description: input.description,
        level: input.level,
        category: input.category,
        skills: input.skills,
        prerequisites: input.prerequisites || [],
        status: 'DRAFT',
        estimatedHours: input.estimatedHours,
        passingScore: input.passingScore,
        validityMonths: input.validityMonths,
        modules: [],
        examConfig: {} as Prisma.JsonObject,
        badgeConfig: {} as Prisma.JsonObject,
      },
    });

    logger.info({ trackId: track.id, slug: input.slug }, 'Certification track created');

    return this.mapTrack(track);
  }

  async getTrack(trackId: string): Promise<CertificationTrack> {
    const track = await prisma.certificationTrack.findUnique({
      where: { id: trackId },
    });

    if (!track) {
      throw Errors.notFound('Certification track not found');
    }

    return this.mapTrack(track);
  }

  async getTrackBySlug(slug: string): Promise<CertificationTrack> {
    const track = await prisma.certificationTrack.findUnique({
      where: { slug },
    });

    if (!track) {
      throw Errors.notFound('Certification track not found');
    }

    return this.mapTrack(track);
  }

  async listTracks(options: {
    level?: CertificationLevel;
    category?: string;
    status?: TrackStatus;
    page?: number;
    limit?: number;
  } = {}): Promise<{ tracks: CertificationTrack[]; total: number }> {
    const where: Prisma.CertificationTrackWhereInput = {};

    if (options.level) where.level = options.level;
    if (options.category) where.category = options.category;
    if (options.status) where.status = options.status;
    else where.status = 'PUBLISHED'; // Default to published

    const [tracks, total] = await Promise.all([
      prisma.certificationTrack.findMany({
        where,
        skip: ((options.page || 1) - 1) * (options.limit || 20),
        take: options.limit || 20,
        orderBy: { enrollmentCount: 'desc' },
      }),
      prisma.certificationTrack.count({ where }),
    ]);

    return {
      tracks: tracks.map(t => this.mapTrack(t)),
      total,
    };
  }

  async publishTrack(trackId: string): Promise<CertificationTrack> {
    const track = await prisma.certificationTrack.findUnique({
      where: { id: trackId },
    });

    if (!track) {
      throw Errors.notFound('Track not found');
    }

    // Validate track has required content
    const modules = track.modules as unknown as CertificationModule[];
    const examConfig = track.examConfig as unknown as ExamConfig;
    const badgeConfig = track.badgeConfig as unknown as BadgeConfig;

    if (!modules || modules.length === 0) {
      throw Errors.validation('Track must have at least one module');
    }

    if (!examConfig || !examConfig.questions || examConfig.questions.length === 0) {
      throw Errors.validation('Track must have exam questions configured');
    }

    if (!badgeConfig || !badgeConfig.name) {
      throw Errors.validation('Track must have a badge configured');
    }

    const updated = await prisma.certificationTrack.update({
      where: { id: trackId },
      data: { status: 'PUBLISHED' },
    });

    logger.info({ trackId }, 'Certification track published');

    return this.mapTrack(updated);
  }

  // ============================================================================
  // Enrollment
  // ============================================================================

  async enroll(userId: string, input: EnrollInput): Promise<Enrollment> {
    const track = await prisma.certificationTrack.findUnique({
      where: { id: input.trackId },
    });

    if (!track) {
      throw Errors.notFound('Track not found');
    }

    if (track.status !== 'PUBLISHED') {
      throw Errors.validation('Cannot enroll in unpublished track');
    }

    // Check prerequisites
    if (track.prerequisites.length > 0) {
      const completedPrereqs = await prisma.certificationEnrollment.count({
        where: {
          userId,
          trackId: { in: track.prerequisites },
          status: 'COMPLETED',
        },
      });

      if (completedPrereqs < track.prerequisites.length) {
        throw Errors.validation('Prerequisites not met');
      }
    }

    // Check existing enrollment
    const existing = await prisma.certificationEnrollment.findFirst({
      where: {
        userId,
        trackId: input.trackId,
        status: { notIn: ['DROPPED', 'EXPIRED'] },
      },
    });

    if (existing) {
      throw Errors.conflict('Already enrolled in this track');
    }

    // Create enrollment
    const enrollment = await prisma.certificationEnrollment.create({
      data: {
        userId,
        trackId: input.trackId,
        status: 'ENROLLED',
        progress: {
          completedModules: [],
          moduleScores: {},
          totalProgress: 0,
          timeSpentMinutes: 0,
        } as unknown as Prisma.JsonObject,
      },
    });

    // Update enrollment count
    await prisma.certificationTrack.update({
      where: { id: input.trackId },
      data: { enrollmentCount: { increment: 1 } },
    });

    logger.info({ userId, trackId: input.trackId }, 'User enrolled in track');

    return {
      id: enrollment.id,
      userId: enrollment.userId,
      trackId: enrollment.trackId,
      trackName: track.name,
      status: enrollment.status as EnrollmentStatus,
      progress: enrollment.progress as unknown as EnrollmentProgress,
      enrolledAt: enrollment.createdAt,
    };
  }

  async getEnrollment(enrollmentId: string, userId: string): Promise<Enrollment> {
    const enrollment = await prisma.certificationEnrollment.findFirst({
      where: { id: enrollmentId, userId },
      include: { track: true },
    });

    if (!enrollment) {
      throw Errors.notFound('Enrollment not found');
    }

    return {
      id: enrollment.id,
      userId: enrollment.userId,
      trackId: enrollment.trackId,
      trackName: enrollment.track.name,
      status: enrollment.status as EnrollmentStatus,
      progress: enrollment.progress as unknown as EnrollmentProgress,
      enrolledAt: enrollment.createdAt,
      startedAt: enrollment.startedAt || undefined,
      completedAt: enrollment.completedAt || undefined,
      expiresAt: enrollment.expiresAt || undefined,
      certificateId: enrollment.certificateId || undefined,
    };
  }

  async getUserEnrollments(userId: string): Promise<Enrollment[]> {
    const enrollments = await prisma.certificationEnrollment.findMany({
      where: { userId },
      include: { track: true },
      orderBy: { createdAt: 'desc' },
    });

    return enrollments.map(e => ({
      id: e.id,
      userId: e.userId,
      trackId: e.trackId,
      trackName: e.track.name,
      status: e.status as EnrollmentStatus,
      progress: e.progress as unknown as EnrollmentProgress,
      enrolledAt: e.createdAt,
      startedAt: e.startedAt || undefined,
      completedAt: e.completedAt || undefined,
      expiresAt: e.expiresAt || undefined,
      certificateId: e.certificateId || undefined,
    }));
  }

  // ============================================================================
  // Module Progress
  // ============================================================================

  async completeModule(enrollmentId: string, userId: string, moduleId: string): Promise<Enrollment> {
    const enrollment = await prisma.certificationEnrollment.findFirst({
      where: { id: enrollmentId, userId },
      include: { track: true },
    });

    if (!enrollment) {
      throw Errors.notFound('Enrollment not found');
    }

    const modules = enrollment.track.modules as unknown as CertificationModule[];
    const module = modules.find(m => m.id === moduleId);

    if (!module) {
      throw Errors.notFound('Module not found');
    }

    const progress = enrollment.progress as unknown as EnrollmentProgress;

    if (progress.completedModules.includes(moduleId)) {
      throw Errors.validation('Module already completed');
    }

    // Update progress
    progress.completedModules.push(moduleId);
    progress.currentModuleId = this.getNextModuleId(modules, progress.completedModules);
    progress.totalProgress = Math.round(
      (progress.completedModules.length / modules.length) * 100
    );
    progress.lastActivityAt = new Date();

    // Update status if first module
    let status = enrollment.status;
    let startedAt = enrollment.startedAt;
    if (!startedAt) {
      status = 'IN_PROGRESS';
      startedAt = new Date();
    }

    const updated = await prisma.certificationEnrollment.update({
      where: { id: enrollmentId },
      data: {
        progress: progress as unknown as Prisma.JsonObject,
        status,
        startedAt,
      },
      include: { track: true },
    });

    logger.info({ enrollmentId, moduleId }, 'Module completed');

    return {
      id: updated.id,
      userId: updated.userId,
      trackId: updated.trackId,
      trackName: updated.track.name,
      status: updated.status as EnrollmentStatus,
      progress: updated.progress as unknown as EnrollmentProgress,
      enrolledAt: updated.createdAt,
      startedAt: updated.startedAt || undefined,
    };
  }

  async submitModuleQuiz(userId: string, input: SubmitModuleQuizInput): Promise<{
    passed: boolean;
    score: number;
    feedback: string[];
  }> {
    const enrollment = await prisma.certificationEnrollment.findFirst({
      where: { id: input.enrollmentId, userId },
      include: { track: true },
    });

    if (!enrollment) {
      throw Errors.notFound('Enrollment not found');
    }

    const modules = enrollment.track.modules as unknown as CertificationModule[];
    const module = modules.find(m => m.id === input.moduleId);

    if (!module || !module.quiz) {
      throw Errors.notFound('Quiz not found');
    }

    // Grade the quiz
    let correctCount = 0;
    const feedback: string[] = [];

    for (const answer of input.answers) {
      const question = module.quiz.questions.find(q => q.id === answer.questionId);
      if (!question) continue;

      const isCorrect = this.checkAnswer(question.correctAnswer, answer.answer);
      if (isCorrect) {
        correctCount++;
      } else if (question.explanation) {
        feedback.push(question.explanation);
      }
    }

    const score = Math.round((correctCount / module.quiz.questions.length) * 100);
    const passed = score >= module.quiz.passingScore;

    // Update progress
    const progress = enrollment.progress as unknown as EnrollmentProgress;
    progress.moduleScores[input.moduleId] = score;

    await prisma.certificationEnrollment.update({
      where: { id: input.enrollmentId },
      data: {
        progress: progress as unknown as Prisma.JsonObject,
      },
    });

    logger.info({
      enrollmentId: input.enrollmentId,
      moduleId: input.moduleId,
      score,
      passed,
    }, 'Module quiz submitted');

    return { passed, score, feedback };
  }

  // ============================================================================
  // Exams
  // ============================================================================

  async startExam(userId: string, input: StartExamInput): Promise<ExamAttempt> {
    const enrollment = await prisma.certificationEnrollment.findFirst({
      where: { id: input.enrollmentId, userId },
      include: { track: true },
    });

    if (!enrollment) {
      throw Errors.notFound('Enrollment not found');
    }

    const examConfig = enrollment.track.examConfig as unknown as ExamConfig;
    if (!examConfig || !examConfig.questions) {
      throw Errors.validation('Exam not configured for this track');
    }

    // Check if all required modules are completed
    const modules = enrollment.track.modules as unknown as CertificationModule[];
    const progress = enrollment.progress as unknown as EnrollmentProgress;
    const requiredModules = modules.filter(m => m.isRequired).map(m => m.id);
    const completedRequired = requiredModules.every(id =>
      progress.completedModules.includes(id)
    );

    if (!completedRequired) {
      throw Errors.validation('Complete all required modules before taking the exam');
    }

    // Check cooldown from last attempt
    const lastAttempt = await prisma.certificationExam.findFirst({
      where: { enrollmentId: input.enrollmentId },
      orderBy: { startedAt: 'desc' },
    });

    if (lastAttempt && examConfig.cooldownHours > 0) {
      const cooldownEnd = new Date(
        lastAttempt.completedAt!.getTime() + examConfig.cooldownHours * 60 * 60 * 1000
      );
      if (cooldownEnd > new Date()) {
        throw Errors.validation(`Please wait until ${cooldownEnd.toISOString()} to retake the exam`);
      }
    }

    // Count attempts
    const attemptCount = await prisma.certificationExam.count({
      where: { enrollmentId: input.enrollmentId },
    });

    if (attemptCount >= examConfig.maxAttempts) {
      throw Errors.validation('Maximum exam attempts reached');
    }

    // Create exam attempt
    const startedAt = new Date();
    const expiresAt = new Date(startedAt.getTime() + examConfig.duration * 60 * 1000);

    const exam = await prisma.certificationExam.create({
      data: {
        enrollmentId: input.enrollmentId,
        userId,
        trackId: enrollment.trackId,
        status: 'IN_PROGRESS',
        maxScore: examConfig.questions.reduce((sum, q) => sum + q.points, 0),
        passingScore: examConfig.passingScore,
        duration: examConfig.duration,
        attemptNumber: attemptCount + 1,
        startedAt,
        expiresAt,
        answers: [],
      },
    });

    logger.info({
      examId: exam.id,
      enrollmentId: input.enrollmentId,
      attemptNumber: exam.attemptNumber,
    }, 'Exam started');

    return {
      id: exam.id,
      enrollmentId: exam.enrollmentId,
      userId: exam.userId,
      trackId: exam.trackId,
      status: exam.status as ExamStatus,
      maxScore: exam.maxScore,
      passingScore: exam.passingScore,
      answers: [],
      startedAt: exam.startedAt,
      expiresAt: exam.expiresAt,
      duration: exam.duration,
      attemptNumber: exam.attemptNumber,
    };
  }

  async submitExam(userId: string, input: SubmitExamInput): Promise<ExamAttempt> {
    const exam = await prisma.certificationExam.findFirst({
      where: { id: input.examId, userId },
      include: {
        enrollment: {
          include: { track: true },
        },
      },
    });

    if (!exam) {
      throw Errors.notFound('Exam not found');
    }

    if (exam.status !== 'IN_PROGRESS') {
      throw Errors.validation('Exam is not in progress');
    }

    if (new Date() > exam.expiresAt) {
      await prisma.certificationExam.update({
        where: { id: exam.id },
        data: { status: 'EXPIRED', result: 'FAILED' },
      });
      throw Errors.validation('Exam has expired');
    }

    const examConfig = exam.enrollment.track.examConfig as unknown as ExamConfig;

    // Grade the exam
    let totalPoints = 0;
    const gradedAnswers: ExamAnswer[] = [];
    const categoryPoints: Record<string, { earned: number; max: number }> = {};

    for (const answer of input.answers) {
      const question = examConfig.questions.find(q => q.id === answer.questionId);
      if (!question) continue;

      const isCorrect = this.checkAnswer(question.correctAnswer, answer.answer);
      const points = isCorrect ? question.points : 0;
      totalPoints += points;

      // Track category scores
      for (const tag of question.tags) {
        if (!categoryPoints[tag]) {
          categoryPoints[tag] = { earned: 0, max: 0 };
        }
        categoryPoints[tag].earned += points;
        categoryPoints[tag].max += question.points;
      }

      gradedAnswers.push({
        questionId: answer.questionId,
        answer: answer.answer,
        isCorrect,
        points,
        answeredAt: new Date(),
        timeSpent: 0,
      });
    }

    const score = Math.round((totalPoints / exam.maxScore) * 100);
    const passed = score >= exam.passingScore;
    const timeSpent = Math.round(
      (Date.now() - exam.startedAt.getTime()) / 1000 / 60
    );

    // Generate feedback
    const categoryScores: Record<string, number> = {};
    const strengths: string[] = [];
    const weaknesses: string[] = [];

    for (const [category, points] of Object.entries(categoryPoints)) {
      const categoryScore = Math.round((points.earned / points.max) * 100);
      categoryScores[category] = categoryScore;

      if (categoryScore >= 80) {
        strengths.push(category);
      } else if (categoryScore < 60) {
        weaknesses.push(category);
      }
    }

    const feedback: ExamFeedback = {
      overall: passed
        ? 'Congratulations! You passed the certification exam.'
        : 'You did not pass this time. Review the feedback and try again.',
      strengths,
      weaknesses,
      recommendations: weaknesses.map(w => `Review materials related to: ${w}`),
      categoryScores,
    };

    // Update exam
    const updated = await prisma.certificationExam.update({
      where: { id: exam.id },
      data: {
        status: 'COMPLETED',
        result: passed ? 'PASSED' : 'FAILED',
        score,
        timeSpent,
        completedAt: new Date(),
        answers: gradedAnswers as unknown as Prisma.JsonArray,
        feedback: feedback as unknown as Prisma.JsonObject,
      },
    });

    // If passed, complete enrollment and issue certificate
    if (passed) {
      await this.completeEnrollment(exam.enrollmentId, userId, score, timeSpent, exam.attemptNumber);
    }

    logger.info({
      examId: exam.id,
      score,
      passed,
    }, 'Exam submitted');

    return {
      id: updated.id,
      enrollmentId: updated.enrollmentId,
      userId: updated.userId,
      trackId: updated.trackId,
      status: updated.status as ExamStatus,
      result: updated.result as ExamResult,
      score: updated.score || undefined,
      maxScore: updated.maxScore,
      passingScore: updated.passingScore,
      answers: gradedAnswers,
      startedAt: updated.startedAt,
      completedAt: updated.completedAt || undefined,
      expiresAt: updated.expiresAt,
      duration: updated.duration,
      timeSpent: updated.timeSpent || undefined,
      attemptNumber: updated.attemptNumber,
      feedback,
    };
  }

  private async completeEnrollment(
    enrollmentId: string,
    userId: string,
    score: number,
    completionTime: number,
    attemptCount: number
  ): Promise<void> {
    const enrollment = await prisma.certificationEnrollment.findUnique({
      where: { id: enrollmentId },
      include: { track: true },
    });

    if (!enrollment) return;

    // Generate certificate
    const credentialId = `SF-${enrollment.track.slug.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
    const expiresAt = enrollment.track.validityMonths > 0
      ? new Date(Date.now() + enrollment.track.validityMonths * 30 * 24 * 60 * 60 * 1000)
      : undefined;

    const certificate = await prisma.certificate.create({
      data: {
        id: uuidv4(),
        recipientId: '',
        title: '',
        issuedAt: new Date(),
      },
    });

    // Award badge
    const badgeConfig = enrollment.track.badgeConfig as unknown as BadgeConfig;
    await prisma.userBadge.create({
      data: {
        userId,
        name: badgeConfig.name,
        description: badgeConfig.description,
        imageUrl: badgeConfig.imageUrl,
        rarity: badgeConfig.rarity,
        category: enrollment.track.category,
        sourceType: 'CERTIFICATION',
        sourceTrackId: enrollment.trackId,
      },
    });

    // Update enrollment
    await prisma.certificationEnrollment.update({
      where: { id: enrollmentId },
      data: {
        status: 'COMPLETED',
        completedAt: new Date(),
        expiresAt,
        certificateId: certificate.id,
      },
    });

    // Update track stats
    await prisma.certificationTrack.update({
      where: { id: enrollment.trackId },
      data: { completionCount: { increment: 1 } },
    });

    logger.info({
      enrollmentId,
      userId,
      certificateId: certificate.id,
    }, 'Enrollment completed, certificate issued');
  }

  // ============================================================================
  // Certificates & Badges
  // ============================================================================

  async getUserCertificates(userId: string): Promise<Certificate[]> {
    const enrollments = await prisma.certificationEnrollment.findMany({
      where: { userId, status: 'COMPLETED', certificateId: { not: null } },
      include: { track: true },
    });

    return enrollments.map(e => ({
      id: e.certificateId!,
      userId: e.userId,
      trackId: e.trackId,
      trackName: e.track.name,
      level: e.track.level as CertificationLevel,
      issuedAt: e.completedAt!,
      expiresAt: e.expiresAt || undefined,
      isValid: !e.expiresAt || e.expiresAt > new Date(),
      credentialId: `SF-${e.track.slug.toUpperCase()}-${e.certificateId?.substring(0, 8).toUpperCase()}`,
      verificationUrl: `https://skillforge.dev/verify/${e.certificateId}`,
      metadata: {
        score: 0, // Would be stored
        completionTime: 0,
        attemptCount: 0,
      },
    }));
  }

  async getUserBadges(userId: string): Promise<Badge[]> {
    const badges = await prisma.userBadge.findMany({
      where: { userId },
      orderBy: { earnedAt: 'desc' },
    });

    return badges.map(b => ({
      id: b.id,
      userId: b.userId,
      name: b.name,
      description: b.description,
      imageUrl: b.imageUrl,
      rarity: b.rarity as BadgeRarity,
      category: b.category,
      earnedAt: b.earnedAt,
      source: {
        type: b.sourceType as Badge['source']['type'],
        trackId: b.sourceTrackId || undefined,
        achievementId: b.sourceAchievementId || undefined,
      },
      isDisplayed: b.isDisplayed,
    }));
  }

  // ============================================================================
  // Leaderboards & Stats
  // ============================================================================

  async getLeaderboard(options: {
    period?: 'ALL_TIME' | 'YEARLY' | 'MONTHLY' | 'WEEKLY';
    category?: string;
    limit?: number;
  } = {}): Promise<LeaderboardEntry[]> {
    // In production, this would aggregate from multiple tables
    // Mock implementation
    const users = await prisma.user.findMany({
      take: options.limit || 50,
      select: {
        id: true,
        username: true,
        displayName: true,
        avatarUrl: true,
      },
    });

    return users.map((user, index) => ({
      rank: index + 1,
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
      score: Math.max(0, 1000 - index * 50),
      certificationsCount: Math.max(0, 10 - index),
      badgesCount: Math.max(0, 20 - index),
      level: Math.max(1, 10 - Math.floor(index / 5)),
    }));
  }

  async getUserStats(userId: string): Promise<UserStats> {
    const [certificationsCount, badges, enrollments] = await Promise.all([
      prisma.certificationEnrollment.count({
        where: { userId, status: 'COMPLETED' },
      }),
      this.getUserBadges(userId),
      prisma.certificationEnrollment.findMany({
        where: { userId },
        select: { progress: true },
      }),
    ]);

    // Calculate total time
    const timeSpentMinutes = enrollments.reduce((sum, e) => {
      const progress = e.progress as unknown as EnrollmentProgress;
      return sum + (progress.timeSpentMinutes || 0);
    }, 0);

    // Mock points calculation
    const totalPoints = certificationsCount * 100 + badges.length * 25;
    const levelInfo = calculateLevel(totalPoints);

    return {
      userId,
      totalCertifications: certificationsCount,
      totalBadges: badges.length,
      totalPoints,
      level: levelInfo.level,
      currentStreak: 0,
      longestStreak: 0,
      certificationsThisYear: certificationsCount,
      timeSpentHours: Math.round(timeSpentMinutes / 60),
      rank: 0, // Would calculate from leaderboard
      percentile: 90, // Would calculate from leaderboard
      recentAchievements: badges.slice(0, 5),
    };
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private mapTrack(record: {
    id: string;
    slug: string;
    name: string;
    description: string;
    level: string;
    status: string;
    category: string;
    skills: string[];
    prerequisites: string[];
    modules: Prisma.JsonValue;
    examConfig: Prisma.JsonValue;
    badgeConfig: Prisma.JsonValue;
    estimatedHours: number;
    passingScore: number;
    validityMonths: number;
    enrollmentCount: number;
    completionCount: number;
    avgCompletionDays: number;
    createdAt: Date;
    updatedAt: Date;
  }): CertificationTrack {
    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      description: record.description,
      level: record.level as CertificationLevel,
      status: record.status as TrackStatus,
      category: record.category,
      skills: record.skills,
      prerequisites: record.prerequisites,
      modules: (record.modules as CertificationModule[]) || [],
      exam: (record.examConfig as ExamConfig) || { questions: [], duration: 60, passingScore: 70, maxAttempts: 3, cooldownHours: 24, proctored: false, shuffleQuestions: true, shuffleOptions: true },
      badge: (record.badgeConfig as BadgeConfig) || { name: '', description: '', imageUrl: '', rarity: 'COMMON', skills: [] },
      estimatedHours: record.estimatedHours,
      passingScore: record.passingScore,
      validityMonths: record.validityMonths,
      enrollmentCount: record.enrollmentCount,
      completionCount: record.completionCount,
      avgCompletionDays: record.avgCompletionDays,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private getNextModuleId(modules: CertificationModule[], completed: string[]): string | undefined {
    const sortedModules = [...modules].sort((a, b) => a.order - b.order);
    for (const module of sortedModules) {
      if (!completed.includes(module.id)) {
        return module.id;
      }
    }
    return undefined;
  }

  private checkAnswer(correct: string | string[] | undefined, given: string | string[]): boolean {
    if (!correct) return false;

    if (Array.isArray(correct) && Array.isArray(given)) {
      const sortedCorrect = [...correct].sort();
      const sortedGiven = [...given].sort();
      return sortedCorrect.length === sortedGiven.length &&
        sortedCorrect.every((v, i) => v === sortedGiven[i]);
    }

    return correct === given;
  }
}

export const certificationService = new CertificationService();
