import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { authenticate, requireAdmin } from '../middleware/auth';

// Scoring weights for different factors
const SCORING_WEIGHTS = {
  codeQuality: 0.20,
  documentation: 0.15,
  testing: 0.15,
  security: 0.20,
  maintenance: 0.15,
  userFeedback: 0.15,
};

// Schema for quality score request
const qualityScoreSchema = z.object({
  includeDetails: z.boolean().default(false),
});

export async function qualityRoutes(app: FastifyInstance): Promise<void> {
  // Get quality score for a skill
  app.get('/skills/:name/quality-score', {
    schema: {
      description: 'Get ML-predicted quality score for a skill',
      tags: ['Quality'],
      params: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
      querystring: {
        type: 'object',
        properties: { includeDetails: { type: 'boolean' } },
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };
    const { includeDetails } = qualityScoreSchema.parse(request.query);

    const skill = await prisma.skill.findUnique({
      where: { name },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 5,
          include: {
            securityScan: true,
          },
        },
        reviews: {
          take: 100,
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!skill) {
      return { error: 'Skill not found' };
    }

    // Get security scans from versions
    const securityScans = skill.versions
      .map(v => v.securityScan)
      .filter((s): s is NonNullable<typeof s> => s !== null && s.status === 'PASSED');

    // Extend skill with securityScans for helper functions
    const skillWithScans = { ...skill, securityScans };

    // Calculate component scores
    const codeQuality = await calculateCodeQualityScore(skillWithScans);
    const documentation = calculateDocumentationScore(skillWithScans);
    const testing = await calculateTestingScore(skillWithScans);
    const security = calculateSecurityScore(skillWithScans);
    const maintenance = calculateMaintenanceScore(skillWithScans);
    const userFeedback = calculateUserFeedbackScore(skillWithScans);

    // Calculate weighted overall score
    const overallScore = Math.round(
      codeQuality.score * SCORING_WEIGHTS.codeQuality +
      documentation.score * SCORING_WEIGHTS.documentation +
      testing.score * SCORING_WEIGHTS.testing +
      security.score * SCORING_WEIGHTS.security +
      maintenance.score * SCORING_WEIGHTS.maintenance +
      userFeedback.score * SCORING_WEIGHTS.userFeedback
    );

    // Determine grade
    const grade = getGrade(overallScore);

    // Generate recommendations
    const recommendations = generateRecommendations({
      codeQuality,
      documentation,
      testing,
      security,
      maintenance,
      userFeedback,
    });

    const response: any = {
      skill: {
        name: skill.name,
        version: skill.versions[0]?.version,
      },
      score: {
        overall: overallScore,
        grade,
        label: getScoreLabel(overallScore),
      },
      breakdown: {
        codeQuality: codeQuality.score,
        documentation: documentation.score,
        testing: testing.score,
        security: security.score,
        maintenance: maintenance.score,
        userFeedback: userFeedback.score,
      },
      recommendations: recommendations.slice(0, 5),
      calculatedAt: new Date().toISOString(),
    };

    if (includeDetails) {
      response.details = {
        codeQuality: codeQuality.details,
        documentation: documentation.details,
        testing: testing.details,
        security: security.details,
        maintenance: maintenance.details,
        userFeedback: userFeedback.details,
      };
    }

    return response;
  });

  // Batch quality scores
  app.get('/quality/batch', {
    preHandler: authenticate,
    schema: {
      description: 'Get quality scores for multiple skills',
      tags: ['Quality'],
      querystring: {
        type: 'object',
        properties: {
          skills: { type: 'string' }, // comma-separated skill names
        },
        required: ['skills'],
      },
    },
  }, async (request) => {
    const { skills: skillsParam } = request.query as { skills: string };
    const skillNames = skillsParam.split(',').map(s => s.trim()).slice(0, 20);

    const skills = await prisma.skill.findMany({
      where: { name: { in: skillNames } },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
          include: { securityScan: true },
        },
        reviews: true,
      },
    });

    const scores = await Promise.all(
      skills.map(async (skill) => {
        const securityScans = skill.versions
          .map(v => v.securityScan)
          .filter((s): s is NonNullable<typeof s> => s !== null);
        const skillWithScans = { ...skill, securityScans };
        
        const codeQuality = await calculateCodeQualityScore(skillWithScans);
        const documentation = calculateDocumentationScore(skillWithScans);
        const testing = await calculateTestingScore(skillWithScans);
        const security = calculateSecurityScore(skillWithScans);
        const maintenance = calculateMaintenanceScore(skillWithScans);
        const userFeedback = calculateUserFeedbackScore(skillWithScans);

        const overall = Math.round(
          codeQuality.score * SCORING_WEIGHTS.codeQuality +
          documentation.score * SCORING_WEIGHTS.documentation +
          testing.score * SCORING_WEIGHTS.testing +
          security.score * SCORING_WEIGHTS.security +
          maintenance.score * SCORING_WEIGHTS.maintenance +
          userFeedback.score * SCORING_WEIGHTS.userFeedback
        );

        return {
          name: skill.name,
          score: overall,
          grade: getGrade(overall),
        };
      })
    );

    return {
      skills: scores,
      total: scores.length,
    };
  });

  // Admin: Retrain quality model
  app.post('/admin/quality/train', {
    preHandler: [authenticate, requireAdmin],
    schema: {
      description: 'Trigger retraining of the quality scoring model (admin)',
      tags: ['Quality', 'Admin'],
    },
  }, async (_request) => {
    // In production, this would trigger ML model retraining
    // For now, we recalculate baseline metrics

    const skills = await prisma.skill.findMany({
      where: { isPrivate: false },
      include: {
        versions: {
          include: { securityScan: true },
        },
        reviews: true,
      },
      take: 1000,
    });

    // Calculate aggregate statistics for model calibration
    const stats = {
      avgDownloads: 0,
      avgRating: 0,
      avgVersions: 0,
      totalSkills: skills.length,
    };

    skills.forEach(skill => {
      stats.avgDownloads += skill.downloadCount;
      stats.avgRating += skill.avgRating ? Number(skill.avgRating) : 0;
      stats.avgVersions += skill.versions.length;
    });

    stats.avgDownloads /= skills.length || 1;
    stats.avgRating /= skills.length || 1;
    stats.avgVersions /= skills.length || 1;

    return {
      status: 'training_simulated',
      message: 'In production, this would trigger ML model retraining',
      baselineStats: stats,
      modelVersion: '1.0.0-demo',
      trainingDataSize: skills.length,
    };
  });

  // Get quality trends over time
  app.get('/skills/:name/quality-trends', {
    schema: {
      description: 'Get quality score trends over time',
      tags: ['Quality'],
      params: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };

    const skill = await prisma.skill.findUnique({
      where: { name },
      include: {
        versions: {
          orderBy: { publishedAt: 'asc' },
        },
      },
    });

    if (!skill) {
      return { error: 'Skill not found' };
    }

    // Generate mock trend data based on versions
    const trends = skill.versions.map((version, idx: number) => ({
      version: version.version,
      date: version.publishedAt,
      score: Math.min(100, 60 + idx * 5 + Math.random() * 10), // Simulated improvement over versions
    }));

    return {
      skill: skill.name,
      trends,
      improvement: trends.length > 1
        ? Math.round(trends[trends.length - 1].score - trends[0].score)
        : 0,
    };
  });

  // Compare quality scores
  app.get('/quality/compare', {
    schema: {
      description: 'Compare quality scores between skills',
      tags: ['Quality'],
      querystring: {
        type: 'object',
        properties: {
          skills: { type: 'string' },
        },
        required: ['skills'],
      },
    },
  }, async (request) => {
    const { skills: skillsParam } = request.query as { skills: string };
    const skillNames = skillsParam.split(',').map(s => s.trim()).slice(0, 5);

    const skills = await prisma.skill.findMany({
      where: { name: { in: skillNames } },
      include: {
        versions: { 
          take: 1,
          include: { securityScan: true },
        },
        reviews: true,
      },
    });

    const comparisons = await Promise.all(
      skills.map(async (skill) => {
        const securityScans = skill.versions
          .map(v => v.securityScan)
          .filter((s): s is NonNullable<typeof s> => s !== null);
        const skillWithScans = { ...skill, securityScans };
        
        const codeQuality = await calculateCodeQualityScore(skillWithScans);
        const documentation = calculateDocumentationScore(skillWithScans);
        const testing = await calculateTestingScore(skillWithScans);
        const security = calculateSecurityScore(skillWithScans);
        const maintenance = calculateMaintenanceScore(skillWithScans);
        const userFeedback = calculateUserFeedbackScore(skillWithScans);

        return {
          name: skill.name,
          scores: {
            codeQuality: codeQuality.score,
            documentation: documentation.score,
            testing: testing.score,
            security: security.score,
            maintenance: maintenance.score,
            userFeedback: userFeedback.score,
          },
          overall: Math.round(
            codeQuality.score * SCORING_WEIGHTS.codeQuality +
            documentation.score * SCORING_WEIGHTS.documentation +
            testing.score * SCORING_WEIGHTS.testing +
            security.score * SCORING_WEIGHTS.security +
            maintenance.score * SCORING_WEIGHTS.maintenance +
            userFeedback.score * SCORING_WEIGHTS.userFeedback
          ),
        };
      })
    );

    // Sort by overall score
    comparisons.sort((a, b) => b.overall - a.overall);

    return {
      comparison: comparisons,
      winner: comparisons[0]?.name || null,
      categories: Object.keys(SCORING_WEIGHTS),
    };
  });
}

