import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import { scoreCalculator } from './score-calculator';
import type {
  SkillTrustScoreData,
  AuthorTrustScoreData,
  TrustScoreMetrics,
  CertificationLevel,
  Badge,
} from './types';
import { CERTIFICATION_THRESHOLDS } from './types';

const logger = createChildLogger('trust-score-service');

export class TrustScoreService {
  async calculateSkillTrustScore(skillId: string): Promise<SkillTrustScoreData> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
          include: {
            securityScan: true,
          },
        },
        reviews: true,
        author: true,
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    // Gather metrics
    const metrics = await this.gatherSkillMetrics(skill);

    // Calculate component scores
    const components = scoreCalculator.calculateComponentScores(metrics);

    // Calculate overall score
    const overallScore = scoreCalculator.calculateOverallScore(components);

    // Determine certification level
    const certificationLevel = this.determineCertificationLevel(overallScore, metrics);

    // Get existing trust score or create new one
    const existingScore = await prisma.skillTrustScore.findUnique({
      where: { skillId },
    });

    // Build score history
    const scoreHistory = existingScore?.scoreHistory as unknown[] || [];
    scoreHistory.push({
      date: new Date().toISOString(),
      score: overallScore,
      components,
    });

    // Keep only last 30 entries
    const trimmedHistory = scoreHistory.slice(-30);

    // Upsert trust score
    const trustScore = await prisma.skillTrustScore.upsert({
      where: { skillId },
      create: {
        skillId,
        overallScore,
        securityScore: components.securityScore,
        qualityScore: components.qualityScore,
        popularityScore: components.popularityScore,
        maintenanceScore: components.maintenanceScore,
        authorScore: components.authorScore,
        metrics: metrics as unknown as Prisma.JsonObject,
        certificationLevel,
        scoreHistory: trimmedHistory as unknown as Prisma.JsonArray,
      },
      update: {
        overallScore,
        securityScore: components.securityScore,
        qualityScore: components.qualityScore,
        popularityScore: components.popularityScore,
        maintenanceScore: components.maintenanceScore,
        authorScore: components.authorScore,
        metrics: metrics as unknown as Prisma.JsonObject,
        certificationLevel,
        scoreHistory: trimmedHistory as unknown as Prisma.JsonArray,
      },
    });

    logger.info({ skillId, overallScore, certificationLevel }, 'Trust score calculated');

    return {
      skillId,
      overallScore: trustScore.overallScore,
      components,
      metrics,
      certificationLevel: trustScore.certificationLevel as CertificationLevel,
      certifiedAt: trustScore.certifiedAt,
      certifiedBy: trustScore.certifiedBy,
      calculatedAt: trustScore.calculatedAt,
    };
  }

  async getSkillTrustScore(skillId: string): Promise<SkillTrustScoreData | null> {
    const trustScore = await prisma.skillTrustScore.findUnique({
      where: { skillId },
    });

    if (!trustScore) {
      return null;
    }

    return {
      skillId: trustScore.skillId,
      overallScore: trustScore.overallScore,
      components: {
        securityScore: trustScore.securityScore,
        qualityScore: trustScore.qualityScore,
        popularityScore: trustScore.popularityScore,
        maintenanceScore: trustScore.maintenanceScore,
        authorScore: trustScore.authorScore,
      },
      metrics: trustScore.metrics as unknown as TrustScoreMetrics,
      certificationLevel: trustScore.certificationLevel as CertificationLevel,
      certifiedAt: trustScore.certifiedAt,
      certifiedBy: trustScore.certifiedBy,
      calculatedAt: trustScore.calculatedAt,
    };
  }

  async calculateAuthorTrustScore(userId: string): Promise<AuthorTrustScoreData> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        skills: {
          include: {
            reviews: true,
          },
        },
      },
    });

    if (!user) {
      throw Errors.notFound('User not found');
    }

    // Calculate component scores
    const skillQuality = this.calculateAuthorSkillQuality(user.skills);
    const responseRate = await this.calculateResponseRate(userId);
    const communityStanding = await this.calculateCommunityStanding(userId);
    const accountAge = this.calculateAccountAgeScore(user.createdAt);

    const overallScore = Math.round(
      skillQuality * 0.35 +
      responseRate * 0.25 +
      communityStanding * 0.25 +
      accountAge * 0.15
    );

    // Determine badges
    const badges = await this.calculateBadges(userId, user.skills);

    // Check existing score
    const existingScore = await prisma.authorTrustScore.findUnique({
      where: { userId },
    });

    // Upsert author trust score
    const authorScore = await prisma.authorTrustScore.upsert({
      where: { userId },
      create: {
        userId,
        overallScore,
        skillQuality,
        responseRate,
        communityStanding,
        accountAge,
        badges: badges as unknown as Prisma.JsonArray,
        isVerifiedPublisher: existingScore?.isVerifiedPublisher || false,
        verifiedAt: existingScore?.verifiedAt,
      },
      update: {
        overallScore,
        skillQuality,
        responseRate,
        communityStanding,
        accountAge,
        badges: badges as unknown as Prisma.JsonArray,
      },
    });

    logger.info({ userId, overallScore }, 'Author trust score calculated');

    return {
      userId,
      overallScore: authorScore.overallScore,
      skillQuality: authorScore.skillQuality,
      responseRate: authorScore.responseRate,
      communityStanding: authorScore.communityStanding,
      accountAge: authorScore.accountAge,
      badges: authorScore.badges as unknown as Badge[],
      isVerifiedPublisher: authorScore.isVerifiedPublisher,
      verifiedAt: authorScore.verifiedAt,
      calculatedAt: authorScore.calculatedAt,
    };
  }

  async certifySkill(
    skillId: string,
    level: CertificationLevel,
    certifiedById: string,
    notes?: string
  ): Promise<void> {
    const trustScore = await prisma.skillTrustScore.findUnique({
      where: { skillId },
    });

    if (!trustScore) {
      throw Errors.validation('Skill must have a trust score before certification');
    }

    // Verify minimum score for certification level
    const threshold = CERTIFICATION_THRESHOLDS[level as keyof typeof CERTIFICATION_THRESHOLDS];
    if (threshold && trustScore.overallScore < threshold) {
      throw Errors.validation(
        `Skill score (${trustScore.overallScore}) is below threshold (${threshold}) for ${level} certification`
      );
    }

    await prisma.skillTrustScore.update({
      where: { skillId },
      data: {
        certificationLevel: level,
        certifiedAt: new Date(),
        certifiedBy: certifiedById,
        certificationNotes: notes,
      },
    });

    // Also update skill verification status
    await prisma.skill.update({
      where: { id: skillId },
      data: {
        verificationStatus: level === 'ENTERPRISE' ? 'ENTERPRISE_VERIFIED' :
                           level === 'VERIFIED' || level === 'PARTNER' ? 'VERIFIED' :
                           level === 'SCANNED' ? 'SCANNED' : 'UNVERIFIED',
        verified: level !== 'NONE' && level !== 'SCANNED',
      },
    });

    logger.info({ skillId, level, certifiedById }, 'Skill certified');
  }

  async verifyPublisher(userId: string, verifiedById: string): Promise<void> {
    await prisma.authorTrustScore.upsert({
      where: { userId },
      create: {
        userId,
        overallScore: 0,
        skillQuality: 0,
        responseRate: 0,
        communityStanding: 0,
        accountAge: 0,
        isVerifiedPublisher: true,
        verifiedAt: new Date(),
      },
      update: {
        isVerifiedPublisher: true,
        verifiedAt: new Date(),
      },
    });

    logger.info({ userId, verifiedById }, 'Publisher verified');
  }

  async recalculateAllScores(): Promise<{ skillsUpdated: number; authorsUpdated: number }> {
    // Get all published skills
    const skills = await prisma.skill.findMany({
      where: { publishedAt: { not: null } },
      select: { id: true },
    });

    // Get all users with skills
    const authors = await prisma.user.findMany({
      where: {
        skills: { some: {} },
      },
      select: { id: true },
    });

    let skillsUpdated = 0;
    let authorsUpdated = 0;

    for (const skill of skills) {
      try {
        await this.calculateSkillTrustScore(skill.id);
        skillsUpdated++;
      } catch (error) {
        logger.error({ skillId: skill.id, error }, 'Failed to recalculate skill trust score');
      }
    }

    for (const author of authors) {
      try {
        await this.calculateAuthorTrustScore(author.id);
        authorsUpdated++;
      } catch (error) {
        logger.error({ userId: author.id, error }, 'Failed to recalculate author trust score');
      }
    }

    logger.info({ skillsUpdated, authorsUpdated }, 'Trust scores recalculated');

    return { skillsUpdated, authorsUpdated };
  }

  private async gatherSkillMetrics(skill: {
    id: string;
    downloadCount: number;
    starCount: number;
    reviewCount: number;
    avgRating: Prisma.Decimal | null;
    readme: string | null;
    updatedAt: Date;
    author: { createdAt: Date; id: string };
    versions: Array<{
      publishedAt: Date;
      securityScan: {
        criticalCount: number;
        highCount: number;
        mediumCount: number;
        lowCount: number;
        completedAt: Date | null;
      } | null;
    }>;
    reviews: Array<{ createdAt: Date }>;
  }): Promise<TrustScoreMetrics> {
    const latestVersion = skill.versions[0];
    const securityScan = latestVersion?.securityScan;

    // Get author's skills count and average rating
    const authorStats = await prisma.skill.aggregate({
      where: { authorId: skill.author.id },
      _count: true,
      _avg: { avgRating: true },
    });

    // Get weekly downloads (simplified - would use analytics in production)
    const weeklyDownloads = Math.round(skill.downloadCount / 52); // Rough estimate

    return {
      criticalVulnerabilities: securityScan?.criticalCount || 0,
      highVulnerabilities: securityScan?.highCount || 0,
      mediumVulnerabilities: securityScan?.mediumCount || 0,
      lowVulnerabilities: securityScan?.lowCount || 0,
      lastSecurityScan: securityScan?.completedAt || null,

      hasDocumentation: !!skill.readme,
      hasTests: true, // Would check package contents in production
      hasTypings: true, // TypeScript required
      codeComplexity: 15, // Would analyze in production

      totalDownloads: skill.downloadCount,
      weeklyDownloads,
      starCount: skill.starCount,
      forkCount: 0, // Would track in production

      lastUpdate: skill.updatedAt,
      updateFrequency: 1, // Would calculate from version history
      openIssues: 0, // Would integrate with GitHub
      avgIssueResponseTime: 48, // Would calculate from issue data

      authorTotalSkills: authorStats._count,
      authorAvgRating: Number(authorStats._avg.avgRating || 0),
      authorAccountAge: this.daysSince(skill.author.createdAt),
      isVerifiedPublisher: false, // Would check from author trust score
    };
  }

  private determineCertificationLevel(
    score: number,
    metrics: TrustScoreMetrics
  ): CertificationLevel {
    // Check for disqualifying factors
    if (metrics.criticalVulnerabilities > 0) {
      return 'NONE';
    }

    if (score >= CERTIFICATION_THRESHOLDS.PARTNER) {
      return 'PARTNER';
    }
    if (score >= CERTIFICATION_THRESHOLDS.ENTERPRISE) {
      return 'ENTERPRISE';
    }
    if (score >= CERTIFICATION_THRESHOLDS.VERIFIED) {
      return 'VERIFIED';
    }
    if (score >= CERTIFICATION_THRESHOLDS.SCANNED && metrics.lastSecurityScan) {
      return 'SCANNED';
    }

    return 'NONE';
  }

  private calculateAuthorSkillQuality(
    skills: Array<{ reviews: Array<{ rating?: number }> }>
  ): number {
    if (skills.length === 0) return 0;

    let totalRating = 0;
    let ratingCount = 0;

    for (const skill of skills) {
      for (const review of skill.reviews) {
        if (review.rating) {
          totalRating += review.rating;
          ratingCount++;
        }
      }
    }

    if (ratingCount === 0) return 50;

    const avgRating = totalRating / ratingCount;
    return Math.round((avgRating / 5) * 100);
  }

  private async calculateResponseRate(_userId: string): Promise<number> {
    // Would calculate from issue/review response times
    return 70; // Placeholder
  }

  private async calculateCommunityStanding(_userId: string): Promise<number> {
    // Would calculate from community engagement metrics
    return 60; // Placeholder
  }

  private calculateAccountAgeScore(createdAt: Date): number {
    const days = this.daysSince(createdAt);
    if (days >= 730) return 100; // 2+ years
    if (days >= 365) return 80;  // 1+ year
    if (days >= 180) return 60;  // 6+ months
    if (days >= 90) return 40;   // 3+ months
    return 20;
  }

  private async calculateBadges(
    _userId: string,
    skills: Array<{ downloadCount?: number }>
  ): Promise<Badge[]> {
    const badges: Badge[] = [];

    // Skills count badges
    if (skills.length >= 10) {
      badges.push({
        id: 'prolific',
        name: 'Prolific Creator',
        description: 'Published 10+ skills',
        earnedAt: new Date(),
      });
    } else if (skills.length >= 5) {
      badges.push({
        id: 'active-creator',
        name: 'Active Creator',
        description: 'Published 5+ skills',
        earnedAt: new Date(),
      });
    }

    // Download badges
    const totalDownloads = skills.reduce((sum, s) => sum + (s.downloadCount || 0), 0);
    if (totalDownloads >= 10000) {
      badges.push({
        id: 'popular',
        name: 'Popular',
        description: '10,000+ total downloads',
        earnedAt: new Date(),
      });
    }

    return badges;
  }

  private daysSince(date: Date): number {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }
}

export const trustScoreService = new TrustScoreService();
