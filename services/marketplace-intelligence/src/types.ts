import { z } from 'zod';

// ============================================================================
// Insight Types
// ============================================================================

export const InsightTypeSchema = z.enum([
  'MARKET_GAP',
  'TRENDING_TOPIC',
  'PRICING_OPPORTUNITY',
  'QUALITY_IMPROVEMENT',
  'COMPETITION_ALERT',
  'DEMAND_SPIKE',
  'CHURN_RISK',
  'GROWTH_OPPORTUNITY',
]);

export const InsightPrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']);

export const InsightStatusSchema = z.enum([
  'ACTIVE',
  'ACKNOWLEDGED',
  'DISMISSED',
  'EXPIRED',
  'ACTED_UPON',
]);

export const TrendDirectionSchema = z.enum(['RISING', 'STABLE', 'DECLINING']);

export const ForecastGranularitySchema = z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY']);

// ============================================================================
// Inferred Types
// ============================================================================

export type InsightType = z.infer<typeof InsightTypeSchema>;
export type InsightPriority = z.infer<typeof InsightPrioritySchema>;
export type InsightStatus = z.infer<typeof InsightStatusSchema>;
export type TrendDirection = z.infer<typeof TrendDirectionSchema>;
export type ForecastGranularity = z.infer<typeof ForecastGranularitySchema>;

// ============================================================================
// Data Models
// ============================================================================

export interface MarketInsight {
  id: string;
  insightType: InsightType;
  skillId?: string;
  categoryId?: string;
  authorId?: string;
  title: string;
  description: string;
  confidence: number;
  priority: InsightPriority;
  metrics: Record<string, unknown>;
  recommendations: string[];
  status: InsightStatus;
  createdAt: Date;
  expiresAt?: Date;
}

export interface MarketGap {
  id: string;
  category: string;
  subcategory?: string;
  description: string;
  searchVolume: number;
  requestCount: number;
  competitorCount: number;
  opportunityScore: number;
  estimatedTam?: number;
  avgPricing?: number;
  trendDirection: TrendDirection;
  trendStrength: number;
  analyzedAt: Date;
}

export interface DemandForecast {
  id: string;
  skillId?: string;
  category?: string;
  forecastDate: Date;
  granularity: ForecastGranularity;
  predictedDownloads: number;
  predictedRevenue?: number;
  confidenceLower: number;
  confidenceUpper: number;
  actualDownloads?: number;
  actualRevenue?: number;
  mapeScore?: number;
  createdAt: Date;
}

export interface PricingRecommendation {
  id: string;
  skillId: string;
  currentPrice: number;
  recommendedPrice: number;
  priceChange: number;
  elasticityScore: number;
  competitorPricing: Array<{
    skillName: string;
    price: number;
    downloads: number;
  }>;
  projectedRevenueChange: number;
  projectedVolumeChange: number;
  confidence: number;
  status: 'PENDING' | 'APPLIED' | 'DISMISSED' | 'EXPIRED';
  createdAt: Date;
  expiresAt: Date;
}

export interface CreatorDashboard {
  skillId: string;
  skillName: string;
  totalDownloads: number;
  totalRevenue: number;
  downloadsTrend: number;
  revenueTrend: number;
  ranking: {
    overall: number;
    category: number;
  };
  insights: MarketInsight[];
  forecast: DemandForecast;
  pricingRecommendation?: PricingRecommendation;
  competitors: Array<{
    skillId: string;
    name: string;
    downloads: number;
    rating: number;
    price?: number;
  }>;
}

export interface CategoryAnalytics {
  category: string;
  totalSkills: number;
  totalDownloads: number;
  totalRevenue: number;
  avgPrice: number;
  avgRating: number;
  growthRate: number;
  topSkills: Array<{
    skillId: string;
    name: string;
    downloads: number;
    rating: number;
  }>;
  marketGaps: MarketGap[];
  trends: Array<{
    keyword: string;
    volume: number;
    trend: TrendDirection;
  }>;
}

export interface SearchTrend {
  keyword: string;
  volume: number;
  trend: TrendDirection;
  relatedTerms: string[];
  convertedToSkill: boolean;
}

// ============================================================================
// Service Input Types
// ============================================================================

export interface GenerateInsightsInput {
  skillId?: string;
  authorId?: string;
  category?: string;
  insightTypes?: InsightType[];
}

export interface AnalyzeMarketGapsInput {
  category?: string;
  minOpportunityScore?: number;
  limit?: number;
}

export interface GenerateForecastInput {
  skillId?: string;
  category?: string;
  granularity: ForecastGranularity;
  horizonDays: number;
}

export interface GetPricingRecommendationInput {
  skillId: string;
  targetMargin?: number;
}

export interface GetCompetitorAnalysisInput {
  skillId: string;
  limit?: number;
}
