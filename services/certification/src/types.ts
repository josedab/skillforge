import { z } from 'zod';

// ============================================================================
// Enums
// ============================================================================

export type CertificationLevel = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'EXPERT';
export type TrackStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type EnrollmentStatus = 'ENROLLED' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED' | 'DROPPED';
export type ExamStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';
export type ExamResult = 'PASSED' | 'FAILED' | 'PENDING';
export type QuestionType = 'MULTIPLE_CHOICE' | 'MULTIPLE_SELECT' | 'CODE_COMPLETION' | 'CODE_REVIEW' | 'SHORT_ANSWER' | 'PRACTICAL';
export type BadgeRarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

// ============================================================================
// Certification Tracks
// ============================================================================

export interface CertificationTrack {
  id: string;
  slug: string;
  name: string;
  description: string;
  level: CertificationLevel;
  status: TrackStatus;
  category: string;
  skills: string[]; // Associated skill tags
  prerequisites: string[]; // Other track IDs
  modules: CertificationModule[];
  exam: ExamConfig;
  badge: BadgeConfig;
  estimatedHours: number;
  passingScore: number;
  validityMonths: number;
  enrollmentCount: number;
  completionCount: number;
  avgCompletionDays: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CertificationModule {
  id: string;
  order: number;
  name: string;
  description: string;
  content: ModuleContent[];
  quiz?: QuizConfig;
  estimatedMinutes: number;
  isRequired: boolean;
}

export interface ModuleContent {
  type: 'VIDEO' | 'TEXT' | 'CODE_SAMPLE' | 'INTERACTIVE' | 'EXTERNAL_LINK';
  title: string;
  content: string;
  duration?: number;
  metadata?: Record<string, unknown>;
}

export interface QuizConfig {
  questions: Question[];
  passingScore: number;
  timeLimit?: number;
  maxAttempts: number;
}

export interface ExamConfig {
  questions: Question[];
  duration: number; // minutes
  passingScore: number;
  maxAttempts: number;
  cooldownHours: number;
  proctored: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
}

export interface Question {
  id: string;
  type: QuestionType;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  points: number;
  text: string;
  code?: string;
  options?: QuestionOption[];
  correctAnswer?: string | string[];
  explanation?: string;
  tags: string[];
  timeLimit?: number;
}

export interface QuestionOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface BadgeConfig {
  name: string;
  description: string;
  imageUrl: string;
  rarity: BadgeRarity;
  skills: string[];
}

// ============================================================================
// Enrollments
// ============================================================================

export interface Enrollment {
  id: string;
  userId: string;
  trackId: string;
  trackName: string;
  status: EnrollmentStatus;
  progress: EnrollmentProgress;
  enrolledAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  expiresAt?: Date;
  certificateId?: string;
}

export interface EnrollmentProgress {
  completedModules: string[];
  currentModuleId?: string;
  moduleScores: Record<string, number>;
  totalProgress: number; // 0-100
  timeSpentMinutes: number;
  lastActivityAt?: Date;
}

// ============================================================================
// Exams
// ============================================================================

export interface ExamAttempt {
  id: string;
  enrollmentId: string;
  userId: string;
  trackId: string;
  status: ExamStatus;
  result?: ExamResult;
  score?: number;
  maxScore: number;
  passingScore: number;
  answers: ExamAnswer[];
  startedAt: Date;
  completedAt?: Date;
  expiresAt: Date;
  duration: number;
  timeSpent?: number;
  attemptNumber: number;
  feedback?: ExamFeedback;
}

export interface ExamAnswer {
  questionId: string;
  answer: string | string[];
  isCorrect?: boolean;
  points?: number;
  answeredAt: Date;
  timeSpent: number;
}

export interface ExamFeedback {
  overall: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  categoryScores: Record<string, number>;
}

// ============================================================================
// Certificates & Badges
// ============================================================================

export interface Certificate {
  id: string;
  userId: string;
  trackId: string;
  trackName: string;
  level: CertificationLevel;
  issuedAt: Date;
  expiresAt?: Date;
  isValid: boolean;
  credentialId: string;
  verificationUrl: string;
  pdfUrl?: string;
  metadata: {
    score: number;
    completionTime: number;
    attemptCount: number;
  };
}

export interface Badge {
  id: string;
  userId: string;
  name: string;
  description: string;
  imageUrl: string;
  rarity: BadgeRarity;
  category: string;
  earnedAt: Date;
  source: {
    type: 'CERTIFICATION' | 'ACHIEVEMENT' | 'EVENT' | 'CONTRIBUTION';
    trackId?: string;
    achievementId?: string;
  };
  isDisplayed: boolean;
}

export interface Achievement {
  id: string;
  slug: string;
  name: string;
  description: string;
  imageUrl: string;
  rarity: BadgeRarity;
  category: string;
  criteria: AchievementCriteria;
  points: number;
  isSecret: boolean;
}

export interface AchievementCriteria {
  type: 'COUNT' | 'MILESTONE' | 'STREAK' | 'COMBINATION';
  metric: string;
  threshold: number;
  conditions?: Record<string, unknown>;
}

// ============================================================================
// Leaderboards
// ============================================================================

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  score: number;
  certificationsCount: number;
  badgesCount: number;
  level: number;
  streak?: number;
}

