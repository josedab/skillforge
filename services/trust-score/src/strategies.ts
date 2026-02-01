import type { TrustScoreMetrics } from './types';

/**
 * Strategy interface for calculating individual score components.
 * Allows for pluggable scoring algorithms.
 */
export interface ScoreStrategy {
  readonly name: string;
  calculate(metrics: TrustScoreMetrics): number;
}

/**
 * Helper to clamp score between 0 and 100
 */
export function clampScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Helper to calculate days since a date
 */
export function daysSince(date: Date): number {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

/**
 * Security scoring strategy.
 * Evaluates vulnerability counts and scan recency.
 */
export class SecurityScoreStrategy implements ScoreStrategy {
  readonly name = 'security';

  private readonly config = {
    criticalPenalty: 40,
    highPenalty: 20,
    mediumPenalty: 10,
    lowPenalty: 5,
    recentScanBonus: 10,
    staleScanPenalty: 15,
    noScanPenalty: 20,
    recentScanDays: 7,
    staleScanDays: 90,
  };

  calculate(metrics: TrustScoreMetrics): number {
    let score = 100;

    // Deduct points for vulnerabilities
    score -= metrics.criticalVulnerabilities * this.config.criticalPenalty;
    score -= metrics.highVulnerabilities * this.config.highPenalty;
    score -= metrics.mediumVulnerabilities * this.config.mediumPenalty;
    score -= metrics.lowVulnerabilities * this.config.lowPenalty;

    // Evaluate scan recency
    if (metrics.lastSecurityScan) {
      const days = daysSince(metrics.lastSecurityScan);
      if (days <= this.config.recentScanDays) {
        score = Math.min(100, score + this.config.recentScanBonus);
      } else if (days > this.config.staleScanDays) {
        score -= this.config.staleScanPenalty;
      }
    } else {
      score -= this.config.noScanPenalty;
    }

    return clampScore(score);
  }
}

/**
 * Quality scoring strategy.
 * Evaluates documentation, tests, typings, and code complexity.
 */
export class QualityScoreStrategy implements ScoreStrategy {
  readonly name = 'quality';

  private readonly config = {
    baseScore: 50,
    documentationBonus: 20,
    testsBonus: 15,
    typingsBonus: 10,
    lowComplexityBonus: 5,
    highComplexityPenalty: 10,
    complexityThresholds: { low: 10, high: 30 },
  };

  calculate(metrics: TrustScoreMetrics): number {
    let score = this.config.baseScore;

    if (metrics.hasDocumentation) {
      score += this.config.documentationBonus;
    }

    if (metrics.hasTests) {
      score += this.config.testsBonus;
    }

    if (metrics.hasTypings) {
      score += this.config.typingsBonus;
    }

    // Code complexity (lower is better)
    if (metrics.codeComplexity <= this.config.complexityThresholds.low) {
      score += this.config.lowComplexityBonus;
    } else if (metrics.codeComplexity > this.config.complexityThresholds.high) {
      score -= this.config.highComplexityPenalty;
    }

    return clampScore(score);
  }
}

/**
 * Popularity scoring strategy.
 * Uses logarithmic scale to handle viral growth curves.
 */
export class PopularityScoreStrategy implements ScoreStrategy {
  readonly name = 'popularity';

  private readonly config = {
    downloadMultiplier: 10,
    downloadCap: 50,
    weeklyMultiplier: 5,
    weeklyCap: 20,
    starMultiplier: 8,
    starCap: 20,
    forkMultiplier: 5,
    forkCap: 10,
  };

  calculate(metrics: TrustScoreMetrics): number {
    // Logarithmic scale for downloads (prevents overwhelming with huge numbers)
    const downloadScore = Math.min(
      this.config.downloadCap,
      Math.log10(metrics.totalDownloads + 1) * this.config.downloadMultiplier
    );
    
    // Weekly downloads show momentum
    const weeklyMomentum = Math.min(
      this.config.weeklyCap,
      Math.log10(metrics.weeklyDownloads + 1) * this.config.weeklyMultiplier
    );
    
    // Stars indicate community interest
    const starScore = Math.min(
      this.config.starCap,
      Math.log10(metrics.starCount + 1) * this.config.starMultiplier
    );
    
    // Forks indicate real usage and extension
    const forkScore = Math.min(
      this.config.forkCap,
      Math.log10(metrics.forkCount + 1) * this.config.forkMultiplier
    );

    const total = downloadScore + weeklyMomentum + starScore + forkScore;
    return clampScore(total);
  }
}

/**
 * Maintenance scoring strategy.
 * Evaluates update frequency and issue responsiveness.
 */
export class MaintenanceScoreStrategy implements ScoreStrategy {
  readonly name = 'maintenance';

  private readonly config = {
    baseScore: 50,
    recentUpdateBonus: 25,
    moderateUpdateBonus: 15,
    staleUpdatePenalty: 30,
    noUpdatePenalty: 20,
    updateThresholds: { recent: 30, moderate: 90, stale: 365 },
    frequentUpdatesBonus: 10,
    regularUpdatesBonus: 5,
    updateFrequencyThresholds: { frequent: 2, regular: 0.5 },
    fastResponseBonus: 15,
    goodResponseBonus: 10,
    slowResponsePenalty: 10,
    responseThresholds: { fast: 24, good: 72, slow: 168 },
  };

  calculate(metrics: TrustScoreMetrics): number {
    let score = this.config.baseScore;

    // Recent updates
    if (metrics.lastUpdate) {
      const days = daysSince(metrics.lastUpdate);
      if (days <= this.config.updateThresholds.recent) {
        score += this.config.recentUpdateBonus;
      } else if (days <= this.config.updateThresholds.moderate) {
        score += this.config.moderateUpdateBonus;
      } else if (days > this.config.updateThresholds.stale) {
        score -= this.config.staleUpdatePenalty;
      }
    } else {
      score -= this.config.noUpdatePenalty;
    }

    // Update frequency (updates per month)
    if (metrics.updateFrequency >= this.config.updateFrequencyThresholds.frequent) {
      score += this.config.frequentUpdatesBonus;
    } else if (metrics.updateFrequency >= this.config.updateFrequencyThresholds.regular) {
      score += this.config.regularUpdatesBonus;
    }

    // Issue response time (hours)
    if (metrics.avgIssueResponseTime <= this.config.responseThresholds.fast) {
      score += this.config.fastResponseBonus;
    } else if (metrics.avgIssueResponseTime <= this.config.responseThresholds.good) {
      score += this.config.goodResponseBonus;
    } else if (metrics.avgIssueResponseTime > this.config.responseThresholds.slow) {
      score -= this.config.slowResponsePenalty;
    }

    return clampScore(score);
  }
}

/**
 * Author reputation scoring strategy.
 * Evaluates publisher verification, skill portfolio, and ratings.
 */
export class AuthorScoreStrategy implements ScoreStrategy {
  readonly name = 'author';

  private readonly config = {
    baseScore: 30,
    verifiedBonus: 30,
    manySkillsBonus: 15,
    someSkillsBonus: 10,
    skillThresholds: { many: 5, some: 2 },
    excellentRatingBonus: 15,
    goodRatingBonus: 10,
    okRatingBonus: 5,
    ratingThresholds: { excellent: 4.5, good: 4.0, ok: 3.5 },
    oldAccountBonus: 10,
    establishedAccountBonus: 5,
    accountAgeThresholds: { old: 365, established: 90 },
  };

  calculate(metrics: TrustScoreMetrics): number {
    let score = this.config.baseScore;

    // Verified publisher
    if (metrics.isVerifiedPublisher) {
      score += this.config.verifiedBonus;
    }

    // Number of skills (track record)
    if (metrics.authorTotalSkills >= this.config.skillThresholds.many) {
      score += this.config.manySkillsBonus;
    } else if (metrics.authorTotalSkills >= this.config.skillThresholds.some) {
      score += this.config.someSkillsBonus;
    }

    // Average rating across skills
    if (metrics.authorAvgRating >= this.config.ratingThresholds.excellent) {
      score += this.config.excellentRatingBonus;
    } else if (metrics.authorAvgRating >= this.config.ratingThresholds.good) {
      score += this.config.goodRatingBonus;
    } else if (metrics.authorAvgRating >= this.config.ratingThresholds.ok) {
      score += this.config.okRatingBonus;
    }

    // Account age (days)
    if (metrics.authorAccountAge >= this.config.accountAgeThresholds.old) {
      score += this.config.oldAccountBonus;
    } else if (metrics.authorAccountAge >= this.config.accountAgeThresholds.established) {
      score += this.config.establishedAccountBonus;
    }

    return clampScore(score);
  }
}

/**
 * Default scoring strategies for all components.
 */
export const defaultStrategies = {
  security: new SecurityScoreStrategy(),
  quality: new QualityScoreStrategy(),
  popularity: new PopularityScoreStrategy(),
  maintenance: new MaintenanceScoreStrategy(),
  author: new AuthorScoreStrategy(),
};
