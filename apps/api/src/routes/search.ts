import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { searchService } from '@skillforge/search-service';

const searchQuerySchema = z.object({
  q: z.string().min(1).max(200),
  category: z.string().optional(),
  priceType: z.enum(['free', 'paid', 'all']).default('all'),
  minRating: z.coerce.number().min(0).max(5).optional(),
  sort: z.enum(['relevance', 'downloads', 'rating', 'newest']).default('relevance'),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export async function searchRoutes(app: FastifyInstance): Promise<void> {
  // Search skills
  app.get('/', {
    schema: {
      description: 'Search for skills',
      tags: ['Search'],
      querystring: {
        type: 'object',
        required: ['q'],
        properties: {
          q: { type: 'string' },
          category: { type: 'string' },
          priceType: { type: 'string', enum: ['free', 'paid', 'all'] },
          minRating: { type: 'number' },
          sort: { type: 'string', enum: ['relevance', 'downloads', 'rating', 'newest'] },
          page: { type: 'integer' },
          limit: { type: 'integer' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            query: { type: 'string' },
            results: { type: 'array' },
            pagination: {
              type: 'object',
              properties: {
                page: { type: 'integer' },
                limit: { type: 'integer' },
                total: { type: 'integer' },
                totalPages: { type: 'integer' },
              },
            },
            facets: {
              type: 'object',
              properties: {
                categories: { type: 'array' },
                priceTypes: { type: 'array' },
              },
            },
          },
        },
      },
    },
  }, async (request) => {
    const query = searchQuerySchema.parse(request.query);
    
    const result = await searchService.search(query);
    return result;
  });

  // Get categories
  app.get('/categories', {
    schema: {
      description: 'Get all skill categories',
      tags: ['Search'],
      response: {
        200: {
          type: 'object',
          properties: {
            categories: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  description: { type: 'string' },
                  count: { type: 'integer' },
                },
              },
            },
          },
        },
      },
    },
  }, async () => {
    // Get counts from database
    const categoryCounts = await prisma.skill.groupBy({
      by: ['category'],
      _count: true,
      where: {
        publishedAt: { not: null },
        isPrivate: false,
      },
    });

    const countMap = new Map(categoryCounts.map(c => [c.category, c._count]));

    return {
      categories: [
        { id: 'INTEGRATIONS', name: 'Integrations', description: 'Connect to external services', count: countMap.get('INTEGRATIONS') || 0 },
        { id: 'ANALYSIS', name: 'Analysis', description: 'Code and data analysis tools', count: countMap.get('ANALYSIS') || 0 },
        { id: 'CODE_GENERATION', name: 'Code Generation', description: 'Generate code and scaffolding', count: countMap.get('CODE_GENERATION') || 0 },
        { id: 'DOCUMENTATION', name: 'Documentation', description: 'Documentation generation', count: countMap.get('DOCUMENTATION') || 0 },
        { id: 'TESTING', name: 'Testing', description: 'Testing utilities and generators', count: countMap.get('TESTING') || 0 },
        { id: 'DEVOPS', name: 'DevOps', description: 'CI/CD and infrastructure tools', count: countMap.get('DEVOPS') || 0 },
        { id: 'DATA', name: 'Data', description: 'Database and data tools', count: countMap.get('DATA') || 0 },
        { id: 'SECURITY', name: 'Security', description: 'Security scanning and tools', count: countMap.get('SECURITY') || 0 },
        { id: 'OTHER', name: 'Other', description: 'Other utilities', count: countMap.get('OTHER') || 0 },
      ],
    };
  });

  // Get trending skills
  app.get('/trending', {
    schema: {
      description: 'Get trending skills',
      tags: ['Search'],
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'integer', default: 10 },
          period: { type: 'string', enum: ['day', 'week', 'month'], default: 'week' },
        },
      },
    },
  }, async (request) => {
    const { limit = 10, period = 'week' } = request.query as { limit?: number; period?: string };

    // Calculate date range based on period
    const now = new Date();
    const periodDays = period === 'day' ? 1 : period === 'week' ? 7 : 30;
    const since = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);

    // Get trending skills (most downloads in period)
    const skills = await prisma.skill.findMany({
      where: {
        publishedAt: { not: null },
        isPrivate: false,
        updatedAt: { gte: since },
      },
      select: {
        id: true,
        name: true,
        description: true,
        downloadCount: true,
        avgRating: true,
        category: true,
        author: {
          select: { displayName: true, username: true },
        },
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
          select: { version: true },
        },
      },
      orderBy: { downloadCount: 'desc' },
      take: limit,
    });

    return {
      period,
      skills: skills.map(s => ({
        id: s.id,
        name: s.name,
        description: s.description,
        version: s.versions[0]?.version || '0.0.0',
        downloads: s.downloadCount,
        rating: s.avgRating ? Number(s.avgRating) : null,
        category: s.category,
        author: s.author.displayName,
        authorUsername: s.author.username,
      })),
    };
  });

  // Get recommendations (based on user's installed skills)
  app.get('/recommendations', {
    schema: {
      description: 'Get skill recommendations',
      tags: ['Search'],
      querystring: {
        type: 'object',
        properties: {
          limit: { type: 'integer', default: 10 },
        },
      },
    },
  }, async (request) => {
    const { limit = 10 } = request.query as { limit?: number };

    // For unauthenticated users, return popular skills
    const recommendations = await searchService.getRecommendations([], limit);

    return {
      recommendations,
    };
  });
}
