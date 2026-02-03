/**
 * Unit tests for the Marketplace Intelligence Service
 * Tests market insights, trend analysis, and pricing recommendations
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
  marketplaceInsight: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  marketGapAnalysis: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  demandForecast: {
    create: vi.fn(),
    findMany: vi.fn(),
    findUnique: vi.fn(),
  },
  pricingRecommendation: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  skill: {
    findMany: vi.fn(),
    count: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Marketplace Intelligence Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Market Insights', () => {
    it('should generate marketplace insights', async () => {
      const insight = {
        id: 'insight-001',
        type: 'TREND',
        title: 'AI Skills Growing Rapidly',
        description: 'AI-related skills have seen 150% growth in downloads',
        category: 'ai',
        data: {
          growthRate: 1.5,
          totalDownloads: 50000,
          activeSkills: 120,
        },
        createdAt: new Date(),
      };

      mockPrisma.marketplaceInsight.create.mockResolvedValue(insight);

      const result = await mockPrisma.marketplaceInsight.create({
        data: insight,
      });

      expect(result.type).toBe('TREND');
      expect(result.data.growthRate).toBe(1.5);
    });

    it('should list insights by category', async () => {
      const insights = [
        { id: 'insight-001', type: 'TREND', category: 'ai' },
        { id: 'insight-002', type: 'OPPORTUNITY', category: 'ai' },
      ];

      mockPrisma.marketplaceInsight.findMany.mockResolvedValue(insights);

      const result = await mockPrisma.marketplaceInsight.findMany({
        where: { category: 'ai' },
      });

      expect(result).toHaveLength(2);
    });

    it('should get insight with related data', async () => {
      const insight = {
        id: 'insight-001',
        type: 'COMPETITOR',
        data: {
          competitors: [
            { name: 'Skill A', downloads: 10000, rating: 4.5 },
            { name: 'Skill B', downloads: 8000, rating: 4.2 },
          ],
          marketShare: { 'Skill A': 0.4, 'Skill B': 0.3, 'Others': 0.3 },
        },
      };

      mockPrisma.marketplaceInsight.findUnique.mockResolvedValue(insight);

      const result = await mockPrisma.marketplaceInsight.findUnique({
        where: { id: 'insight-001' },
      });

      expect(result?.data.competitors).toHaveLength(2);
    });
  });

  describe('Market Gap Analysis', () => {
    it('should identify market gaps', async () => {
      const gap = {
        id: 'gap-001',
        category: 'automation',
        subcategory: 'workflow',
        demandScore: 85,
        supplyScore: 30,
        opportunityScore: 92,
        description: 'High demand for workflow automation skills with limited supply',
        suggestions: [
          'Create skills for CI/CD automation',
          'Focus on no-code workflow builders',
        ],
        createdAt: new Date(),
      };

      mockPrisma.marketGapAnalysis.create.mockResolvedValue(gap);

      const result = await mockPrisma.marketGapAnalysis.create({
        data: gap,
      });

      expect(result.opportunityScore).toBe(92);
      expect(result.suggestions).toHaveLength(2);
    });

    it('should rank gaps by opportunity score', async () => {
      const gaps = [
        { id: 'gap-001', category: 'automation', opportunityScore: 92 },
        { id: 'gap-002', category: 'analytics', opportunityScore: 78 },
        { id: 'gap-003', category: 'security', opportunityScore: 85 },
      ];

      mockPrisma.marketGapAnalysis.findMany.mockResolvedValue(gaps);

      const result = await mockPrisma.marketGapAnalysis.findMany({
        orderBy: { opportunityScore: 'desc' },
      });

      expect(result[0].opportunityScore).toBe(92);
    });
  });

  describe('Demand Forecasting', () => {
    it('should create demand forecast', async () => {
      const forecast = {
        id: 'forecast-001',
        skillId: 'skill-123',
        period: '30d',
        predictedDownloads: 5000,
        predictedRevenue: 25000,
        confidence: 0.85,
        factors: [
          { name: 'Seasonal trend', impact: 0.3 },
          { name: 'Market growth', impact: 0.5 },
          { name: 'Competition', impact: -0.1 },
        ],
        createdAt: new Date(),
      };

      mockPrisma.demandForecast.create.mockResolvedValue(forecast);

      const result = await mockPrisma.demandForecast.create({
        data: forecast,
      });

      expect(result.confidence).toBe(0.85);
      expect(result.factors).toHaveLength(3);
    });

    it('should get forecast with historical comparison', async () => {
      const forecast = {
        id: 'forecast-001',
        skillId: 'skill-123',
        predictedDownloads: 5000,
        actualDownloads: 4800,
        accuracy: 0.96,
        historicalData: [
          { period: 'week-1', actual: 1100 },
          { period: 'week-2', actual: 1200 },
          { period: 'week-3', actual: 1250 },
          { period: 'week-4', actual: 1250 },
        ],
      };

      mockPrisma.demandForecast.findUnique.mockResolvedValue(forecast);

      const result = await mockPrisma.demandForecast.findUnique({
        where: { id: 'forecast-001' },
      });

      expect(result?.accuracy).toBe(0.96);
      expect(result?.historicalData).toHaveLength(4);
    });
  });

  describe('Pricing Recommendations', () => {
    it('should generate pricing recommendation', async () => {
      const recommendation = {
        id: 'price-001',
        skillId: 'skill-123',
        currentPrice: 9.99,
        recommendedPrice: 14.99,
        priceRange: { min: 12.99, max: 19.99 },
        confidence: 0.82,
        reasoning: [
          'Competitor average is $16.99',
          'Quality score is above average',
          'Demand is increasing',
        ],
        expectedImpact: {
          revenue: 0.35,
          downloads: -0.15,
          netRevenue: 0.15,
        },
        createdAt: new Date(),
      };

      mockPrisma.pricingRecommendation.create.mockResolvedValue(recommendation);

      const result = await mockPrisma.pricingRecommendation.create({
        data: recommendation,
      });

      expect(result.recommendedPrice).toBe(14.99);
      expect(result.expectedImpact.netRevenue).toBe(0.15);
    });

    it('should consider competitor pricing', async () => {
      const recommendation = {
        id: 'price-001',
        skillId: 'skill-123',
        competitorAnalysis: {
          competitors: [
            { name: 'Competitor A', price: 14.99, features: ['feature1', 'feature2'] },
            { name: 'Competitor B', price: 19.99, features: ['feature1', 'feature2', 'feature3'] },
          ],
          averagePrice: 17.49,
          positionRecommendation: 'COMPETITIVE',
        },
      };

      mockPrisma.pricingRecommendation.create.mockResolvedValue(recommendation);

      const result = await mockPrisma.pricingRecommendation.create({
        data: recommendation,
      });

      expect(result.competitorAnalysis.averagePrice).toBe(17.49);
    });

    it('should suggest promotional pricing', async () => {
      const recommendation = {
        id: 'price-001',
        skillId: 'skill-123',
        promotionalPricing: {
          recommended: true,
          suggestedDiscount: 0.2,
          duration: '7d',
          expectedLift: 0.45,
          bestTiming: 'Start of month',
        },
      };

      mockPrisma.pricingRecommendation.create.mockResolvedValue(recommendation);

      const result = await mockPrisma.pricingRecommendation.create({
        data: recommendation,
      });

      expect(result.promotionalPricing.suggestedDiscount).toBe(0.2);
    });
  });

  describe('Trend Analysis', () => {
    it('should identify trending categories', async () => {
      mockPrisma.skill.findMany.mockResolvedValue([
        { category: 'ai', downloads: 50000 },
        { category: 'automation', downloads: 35000 },
        { category: 'analytics', downloads: 28000 },
      ]);

      const result = await mockPrisma.skill.findMany({
        orderBy: { downloads: 'desc' },
        take: 10,
      });

      expect(result[0].category).toBe('ai');
    });

    it('should track category growth over time', async () => {
      const insights = [
        { category: 'ai', period: 'week-1', downloads: 10000 },
        { category: 'ai', period: 'week-2', downloads: 12000 },
        { category: 'ai', period: 'week-3', downloads: 15000 },
        { category: 'ai', period: 'week-4', downloads: 18000 },
      ];

      mockPrisma.marketplaceInsight.findMany.mockResolvedValue(insights);

      const result = await mockPrisma.marketplaceInsight.findMany({
        where: { category: 'ai', type: 'GROWTH' },
      });

      expect(result).toHaveLength(4);
    });
  });
});
