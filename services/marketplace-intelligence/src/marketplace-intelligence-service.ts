import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import {
  MarketInsight,
  MarketGap,
  DemandForecast,
  PricingRecommendation,
  CreatorDashboard,
  CategoryAnalytics,
  SearchTrend,
  InsightType,
  InsightPriority,
  TrendDirection,
  ForecastGranularity,
  GenerateInsightsInput,
  AnalyzeMarketGapsInput,
  GenerateForecastInput,
  GetPricingRecommendationInput,
  GetCompetitorAnalysisInput,
} from './types';

const logger = createChildLogger('marketplace-intelligence-service');

export class MarketplaceIntelligenceService {
  // ============================================================================
  // Insights Generation
  // ============================================================================

  async generateInsights(input: GenerateInsightsInput): Promise<MarketInsight[]> {
    const insights: MarketInsight[] = [];

    if (input.skillId) {
      // Generate skill-specific insights
      const skillInsights = await this.generateSkillInsights(input.skillId, input.insightTypes);
      insights.push(...skillInsights);
    }

    if (input.authorId) {
      // Generate author-specific insights
      const authorInsights = await this.generateAuthorInsights(input.authorId, input.insightTypes);
      insights.push(...authorInsights);
    }

    if (input.category) {
      // Generate category insights
      const categoryInsights = await this.generateCategoryInsights(input.category, input.insightTypes);
      insights.push(...categoryInsights);
    }

    // Store insights in database
    for (const insight of insights) {
      await prisma.marketplaceInsight.create({
        data: {
          insightType: insight.insightType,
          skillId: insight.skillId,
          authorId: insight.authorId,
          categoryId: insight.categoryId,
          title: insight.title,
          description: insight.description,
          confidence: new Prisma.Decimal(insight.confidence),
          priority: insight.priority,
          metrics: insight.metrics as Prisma.JsonObject,
          recommendations: insight.recommendations,
          expiresAt: insight.expiresAt,
        },
      });
    }

    logger.info({ count: insights.length }, 'Generated marketplace insights');

    return insights;
  }

  async getInsights(options: {
    skillId?: string;
    authorId?: string;
    category?: string;
    status?: string;
    limit?: number;
  } = {}): Promise<MarketInsight[]> {
    const { skillId, authorId, category, status = 'ACTIVE', limit = 20 } = options;

    const where: Prisma.MarketplaceInsightWhereInput = {};
    if (skillId) where.skillId = skillId;
    if (authorId) where.authorId = authorId;
    if (category) where.categoryId = category;
    if (status) where.status = status as Prisma.EnumInsightStatusFilter;

    const insights = await prisma.marketplaceInsight.findMany({
      where,
      take: limit,
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
    });

    return insights.map(i => ({
      id: i.id,
      insightType: i.insightType as InsightType,
      skillId: i.skillId || undefined,
      categoryId: i.categoryId || undefined,
      authorId: i.authorId || undefined,
      title: i.title,
      description: i.description,
      confidence: Number(i.confidence),
      priority: i.priority as InsightPriority,
      metrics: i.metrics as Record<string, unknown>,
      recommendations: i.recommendations as string[],
      status: i.status as MarketInsight['status'],
      createdAt: i.createdAt,
      expiresAt: i.expiresAt || undefined,
    }));
  }