export interface UserStats {
  userId: string;
  totalCertifications: number;
  totalBadges: number;
  totalPoints: number;
  level: number;
  currentStreak: number;
  longestStreak: number;
  certificationsThisYear: number;
  timeSpentHours: number;
  rank: number;
  percentile: number;
  recentAchievements: Badge[];
}

// ============================================================================
// Input Schemas
// ============================================================================

export const CreateTrackInputSchema = z.object({
  name: z.string().min(3).max(100),
  slug: z.string().min(3).max(50).regex(/^[a-z0-9-]+$/),
  description: z.string().min(10).max(2000),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'EXPERT']),
  category: z.string(),
  skills: z.array(z.string()),
  prerequisites: z.array(z.string()).optional(),
  estimatedHours: z.number().min(1).max(200),
  passingScore: z.number().min(50).max(100).default(70),
  validityMonths: z.number().min(0).max(60).default(24),
});
export type CreateTrackInput = z.infer<typeof CreateTrackInputSchema>;

export const EnrollInputSchema = z.object({
  trackId: z.string(),
});
export type EnrollInput = z.infer<typeof EnrollInputSchema>;

export const SubmitModuleQuizInputSchema = z.object({
  enrollmentId: z.string(),
  moduleId: z.string(),
  answers: z.array(z.object({
    questionId: z.string(),
    answer: z.union([z.string(), z.array(z.string())]),
  })),
});
export type SubmitModuleQuizInput = z.infer<typeof SubmitModuleQuizInputSchema>;

export const StartExamInputSchema = z.object({
  enrollmentId: z.string(),
});
export type StartExamInput = z.infer<typeof StartExamInputSchema>;

export const SubmitExamInputSchema = z.object({
  examId: z.string(),
  answers: z.array(z.object({
    questionId: z.string(),
    answer: z.union([z.string(), z.array(z.string())]),
  })),
});
export type SubmitExamInput = z.infer<typeof SubmitExamInputSchema>;

// ============================================================================
// Level Thresholds
// ============================================================================

export const LEVEL_THRESHOLDS = [
  { level: 1, points: 0, title: 'Novice' },
  { level: 2, points: 100, title: 'Apprentice' },
  { level: 3, points: 300, title: 'Practitioner' },
  { level: 4, points: 600, title: 'Professional' },
  { level: 5, points: 1000, title: 'Expert' },
  { level: 6, points: 1500, title: 'Master' },
  { level: 7, points: 2100, title: 'Grandmaster' },
  { level: 8, points: 2800, title: 'Legend' },
  { level: 9, points: 3600, title: 'Mythic' },
  { level: 10, points: 5000, title: 'Transcendent' },
];

export function calculateLevel(points: number): { level: number; title: string; progress: number } {
  let currentLevel = LEVEL_THRESHOLDS[0];
  let nextLevel = LEVEL_THRESHOLDS[1];

  for (let i = 0; i < LEVEL_THRESHOLDS.length - 1; i++) {
    if (points >= LEVEL_THRESHOLDS[i].points) {
      currentLevel = LEVEL_THRESHOLDS[i];
      nextLevel = LEVEL_THRESHOLDS[i + 1];
    }
  }

  const progress = nextLevel
    ? ((points - currentLevel.points) / (nextLevel.points - currentLevel.points)) * 100
    : 100;

  return {
    level: currentLevel.level,
    title: currentLevel.title,
    progress: Math.min(progress, 100),
  };
}

// ============================================================================
// Badge Rarity Colors
// ============================================================================

export const RARITY_COLORS: Record<BadgeRarity, string> = {
  COMMON: '#9CA3AF',
  UNCOMMON: '#10B981',
  RARE: '#3B82F6',
  EPIC: '#8B5CF6',
  LEGENDARY: '#F59E0B',
};
