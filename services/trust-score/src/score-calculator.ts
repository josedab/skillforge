import type {
  TrustScoreComponents,
  TrustScoreMetrics,
} from './types';
import {
  ScoreStrategy,
  defaultStrategies,
} from './strategies';

// Re-export strategy classes for consumers who want to customize
export {
  SecurityScoreStrategy,
  QualityScoreStrategy,
  PopularityScoreStrategy,
  MaintenanceScoreStrategy,
  AuthorScoreStrategy,
} from './strategies';

export interface ScoreWeights {
  security: number;
  quality: number;
  popularity: number;
  maintenance: number;
  author: number;
}

const DEFAULT_WEIGHTS: ScoreWeights = {
  security: 0.30,
  quality: 0.20,
  popularity: 0.20,
  maintenance: 0.15,
  author: 0.15,
};

export interface ScoreCalculatorOptions {
  weights?: Partial<ScoreWeights>;
  strategies?: {
    security?: ScoreStrategy;
    quality?: ScoreStrategy;
    popularity?: ScoreStrategy;
    maintenance?: ScoreStrategy;
    author?: ScoreStrategy;
  };
}

/**
 * Calculates trust scores using configurable strategies.
 * Supports custom weights and pluggable scoring algorithms.
 */
export class ScoreCalculator {
  private readonly weights: ScoreWeights;
  private readonly strategies: {
    security: ScoreStrategy;
    quality: ScoreStrategy;
    popularity: ScoreStrategy;
    maintenance: ScoreStrategy;
    author: ScoreStrategy;
  };

  constructor(options: ScoreCalculatorOptions = {}) {
    this.weights = { ...DEFAULT_WEIGHTS, ...options.weights };
    this.strategies = {
      security: options.strategies?.security ?? defaultStrategies.security,
      quality: options.strategies?.quality ?? defaultStrategies.quality,
      popularity: options.strategies?.popularity ?? defaultStrategies.popularity,
      maintenance: options.strategies?.maintenance ?? defaultStrategies.maintenance,
      author: options.strategies?.author ?? defaultStrategies.author,
    };
  }

  calculateOverallScore(components: TrustScoreComponents): number {
    const weighted =
      components.securityScore * this.weights.security +
      components.qualityScore * this.weights.quality +
      components.popularityScore * this.weights.popularity +
      components.maintenanceScore * this.weights.maintenance +
      components.authorScore * this.weights.author;

    return Math.round(Math.max(0, Math.min(100, weighted)));
  }

  calculateComponentScores(metrics: TrustScoreMetrics): TrustScoreComponents {
    return {
      securityScore: this.strategies.security.calculate(metrics),
      qualityScore: this.strategies.quality.calculate(metrics),
      popularityScore: this.strategies.popularity.calculate(metrics),
      maintenanceScore: this.strategies.maintenance.calculate(metrics),
      authorScore: this.strategies.author.calculate(metrics),
    };
  }

  /**
   * Get the current weights for scoring.
   */
  getWeights(): ScoreWeights {
    return { ...this.weights };
  }

  /**
   * Create a new calculator with custom weights.
   */
  withWeights(weights: Partial<ScoreWeights>): ScoreCalculator {
    return new ScoreCalculator({
      weights: { ...this.weights, ...weights },
      strategies: this.strategies,
    });
  }

  /**
   * Create a new calculator with a custom strategy.
   */
  withStrategy(component: keyof typeof this.strategies, strategy: ScoreStrategy): ScoreCalculator {
    return new ScoreCalculator({
      weights: this.weights,
      strategies: { ...this.strategies, [component]: strategy },
    });
  }
}

export const scoreCalculator = new ScoreCalculator();