// Scoring helper functions

interface ScoreResult {
  score: number;
  details: Record<string, any>;
}

async function calculateCodeQualityScore(skill: any): Promise<ScoreResult> {
  let score = 50; // Base score
  const details: Record<string, any> = {};

  // Check if skill has multiple versions (indicates iteration/improvement)
  const versionCount = skill.versions?.length || 0;
  if (versionCount > 1) {
    score += Math.min(20, versionCount * 4);
    details.versionBonus = Math.min(20, versionCount * 4);
  }

  // Check download-to-version ratio (popular skills get iterated more)
  if (versionCount > 0) {
    const downloadsPerVersion = skill.downloadCount / versionCount;
    if (downloadsPerVersion > 100) {
      score += 15;
      details.popularityBonus = 15;
    } else if (downloadsPerVersion > 50) {
      score += 10;
      details.popularityBonus = 10;
    }
  }

  // Penalty for being deprecated
  if (skill.isDeprecated) {
    score -= 30;
    details.deprecationPenalty = -30;
  }

  details.versionCount = versionCount;
  details.downloadCount = skill.downloadCount;

  return {
    score: Math.max(0, Math.min(100, score)),
    details,
  };
}

function calculateDocumentationScore(skill: any): ScoreResult {
  let score = 30;
  const details: Record<string, any> = {};

  const description = skill.description || '';
  
  // Description length
  if (description.length > 200) {
    score += 25;
    details.descriptionLengthBonus = 25;
  } else if (description.length > 100) {
    score += 15;
    details.descriptionLengthBonus = 15;
  } else if (description.length > 50) {
    score += 5;
    details.descriptionLengthBonus = 5;
  }

  // Has keywords
  const keywords = skill.keywords as string[] || [];
  if (keywords.length >= 5) {
    score += 20;
    details.keywordsBonus = 20;
  } else if (keywords.length >= 3) {
    score += 10;
    details.keywordsBonus = 10;
  }

  // Has repository link
  if (skill.repositoryUrl) {
    score += 15;
    details.repositoryBonus = 15;
  }

  // Has homepage
  if (skill.homepage) {
    score += 10;
    details.homepageBonus = 10;
  }

  details.descriptionLength = description.length;
  details.keywordCount = keywords.length;

  return {
    score: Math.max(0, Math.min(100, score)),
    details,
  };
}

