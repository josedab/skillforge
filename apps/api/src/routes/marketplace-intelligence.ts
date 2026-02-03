import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { marketplaceIntelligenceService } from '@skillforge/marketplace-intelligence';
import { authenticate, optionalAuth } from '../middleware/auth';

// Validation schemas
const insightsQuerySchema = z.object({
  category: z.string().optional(),
  period: z.enum(['7d', '30d', '90d', '1y']).default('30d'),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const marketGapsQuerySchema = z.object({
  categories: z.string().optional(),
  minDemandScore: z.coerce.number().min(0).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const demandForecastQuerySchema = z.object({
  skillId: z.string().optional(),
  category: z.string().optional(),
  horizon: z.coerce.number().int().min(7).max(365).default(30),
});

const pricingQuerySchema = z.object({
  skillId: z.string(),
  targetMargin: z.coerce.number().min(0).max(100).optional(),
  competitorAnalysis: z.coerce.boolean().default(true),
});

export async function marketplaceIntelligenceRoutes(app: FastifyInstance): Promise<void> {
  // Get marketplace insights
  app.get('/insights', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get marketplace insights and trends',
      tags: ['Marketplace Intelligence'],
      querystring: {
        type: 'object',
        properties: {
          category: { type: 'string' },
          period: { type: 'string', enum: ['7d', '30d', '90d', '1y'] },
          limit: { type: 'integer', default: 20 },
        },
      },
    },
  }, async (request) => {
    const query = insightsQuerySchema.parse(request.query);

    return marketplaceIntelligenceService.getInsights({
      category: query.category,
      period: query.period,
      limit: query.limit,
    });
  });

  // Get trending skills
  app.get('/trending', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get trending skills',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const query = z.object({
      period: z.enum(['24h', '7d', '30d']).default('7d'),
      category: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(50).default(10),
    }).parse(request.query);

    return marketplaceIntelligenceService.getTrendingSkills(query);
  });

  // Get market gaps analysis
  app.get('/gaps', {
    preHandler: authenticate,
    schema: {
      description: 'Analyze market gaps and opportunities',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const query = marketGapsQuerySchema.parse(request.query);
    const categories = query.categories?.split(',');

    return marketplaceIntelligenceService.analyzeMarketGaps({
      categories,
      minDemandScore: query.minDemandScore,
      limit: query.limit,
    });
  });

  // Get demand forecast
  app.get('/forecast', {
    preHandler: authenticate,
    schema: {
      description: 'Get demand forecast for skills or categories',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const query = demandForecastQuerySchema.parse(request.query);

    return marketplaceIntelligenceService.forecastDemand({
      skillId: query.skillId,
      category: query.category,
      horizonDays: query.horizon,
    });
  });

  // Get pricing recommendations
  app.get('/pricing', {
    preHandler: authenticate,
    schema: {
      description: 'Get pricing recommendations for a skill',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const query = pricingQuerySchema.parse(request.query);

    return marketplaceIntelligenceService.getPricingRecommendation({
      skillId: query.skillId,
      targetMargin: query.targetMargin,
      includeCompetitorAnalysis: query.competitorAnalysis,
    });
  });

  // Get competitor analysis
  app.get('/competitors/:skillId', {
    preHandler: authenticate,
    schema: {
      description: 'Get competitor analysis for a skill',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const query = z.object({
      limit: z.coerce.number().int().min(1).max(20).default(5),
    }).parse(request.query);

    return marketplaceIntelligenceService.getCompetitorAnalysis(skillId, query.limit);
  });

  // Get category health
  app.get('/categories/:category/health', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get health metrics for a category',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const { category } = request.params as { category: string };

    return marketplaceIntelligenceService.getCategoryHealth(category);
  });

  // Get creator dashboard
  app.get('/creator/dashboard', {
    preHandler: authenticate,
    schema: {
      description: 'Get intelligence dashboard for skill creators',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const userId = request.user!.id;
    const query = z.object({
      period: z.enum(['7d', '30d', '90d', '1y']).default('30d'),
    }).parse(request.query);

    return marketplaceIntelligenceService.getCreatorDashboard(userId, query.period);
  });

  // Get skill performance insights
  app.get('/skills/:skillId/insights', {
    preHandler: authenticate,
    schema: {
      description: 'Get detailed insights for a specific skill',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const query = z.object({
      period: z.enum(['7d', '30d', '90d', '1y']).default('30d'),
    }).parse(request.query);

    return marketplaceIntelligenceService.getSkillInsights(skillId, query.period);
  });

  // Search opportunities
  app.get('/opportunities', {
    preHandler: authenticate,
    schema: {
      description: 'Search for skill development opportunities',
      tags: ['Marketplace Intelligence'],
    },
  }, async (request) => {
    const query = z.object({
      keywords: z.string().optional(),
      categories: z.string().optional(),
      minOpportunityScore: z.coerce.number().min(0).max(100).default(50),
      sortBy: z.enum(['opportunity_score', 'demand', 'competition']).default('opportunity_score'),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }).parse(request.query);

    return marketplaceIntelligenceService.searchOpportunities({
      keywords: query.keywords?.split(','),
      categories: query.categories?.split(','),
      minOpportunityScore: query.minOpportunityScore,
      sortBy: query.sortBy,
      limit: query.limit,
    });
  });
}