  async acknowledgeInsight(insightId: string): Promise<void> {
    await prisma.marketplaceInsight.update({
      where: { id: insightId },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
      },
    });
  }

  async dismissInsight(insightId: string): Promise<void> {
    await prisma.marketplaceInsight.update({
      where: { id: insightId },
      data: {
        status: 'DISMISSED',
        dismissedAt: new Date(),
      },
    });
  }

  // ============================================================================
  // Market Gap Analysis
  // ============================================================================

  async analyzeMarketGaps(input: AnalyzeMarketGapsInput): Promise<MarketGap[]> {
    const { category, minOpportunityScore = 50, limit = 20 } = input;

    // Get existing gaps from database
    const where: Prisma.MarketGapAnalysisWhereInput = {
      opportunityScore: { gte: minOpportunityScore },
    };
    if (category) {
      where.category = category;
    }

    const gaps = await prisma.marketGapAnalysis.findMany({
      where,
      take: limit,
      orderBy: { opportunityScore: 'desc' },
    });

    return gaps.map(g => ({
      id: g.id,
      category: g.category,
      subcategory: g.subcategory || undefined,
      description: g.description,
      searchVolume: g.searchVolume,
      requestCount: g.requestCount,
      competitorCount: g.competitorCount,
      opportunityScore: g.opportunityScore,
      estimatedTam: g.estimatedTam ? Number(g.estimatedTam) : undefined,
      avgPricing: g.avgPricing ? Number(g.avgPricing) : undefined,
      trendDirection: g.trendDirection as TrendDirection,
      trendStrength: Number(g.trendStrength),
      analyzedAt: g.analyzedAt,
    }));
  }

  async refreshMarketGapAnalysis(): Promise<{ analyzed: number }> {
    // Analyze search trends that don't have matching skills
    const searchTrends = await this.getUnmetSearchDemand();
    
    let analyzed = 0;
    for (const trend of searchTrends) {
      const opportunityScore = this.calculateOpportunityScore(trend);
      
      await prisma.marketGapAnalysis.upsert({
        where: {
          category_subcategory: {
            category: trend.category,
            subcategory: trend.subcategory || '',
          },
        },
        create: {
          category: trend.category,
          subcategory: trend.subcategory,
          description: trend.description,
          searchVolume: trend.searchVolume,
          requestCount: trend.requestCount,
          competitorCount: trend.competitorCount,
          opportunityScore,
          trendDirection: trend.trendDirection,
          trendStrength: new Prisma.Decimal(trend.trendStrength),
        },
        update: {
          searchVolume: trend.searchVolume,
          requestCount: trend.requestCount,
          competitorCount: trend.competitorCount,
          opportunityScore,
          trendDirection: trend.trendDirection,
          trendStrength: new Prisma.Decimal(trend.trendStrength),
          analyzedAt: new Date(),
        },
      });
      analyzed++;
    }

    logger.info({ analyzed }, 'Market gap analysis refreshed');
    return { analyzed };
  }

  // ============================================================================
  // Demand Forecasting
  // ============================================================================

  async generateForecast(input: GenerateForecastInput): Promise<DemandForecast[]> {
    const { skillId, category, granularity, horizonDays } = input;
    const forecasts: DemandForecast[] = [];

    // Get historical data
    const historicalData = await this.getHistoricalData(skillId, category, granularity);
    
    if (historicalData.length < 7) {
      logger.warn({ skillId, category }, 'Insufficient historical data for forecast');
      return [];
    }

    // Simple moving average forecast (in production, use proper ML models)
    const periods = this.calculatePeriods(granularity, horizonDays);
    
    for (let i = 0; i < periods; i++) {
      const forecastDate = this.calculateForecastDate(granularity, i);
      const { predicted, lower, upper } = this.simpleMovingAverageForecast(
        historicalData.map(d => d.downloads),
        i + 1
      );

      const forecast: DemandForecast = {
        id: `forecast-${skillId || category}-${forecastDate.toISOString()}`,
        skillId,
        category,
        forecastDate,
        granularity,
        predictedDownloads: Math.round(predicted),
        confidenceLower: Math.round(lower),
        confidenceUpper: Math.round(upper),
        createdAt: new Date(),
      };

      forecasts.push(forecast);

      // Store forecast
      await prisma.demandForecast.create({
        data: {
          skillId,
          category,
          forecastDate,
          granularity,
          predictedDownloads: forecast.predictedDownloads,
          confidenceLower: forecast.confidenceLower,
          confidenceUpper: forecast.confidenceUpper,
          modelVersion: 'sma-v1',
        },
      });
    }

    logger.info({ skillId, category, periods }, 'Demand forecast generated');
    return forecasts;
  }

  async getForecast(skillId: string, granularity: ForecastGranularity): Promise<DemandForecast[]> {
    const forecasts = await prisma.demandForecast.findMany({
      where: {
        skillId,
        granularity,
        forecastDate: { gte: new Date() },
      },
      orderBy: { forecastDate: 'asc' },
    });

    return forecasts.map(f => ({
      id: f.id,
      skillId: f.skillId || undefined,
      category: f.category || undefined,
      forecastDate: f.forecastDate,
      granularity: f.granularity as ForecastGranularity,
      predictedDownloads: f.predictedDownloads,
      predictedRevenue: f.predictedRevenue ? Number(f.predictedRevenue) : undefined,
      confidenceLower: f.confidenceLower,
      confidenceUpper: f.confidenceUpper,
      actualDownloads: f.actualDownloads || undefined,
      actualRevenue: f.actualRevenue ? Number(f.actualRevenue) : undefined,
      mapeScore: f.mapeScore ? Number(f.mapeScore) : undefined,
      createdAt: f.createdAt,
    }));
  }

  // ============================================================================
  // Pricing Recommendations
  // ============================================================================

  async getPricingRecommendation(input: GetPricingRecommendationInput): Promise<PricingRecommendation> {
    const skill = await prisma.skill.findUnique({
      where: { id: input.skillId },
      select: {
        id: true,
        name: true,
        category: true,
        pricing: true,
        downloadCount: true,
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    const currentPrice = skill.pricing ? Number(skill.pricing) : 0;
    
    // Get competitor pricing
    const competitors = await prisma.skill.findMany({
      where: {
        category: skill.category,
        id: { not: skill.id },
        pricing: { not: null },
      },
      select: {
        name: true,
        pricing: true,
        downloadCount: true,
      },
      orderBy: { downloadCount: 'desc' },
      take: 10,
    });

    const competitorPricing = competitors.map(c => ({
      skillName: c.name,
      price: Number(c.pricing),
      downloads: c.downloadCount,
    }));

    // Calculate optimal price using price elasticity estimation
    const avgCompetitorPrice = competitorPricing.length > 0
      ? competitorPricing.reduce((sum, c) => sum + c.price, 0) / competitorPricing.length
      : currentPrice;

    const elasticity = this.estimatePriceElasticity(skill.downloadCount, currentPrice, competitorPricing);
    const recommendedPrice = this.calculateOptimalPrice(currentPrice, avgCompetitorPrice, elasticity);
    
    const priceChange = currentPrice > 0 
      ? ((recommendedPrice - currentPrice) / currentPrice) * 100 
      : 0;

    const recommendation: PricingRecommendation = {
      id: `pricing-${input.skillId}`,
      skillId: input.skillId,
      currentPrice,
      recommendedPrice,
      priceChange,
      elasticityScore: elasticity,
      competitorPricing,
      projectedRevenueChange: this.projectRevenueChange(priceChange, elasticity),
      projectedVolumeChange: this.projectVolumeChange(priceChange, elasticity),
      confidence: this.calculatePricingConfidence(competitorPricing.length, skill.downloadCount),
      status: 'PENDING',
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
    };

    // Store recommendation
    await prisma.pricingRecommendation.create({
      data: {
        skillId: input.skillId,
        currentPrice: new Prisma.Decimal(currentPrice),
        recommendedPrice: new Prisma.Decimal(recommendedPrice),
        priceChange: new Prisma.Decimal(priceChange),
        elasticityScore: new Prisma.Decimal(elasticity),
        competitorPricing: competitorPricing as unknown as Prisma.JsonArray,
        projectedRevenueChange: new Prisma.Decimal(recommendation.projectedRevenueChange),
        projectedVolumeChange: new Prisma.Decimal(recommendation.projectedVolumeChange),
        confidence: new Prisma.Decimal(recommendation.confidence),
        expiresAt: recommendation.expiresAt,
      },
    });

    logger.info({ skillId: input.skillId, currentPrice, recommendedPrice }, 'Pricing recommendation generated');

    return recommendation;
  }

  async applyPricingRecommendation(recommendationId: string): Promise<void> {
    const recommendation = await prisma.pricingRecommendation.findUnique({
      where: { id: recommendationId },
    });

    if (!recommendation) {
      throw Errors.notFound('Recommendation not found');
    }

    await prisma.skill.update({
      where: { id: recommendation.skillId },
      data: { pricing: recommendation.recommendedPrice },
    });

    await prisma.pricingRecommendation.update({
      where: { id: recommendationId },
      data: {
        status: 'APPLIED',
        appliedAt: new Date(),
      },
    });

    logger.info({ recommendationId, skillId: recommendation.skillId }, 'Pricing recommendation applied');
  }

  // ============================================================================
  // Creator Dashboard
  // ============================================================================

  async getCreatorDashboard(skillId: string, userId: string): Promise<CreatorDashboard> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        author: { select: { id: true } },
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    if (skill.author.id !== userId) {
      throw Errors.forbidden('You do not have access to this dashboard');
    }

    // Get download trends
    const downloadStats = await this.getDownloadTrends(skillId);
    
    // Get revenue trends
    const revenueStats = await this.getRevenueTrends(skillId);
    
    // Get insights
    const insights = await this.getInsights({ skillId, limit: 5 });
    
    // Get forecast
    const forecasts = await this.getForecast(skillId, 'WEEKLY');
    
    // Get competitors
    const competitors = await this.getCompetitors({ skillId, limit: 5 });
    
    // Get ranking
    const ranking = await this.getSkillRanking(skillId);

    // Get pricing recommendation if applicable
    let pricingRecommendation: PricingRecommendation | undefined;
    if (skill.pricing) {
      const recommendations = await prisma.pricingRecommendation.findFirst({
        where: {
          skillId,
          status: 'PENDING',
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      });
      
      if (recommendations) {
        pricingRecommendation = {
          id: recommendations.id,
          skillId: recommendations.skillId,
          currentPrice: Number(recommendations.currentPrice),
          recommendedPrice: Number(recommendations.recommendedPrice),
          priceChange: Number(recommendations.priceChange),
          elasticityScore: Number(recommendations.elasticityScore),
          competitorPricing: recommendations.competitorPricing as PricingRecommendation['competitorPricing'],
          projectedRevenueChange: Number(recommendations.projectedRevenueChange),
          projectedVolumeChange: Number(recommendations.projectedVolumeChange),
          confidence: Number(recommendations.confidence),
          status: recommendations.status as PricingRecommendation['status'],
          createdAt: recommendations.createdAt,
          expiresAt: recommendations.expiresAt,
        };
      }
    }

    return {
      skillId,
      skillName: skill.name,
      totalDownloads: downloadStats.total,
      totalRevenue: revenueStats.total,
      downloadsTrend: downloadStats.trend,
      revenueTrend: revenueStats.trend,
      ranking,
      insights,
      forecast: forecasts[0] || {
        id: 'none',
        forecastDate: new Date(),
        granularity: 'WEEKLY',
        predictedDownloads: 0,
        confidenceLower: 0,
        confidenceUpper: 0,
        createdAt: new Date(),
      },
      pricingRecommendation,
      competitors,
    };
  }

  // ============================================================================
  // Category Analytics
  // ============================================================================

  async getCategoryAnalytics(category: string): Promise<CategoryAnalytics> {
    // Get category stats
    const stats = await prisma.skill.aggregate({
      where: { category: category as Prisma.EnumSkillCategoryFilter },
      _count: true,
      _sum: { downloadCount: true },
      _avg: { pricing: true, ratingAvg: true },
    });

    // Get top skills
    const topSkills = await prisma.skill.findMany({
      where: { category: category as Prisma.EnumSkillCategoryFilter },
      select: {
        id: true,
        name: true,
        downloadCount: true,
        ratingAvg: true,
      },
      orderBy: { downloadCount: 'desc' },
      take: 10,
    });

    // Get market gaps
    const marketGaps = await this.analyzeMarketGaps({ category, limit: 5 });

    // Calculate growth rate (simplified)
    const growthRate = await this.calculateCategoryGrowthRate(category);

    // Get trends
    const trends = await this.getCategoryTrends(category);

    return {
      category,
      totalSkills: stats._count,
      totalDownloads: stats._sum.downloadCount || 0,
      totalRevenue: 0, // Would need purchases data
      avgPrice: Number(stats._avg.pricing) || 0,
      avgRating: Number(stats._avg.ratingAvg) || 0,
      growthRate,
      topSkills: topSkills.map(s => ({
        skillId: s.id,
        name: s.name,
        downloads: s.downloadCount,
        rating: Number(s.ratingAvg) || 0,
      })),
      marketGaps,
      trends,
    };
  }

  // ============================================================================
  // Search Trends
  // ============================================================================

  async getSearchTrends(options: {
    limit?: number;
    category?: string;
    minVolume?: number;
  } = {}): Promise<SearchTrend[]> {
    const { limit = 20, minVolume = 10 } = options;

    // In production, this would query a search analytics system
    // For now, return simulated trends based on category data
    const categories = await prisma.skill.groupBy({
      by: ['category'],
      _count: true,
      orderBy: { _count: { category: 'desc' } },
      take: limit,
    });

    return categories.map(c => ({
      keyword: c.category.toLowerCase().replace('_', ' '),
      volume: c._count * 10, // Simulated
      trend: 'RISING' as TrendDirection,
      relatedTerms: [],
      convertedToSkill: true,
    }));
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private async generateSkillInsights(skillId: string, types?: InsightType[]): Promise<MarketInsight[]> {
    const insights: MarketInsight[] = [];
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: { trustScore: true },
    });

    if (!skill) return insights;

    // Quality improvement insight
    if (!types || types.includes('QUALITY_IMPROVEMENT')) {
      if (skill.trustScore && skill.trustScore.overallScore < 70) {
        insights.push({
          id: `quality-${skillId}`,
          insightType: 'QUALITY_IMPROVEMENT',
          skillId,
          title: 'Quality Score Below Average',
          description: `Your skill has a trust score of ${skill.trustScore.overallScore}/100. Improving documentation and adding tests could boost this.`,
          confidence: 0.85,
          priority: 'MEDIUM',
          metrics: { currentScore: skill.trustScore.overallScore },
          recommendations: [
            'Add comprehensive documentation',
            'Include unit tests',
            'Address security scan warnings',
          ],
          status: 'ACTIVE',
          createdAt: new Date(),
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        });
      }
    }

    // Growth opportunity insight
    if (!types || types.includes('GROWTH_OPPORTUNITY')) {
      const categoryAvg = await this.getCategoryAverageDownloads(skill.category);
      if (skill.downloadCount < categoryAvg * 0.5) {
        insights.push({
          id: `growth-${skillId}`,
          insightType: 'GROWTH_OPPORTUNITY',
          skillId,
          title: 'Growth Potential Identified',
          description: `Your skill has ${skill.downloadCount} downloads, which is below the category average of ${categoryAvg}. Consider marketing initiatives.`,
          confidence: 0.75,
          priority: 'HIGH',
          metrics: { downloads: skill.downloadCount, categoryAvg },
          recommendations: [
            'Share on developer communities',
            'Create tutorial content',
            'Engage with GitHub Copilot community',
          ],
          status: 'ACTIVE',
          createdAt: new Date(),
        });
      }
    }

    return insights;
  }

  private async generateAuthorInsights(authorId: string, types?: InsightType[]): Promise<MarketInsight[]> {
    const insights: MarketInsight[] = [];

    const skills = await prisma.skill.findMany({
      where: { authorId },
      select: { id: true, downloadCount: true, ratingAvg: true },
    });

    if (skills.length === 0) return insights;

    // Churn risk for low-activity authors
    if (!types || types.includes('CHURN_RISK')) {
      const totalDownloads = skills.reduce((sum, s) => sum + s.downloadCount, 0);
      if (totalDownloads < 100 && skills.length > 0) {
        insights.push({
          id: `churn-${authorId}`,
          insightType: 'CHURN_RISK',
          authorId,
          title: 'Low Engagement Alert',
          description: 'Your skills have low overall engagement. Consider updating or promoting them.',
          confidence: 0.7,
          priority: 'MEDIUM',
          metrics: { totalDownloads, skillCount: skills.length },
          recommendations: [
            'Update skill descriptions with better keywords',
            'Add example use cases',
            'Consider consolidating or archiving unused skills',
          ],
          status: 'ACTIVE',
          createdAt: new Date(),
        });
      }
    }

    return insights;
  }

  private async generateCategoryInsights(category: string, types?: InsightType[]): Promise<MarketInsight[]> {
    const insights: MarketInsight[] = [];

    // Trending topic insight
    if (!types || types.includes('TRENDING_TOPIC')) {
      const growth = await this.calculateCategoryGrowthRate(category);
      if (growth > 20) {
        insights.push({
          id: `trending-${category}`,
          insightType: 'TRENDING_TOPIC',
          categoryId: category,
          title: `${category} Category is Trending`,
          description: `The ${category} category is growing at ${growth.toFixed(1)}% month-over-month.`,
          confidence: 0.8,
          priority: 'HIGH',
          metrics: { growthRate: growth },
          recommendations: [
            'Consider building skills in this category',
            'Monitor competitor activity',
          ],
          status: 'ACTIVE',
          createdAt: new Date(),
        });
      }
    }

    return insights;
  }

  private async getUnmetSearchDemand(): Promise<Array<{
    category: string;
    subcategory?: string;
    description: string;
    searchVolume: number;
    requestCount: number;
    competitorCount: number;
    trendDirection: TrendDirection;
    trendStrength: number;
  }>> {
    // In production, this would analyze search logs and feature requests
    // For now, return simulated data
    return [
      {
        category: 'INTEGRATIONS',
        subcategory: 'Database',
        description: 'MongoDB integration skill',
        searchVolume: 150,
        requestCount: 25,
        competitorCount: 2,
        trendDirection: 'RISING',
        trendStrength: 0.75,
      },
    ];
  }

  private calculateOpportunityScore(trend: {
    searchVolume: number;
    requestCount: number;
    competitorCount: number;
    trendStrength: number;
  }): number {
    const demandScore = Math.min(trend.searchVolume / 10, 40);
    const requestScore = Math.min(trend.requestCount * 2, 30);
    const competitionBonus = Math.max(20 - trend.competitorCount * 5, 0);
    const trendBonus = trend.trendStrength * 10;

    return Math.round(demandScore + requestScore + competitionBonus + trendBonus);
  }

  private async getHistoricalData(
    skillId: string | undefined,
    category: string | undefined,
    granularity: ForecastGranularity
  ): Promise<Array<{ date: Date; downloads: number }>> {
    // Get historical analytics
    const period = granularity === 'DAILY' ? 'DAILY' : 
                   granularity === 'WEEKLY' ? 'WEEKLY' : 'MONTHLY';

    const where: Prisma.SkillAnalyticsWhereInput = { period };
    if (skillId) where.skillId = skillId;

    const analytics = await prisma.skillAnalytics.findMany({
      where,
      select: { periodStart: true, downloads: true },
      orderBy: { periodStart: 'asc' },
      take: 90,
    });

    return analytics.map(a => ({
      date: a.periodStart,
      downloads: a.downloads,
    }));
  }

  private calculatePeriods(granularity: ForecastGranularity, horizonDays: number): number {
    switch (granularity) {
      case 'DAILY': return horizonDays;
      case 'WEEKLY': return Math.ceil(horizonDays / 7);
      case 'MONTHLY': return Math.ceil(horizonDays / 30);
      case 'QUARTERLY': return Math.ceil(horizonDays / 90);
    }
  }

  private calculateForecastDate(granularity: ForecastGranularity, periodsAhead: number): Date {
    const date = new Date();
    switch (granularity) {
      case 'DAILY':
        date.setDate(date.getDate() + periodsAhead);
        break;
      case 'WEEKLY':
        date.setDate(date.getDate() + periodsAhead * 7);
        break;
      case 'MONTHLY':
        date.setMonth(date.getMonth() + periodsAhead);
        break;
      case 'QUARTERLY':
        date.setMonth(date.getMonth() + periodsAhead * 3);
        break;
    }
    return date;
  }

  private simpleMovingAverageForecast(
    data: number[],
    periodsAhead: number
  ): { predicted: number; lower: number; upper: number } {
    if (data.length < 3) {
      return { predicted: 0, lower: 0, upper: 0 };
    }

    const windowSize = Math.min(7, data.length);
    const recentData = data.slice(-windowSize);
    const avg = recentData.reduce((sum, v) => sum + v, 0) / recentData.length;
    
    // Simple variance estimation
    const variance = recentData.reduce((sum, v) => sum + Math.pow(v - avg, 2), 0) / recentData.length;
    const std = Math.sqrt(variance);

    // Decay forecast accuracy with time
    const decay = Math.pow(0.95, periodsAhead);
    
    return {
      predicted: avg * decay,
      lower: Math.max(0, (avg - 1.96 * std) * decay),
      upper: (avg + 1.96 * std) * decay,
    };
  }

  private estimatePriceElasticity(
    downloads: number,
    price: number,
    competitors: Array<{ price: number; downloads: number }>
  ): number {
    if (competitors.length < 2) return 1.0;

    // Simple elasticity estimation based on competitor data
    const priceDownloadPairs = competitors
      .filter(c => c.price > 0)
      .map(c => ({ price: c.price, downloads: c.downloads }));

    if (priceDownloadPairs.length < 2) return 1.0;

    // Calculate correlation (simplified)
    const avgPrice = priceDownloadPairs.reduce((s, p) => s + p.price, 0) / priceDownloadPairs.length;
    const avgDownloads = priceDownloadPairs.reduce((s, p) => s + p.downloads, 0) / priceDownloadPairs.length;

    // Return estimated elasticity (typically negative, but we return absolute value)
    return Math.min(2.0, Math.max(0.5, 1.0 + (avgPrice - price) / avgPrice));
  }

  private calculateOptimalPrice(
    currentPrice: number,
    avgCompetitorPrice: number,
    elasticity: number
  ): number {
    if (currentPrice === 0) return avgCompetitorPrice;

    // Simple optimization: adjust towards competitor average based on elasticity
    const adjustment = (avgCompetitorPrice - currentPrice) * 0.3;
    const optimalPrice = currentPrice + adjustment / elasticity;

    // Round to nearest $0.99
    return Math.round(optimalPrice) - 0.01;
  }

  private projectRevenueChange(priceChange: number, elasticity: number): number {
    // Revenue change = price change - volume change
    const volumeChange = -priceChange * elasticity;
    return priceChange + volumeChange;
  }

  private projectVolumeChange(priceChange: number, elasticity: number): number {
    return -priceChange * elasticity;
  }

  private calculatePricingConfidence(competitorCount: number, downloads: number): number {
    const competitorScore = Math.min(competitorCount / 5, 1) * 0.5;
    const downloadScore = Math.min(downloads / 1000, 1) * 0.5;
    return competitorScore + downloadScore;
  }

  private async getDownloadTrends(skillId: string): Promise<{ total: number; trend: number }> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      select: { downloadCount: true },
    });

    return {
      total: skill?.downloadCount || 0,
      trend: 5.0, // Placeholder - would calculate from historical data
    };
  }

  private async getRevenueTrends(skillId: string): Promise<{ total: number; trend: number }> {
    const purchases = await prisma.purchase.aggregate({
      where: { skillId, status: 'ACTIVE' },
      _sum: { creatorEarnings: true },
    });

    return {
      total: Number(purchases._sum.creatorEarnings) || 0,
      trend: 3.0, // Placeholder
    };
  }

  private async getCompetitors(input: GetCompetitorAnalysisInput): Promise<CreatorDashboard['competitors']> {
    const skill = await prisma.skill.findUnique({
      where: { id: input.skillId },
      select: { category: true, keywords: true },
    });

    if (!skill) return [];

    const competitors = await prisma.skill.findMany({
      where: {
        category: skill.category,
        id: { not: input.skillId },
      },
      select: {
        id: true,
        name: true,
        downloadCount: true,
        ratingAvg: true,
        pricing: true,
      },
      orderBy: { downloadCount: 'desc' },
      take: input.limit || 5,
    });

    return competitors.map(c => ({
      skillId: c.id,
      name: c.name,
      downloads: c.downloadCount,
      rating: Number(c.ratingAvg) || 0,
      price: c.pricing ? Number(c.pricing) : undefined,
    }));
  }

  private async getSkillRanking(skillId: string): Promise<{ overall: number; category: number }> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      select: { category: true, downloadCount: true },
    });

    if (!skill) return { overall: 0, category: 0 };

    // Overall ranking
    const overallRank = await prisma.skill.count({
      where: { downloadCount: { gt: skill.downloadCount } },
    });

    // Category ranking
    const categoryRank = await prisma.skill.count({
      where: {
        category: skill.category,
        downloadCount: { gt: skill.downloadCount },
      },
    });

    return {
      overall: overallRank + 1,
      category: categoryRank + 1,
    };
  }

  private async getCategoryAverageDownloads(category: Prisma.EnumSkillCategoryFilter): Promise<number> {
    const result = await prisma.skill.aggregate({
      where: { category },
      _avg: { downloadCount: true },
    });
    return result._avg.downloadCount || 0;
  }

  private async calculateCategoryGrowthRate(category: string): Promise<number> {
    // Simplified growth calculation
    // In production, compare month-over-month download totals
    return 10 + Math.random() * 20; // Placeholder
  }

  private async getCategoryTrends(category: string): Promise<CategoryAnalytics['trends']> {
    // In production, analyze search and usage patterns
    return [
      { keyword: category.toLowerCase(), volume: 100, trend: 'RISING' },
    ];
  }
}

export const marketplaceIntelligenceService = new MarketplaceIntelligenceService();