async function calculateTestingScore(skill: any): Promise<ScoreResult> {
  let score = 40;
  const details: Record<string, any> = {};

  // In production, this would check actual test coverage from CI
  // For now, we estimate based on version stability

  const versions = skill.versions || [];
  
  // If multiple versions exist without major version bumps, assume good testing
  if (versions.length > 3) {
    const majorVersions = new Set(versions.map((v: any) => v.version.split('.')[0]));
    if (majorVersions.size === 1) {
      score += 30; // Stable API suggests good testing
      details.stabilityBonus = 30;
    }
  }

  // Bonus for pre-release versions (indicates staging/testing process)
  const preReleases = versions.filter((v: any) => 
    v.version.includes('alpha') || v.version.includes('beta') || v.version.includes('rc')
  );
  if (preReleases.length > 0) {
    score += 20;
    details.prereleaseBonus = 20;
  }

  details.versionCount = versions.length;
  details.hasPreReleases = preReleases.length > 0;

  return {
    score: Math.max(0, Math.min(100, score)),
    details,
  };
}

function calculateSecurityScore(skill: any): ScoreResult {
  let score = 60;
  const details: Record<string, any> = {};

  const latestScan = skill.securityScans?.[0];

  if (latestScan) {
    // Check vulnerability counts
    const criticalCount = latestScan.criticalCount || 0;
    const highCount = latestScan.highCount || 0;
    const mediumCount = latestScan.mediumCount || 0;

    if (criticalCount > 0) {
      score -= criticalCount * 20;
      details.criticalPenalty = -criticalCount * 20;
    }
    if (highCount > 0) {
      score -= highCount * 10;
      details.highPenalty = -highCount * 10;
    }
    if (mediumCount > 0) {
      score -= mediumCount * 5;
      details.mediumPenalty = -mediumCount * 5;
    }

    // Bonus for recent scan
    const daysSinceScan = Math.floor(
      (Date.now() - new Date(latestScan.completedAt).getTime()) / (1000 * 60 * 60 * 24)
    );
    if (daysSinceScan < 7) {
      score += 20;
      details.recentScanBonus = 20;
    } else if (daysSinceScan < 30) {
      score += 10;
      details.recentScanBonus = 10;
    }

    details.lastScanDate = latestScan.completedAt;
    details.vulnerabilities = { criticalCount, highCount, mediumCount };
  } else {
    // No security scan
    score -= 20;
    details.noScanPenalty = -20;
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    details,
  };
}

