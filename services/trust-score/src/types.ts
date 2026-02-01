import { z } from 'zod';

export const CertificationLevelSchema = z.enum([
  'NONE',
  'SCANNED',
  'VERIFIED',
  'ENTERPRISE',
  'PARTNER',
]);

export type CertificationLevel = z.infer<typeof CertificationLevelSchema>;

export interface TrustScoreComponents {
  securityScore: number;    // 0-100: Based on security scan results
  qualityScore: number;     // 0-100: Code quality, documentation
  popularityScore: number;  // 0-100: Downloads, usage, stars
  maintenanceScore: number; // 0-100: Update frequency, issue response
  authorScore: number;      // 0-100: Author reputation
}

export interface TrustScoreMetrics {
  // Security metrics
  criticalVulnerabilities: number;
  highVulnerabilities: number;
  mediumVulnerabilities: number;
  lowVulnerabilities: number;
  lastSecurityScan: Date | null;
  
  // Quality metrics
  hasDocumentation: boolean;
  hasTests: boolean;
  hasTypings: boolean;
  codeComplexity: number;
  
  // Popularity metrics
  totalDownloads: number;
  weeklyDownloads: number;
  starCount: number;
  forkCount: number;
  
  // Maintenance metrics
  lastUpdate: Date | null;
  updateFrequency: number; // Updates per month
  openIssues: number;
  avgIssueResponseTime: number; // Hours
  
  // Author metrics
  authorTotalSkills: number;
  authorAvgRating: number;
  authorAccountAge: number; // Days
  isVerifiedPublisher: boolean;
}

export interface SkillTrustScoreData {
  skillId: string;
  overallScore: number;
  components: TrustScoreComponents;
  metrics: TrustScoreMetrics;
  certificationLevel: CertificationLevel;
  certifiedAt: Date | null;
  certifiedBy: string | null;
  calculatedAt: Date;
}

export interface AuthorTrustScoreData {
  userId: string;
  overallScore: number;
  skillQuality: number;
  responseRate: number;
  communityStanding: number;
  accountAge: number;
  badges: Badge[];
  isVerifiedPublisher: boolean;
  verifiedAt: Date | null;
  calculatedAt: Date;
}

export interface Badge {
  id: string;
  name: string;
  description: string;
  iconUrl?: string;
  earnedAt: Date;
}

export interface CertificationRequest {
  skillId: string;
  requestedLevel: CertificationLevel;
  requestedById: string;
  notes?: string;
}

export interface CertificationDecision {
  requestId: string;
  approved: boolean;
  level: CertificationLevel;
  decidedById: string;
  notes?: string;
}

// Scoring weights
export const SCORE_WEIGHTS = {
  security: 0.30,
  quality: 0.20,
  popularity: 0.20,
  maintenance: 0.15,
  author: 0.15,
};

// Thresholds for certification levels
export const CERTIFICATION_THRESHOLDS = {
  SCANNED: 40,
  VERIFIED: 60,
  ENTERPRISE: 80,
  PARTNER: 90,
};