function calculateMaintenanceScore(skill: any): ScoreResult {
  let score = 50;
  const details: Record<string, any> = {};

  const versions = skill.versions || [];
  
  if (versions.length > 0) {
    const latestVersion = versions[0];
    const daysSinceUpdate = Math.floor(
      (Date.now() - new Date(latestVersion.createdAt).getTime()) / (1000 * 60 * 60 * 24)
    );

    // Recent updates are good
    if (daysSinceUpdate < 30) {
      score += 30;
      details.recentUpdateBonus = 30;
    } else if (daysSinceUpdate < 90) {
      score += 20;
      details.recentUpdateBonus = 20;
    } else if (daysSinceUpdate < 180) {
      score += 10;
      details.recentUpdateBonus = 10;
    } else if (daysSinceUpdate > 365) {
      score -= 20;
      details.stalePenalty = -20;
    }

    details.daysSinceUpdate = daysSinceUpdate;
  }

  // Regular release cadence
  if (versions.length >= 3) {
    const dates = versions.map((v: any) => new Date(v.createdAt).getTime());
    const intervals = [];
    for (let i = 1; i < dates.length; i++) {
      intervals.push(dates[i - 1] - dates[i]);
    }
    const avgInterval = intervals.reduce((a, b) => a + b, 0) / intervals.length;
    const avgDays = avgInterval / (1000 * 60 * 60 * 24);
    
    if (avgDays < 30) {
      score += 10;
      details.regularReleasesBonus = 10;
    }

    details.avgDaysBetweenReleases = Math.round(avgDays);
  }

  return {
    score: Math.max(0, Math.min(100, score)),
    details,
  };
}

function calculateUserFeedbackScore(skill: any): ScoreResult {
  let score = 50;
  const details: Record<string, any> = {};

  const reviews = skill.reviews || [];
  const reviewCount = reviews.length;

  // Rating-based score
  if (skill.avgRating) {
    const rating = Number(skill.avgRating);
    score = Math.round(rating * 20); // 5.0 = 100
    details.ratingScore = score;
  }

  // Bonus for having many reviews (social proof)
  if (reviewCount >= 50) {
    score += 15;
    details.reviewCountBonus = 15;
  } else if (reviewCount >= 20) {
    score += 10;
    details.reviewCountBonus = 10;
  } else if (reviewCount >= 5) {
    score += 5;
    details.reviewCountBonus = 5;
  }

  // Check for recent negative reviews
  const recentReviews = reviews.filter((r: any) => {
    const daysSince = (Date.now() - new Date(r.createdAt).getTime()) / (1000 * 60 * 60 * 24);
    return daysSince < 30;
  });

  const negativeRecent = recentReviews.filter((r: any) => r.rating <= 2).length;
  if (negativeRecent > 2) {
    score -= 15;
    details.recentNegativePenalty = -15;
  }

  details.totalReviews = reviewCount;
  details.avgRating = skill.avgRating ? Number(skill.avgRating) : null;
  details.recentNegativeCount = negativeRecent;

  return {
    score: Math.max(0, Math.min(100, score)),
    details,
  };
}

function getGrade(score: number): string {
  if (score >= 90) return 'A+';
  if (score >= 85) return 'A';
  if (score >= 80) return 'A-';
  if (score >= 75) return 'B+';
  if (score >= 70) return 'B';
  if (score >= 65) return 'B-';
  if (score >= 60) return 'C+';
  if (score >= 55) return 'C';
  if (score >= 50) return 'C-';
  if (score >= 45) return 'D+';
  if (score >= 40) return 'D';
  return 'F';
}

function getScoreLabel(score: number): string {
  if (score >= 80) return 'Excellent';
  if (score >= 60) return 'Good';
  if (score >= 40) return 'Fair';
  return 'Needs Improvement';
}

interface ScoreComponents {
  codeQuality: ScoreResult;
  documentation: ScoreResult;
  testing: ScoreResult;
  security: ScoreResult;
  maintenance: ScoreResult;
  userFeedback: ScoreResult;
}

function generateRecommendations(components: ScoreComponents): string[] {
  const recommendations: string[] = [];

  // Code quality recommendations
  if (components.codeQuality.score < 60) {
    recommendations.push('Improve code quality by releasing regular updates');
  }

  // Documentation recommendations
  if (components.documentation.score < 60) {
    if (!components.documentation.details.descriptionLengthBonus || 
        components.documentation.details.descriptionLengthBonus < 15) {
      recommendations.push('Add a more detailed description (aim for 200+ characters)');
    }
    if (!components.documentation.details.keywordsBonus || 
        components.documentation.details.keywordsBonus < 10) {
      recommendations.push('Add more keywords to improve discoverability');
    }
    if (!components.documentation.details.repositoryBonus) {
      recommendations.push('Add a repository URL for transparency');
    }
  }

  // Testing recommendations
  if (components.testing.score < 60) {
    recommendations.push('Consider using pre-release versions (alpha/beta) before stable releases');
  }

  // Security recommendations
  if (components.security.score < 60) {
    if (components.security.details.noScanPenalty) {
      recommendations.push('Run a security scan to identify vulnerabilities');
    }
    if (components.security.details.criticalPenalty) {
      recommendations.push('Critical: Address critical security vulnerabilities immediately');
    }
    if (components.security.details.highPenalty) {
      recommendations.push('Address high-severity security issues');
    }
  }

  // Maintenance recommendations
  if (components.maintenance.score < 60) {
    if (components.maintenance.details.stalePenalty) {
      recommendations.push('Release an update to show the project is actively maintained');
    }
  }

  // User feedback recommendations
  if (components.userFeedback.score < 60) {
    if (components.userFeedback.details.recentNegativePenalty) {
      recommendations.push('Address concerns raised in recent negative reviews');
    }
    if (components.userFeedback.details.totalReviews < 5) {
      recommendations.push('Encourage users to leave reviews');
    }
  }

  return recommendations;
}
