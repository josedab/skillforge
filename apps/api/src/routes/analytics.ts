import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { Errors } from '@skillforge/shared/errors';
import { authenticate } from '../middleware/auth';

const analyticsQuerySchema = z.object({
  period: z.enum(['7d', '30d', '90d', '1y', 'all']).default('30d'),
  skillId: z.string().optional(),
});

export async function analyticsRoutes(app: FastifyInstance): Promise<void> {
  // Get dashboard stats for current user
  app.get('/me/stats', {
    preHandler: authenticate,
    schema: {
      description: 'Get dashboard statistics for current user',
      tags: ['Analytics'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request) => {
    const user = request.user!;

    // Get aggregate stats for all user's skills
    const [skillStats, earningsData] = await Promise.all([
      prisma.skill.aggregate({
        where: { authorId: user.id },
        _sum: { downloadCount: true },
        _avg: { avgRating: true },
        _count: true,
      }),
      prisma.purchase.aggregate({
        where: {
          skill: { authorId: user.id },
          status: 'ACTIVE',
        },
        _sum: { creatorEarnings: true },
      }),
    ]);

    return {
      totalSkills: skillStats._count,
      totalDownloads: skillStats._sum.downloadCount || 0,
      avgRating: skillStats._avg.avgRating ? Number(skillStats._avg.avgRating) : 0,
      totalEarnings: earningsData._sum.creatorEarnings 
        ? Number(earningsData._sum.creatorEarnings) 
        : 0,
    };
  });

  // Get user's skills with analytics
  app.get('/me/skills', {
    preHandler: authenticate,
    schema: {
      description: 'Get current user skills with status',
      tags: ['Analytics'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
        },
      },
    },
  }, async (request) => {
    const user = request.user!;
    const { page = 1, limit = 20 } = request.query as { page?: number; limit?: number };

    const [skills, total] = await Promise.all([
      prisma.skill.findMany({
        where: { authorId: user.id },
        select: {
          id: true,
          name: true,
          downloadCount: true,
          avgRating: true,
          publishedAt: true,
          isDeprecated: true,
          versions: {
            orderBy: { publishedAt: 'desc' },
            take: 1,
            select: { version: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.skill.count({ where: { authorId: user.id } }),
    ]);

    return {
      skills: skills.map(s => ({
        id: s.id,
        name: s.name,
        version: s.versions[0]?.version || '0.0.0',
        downloads: s.downloadCount,
        rating: s.avgRating ? Number(s.avgRating) : null,
        status: s.isDeprecated ? 'deprecated' : s.publishedAt ? 'published' : 'draft',
        publishedAt: s.publishedAt?.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  });

  // Get detailed analytics for a skill
  app.get('/skills/:skillId', {
    preHandler: authenticate,
    schema: {
      description: 'Get detailed analytics for a skill',
      tags: ['Analytics'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
        },
        required: ['skillId'],
      },
      querystring: {
        type: 'object',
        properties: {
          period: { type: 'string', enum: ['7d', '30d', '90d', '1y', 'all'] },
        },
      },
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const query = analyticsQuerySchema.parse(request.query);
    const user = request.user!;

    // Get skill and verify ownership
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      select: {
        id: true,
        name: true,
        authorId: true,
        downloadCount: true,
        avgRating: true,
        reviewCount: true,
        starCount: true,
        createdAt: true,
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    if (skill.authorId !== user.id) {
      throw Errors.forbidden('You can only view analytics for your own skills');
    }

    // Calculate date range
    const now = new Date();
    const periodDays = {
      '7d': 7,
      '30d': 30,
      '90d': 90,
      '1y': 365,
      'all': null,
    }[query.period];

    const startDate = periodDays 
      ? new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000)
      : skill.createdAt;

    // Get downloads in period
    const downloads = await prisma.skillDownload.count({
      where: {
        skillId,
        timestamp: { gte: startDate },
      },
    });

    // Get downloads by day for chart
    const downloadsByDay = await prisma.skillDownload.groupBy({
      by: ['timestamp'],
      where: {
        skillId,
        timestamp: { gte: startDate },
      },
      _count: true,
    });

    // Get revenue in period
    const revenueData = await prisma.purchase.aggregate({
      where: {
        skillId,
        createdAt: { gte: startDate },
        status: 'ACTIVE',
      },
      _sum: { creatorEarnings: true },
      _count: true,
    });

    // Get version downloads breakdown
    const versionDownloads = await prisma.skillDownload.groupBy({
      by: ['versionId'],
      where: {
        skillId,
        timestamp: { gte: startDate },
      },
      _count: true,
    });

    // Get version info
    const versions = await prisma.skillVersion.findMany({
      where: {
        skillId,
        id: { in: versionDownloads.map(v => v.versionId) },
      },
      select: { id: true, version: true },
    });

    const versionMap = new Map(versions.map(v => [v.id, v.version]));

    // Get recent reviews
    const recentReviews = await prisma.review.findMany({
      where: {
        skillId,
        createdAt: { gte: startDate },
        isHidden: false,
      },
      select: {
        rating: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    return {
      skill: {
        id: skill.id,
        name: skill.name,
      },
      period: query.period,
      summary: {
        totalDownloads: skill.downloadCount,
        periodDownloads: downloads,
        avgRating: skill.avgRating ? Number(skill.avgRating) : null,
        reviewCount: skill.reviewCount,
        starCount: skill.starCount,
        revenue: revenueData._sum.creatorEarnings 
          ? Number(revenueData._sum.creatorEarnings) 
          : 0,
        purchases: revenueData._count,
      },
      charts: {
        downloads: aggregateByDay(downloadsByDay, startDate, now),
      },
      versionBreakdown: versionDownloads.map(v => ({
        version: versionMap.get(v.versionId) || 'unknown',
        downloads: v._count,
      })),
      recentReviews: recentReviews.map(r => ({
        rating: r.rating,
        date: r.createdAt.toISOString(),
      })),
    };
  });

  // Track a skill download (called by CLI/API)
  app.post('/track/download', {
    schema: {
      description: 'Track a skill download',
      tags: ['Analytics'],
      body: {
        type: 'object',
        required: ['skillId', 'versionId'],
        properties: {
          skillId: { type: 'string' },
          versionId: { type: 'string' },
        },
      },
    },
  }, async (request, reply) => {
    const { skillId, versionId } = request.body as { skillId: string; versionId: string };
    const userId = request.user?.id;

    // Record download
    await prisma.skillDownload.create({
      data: {
        skillId,
        versionId,
        userId,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      },
    });

    // Increment counters
    await Promise.all([
      prisma.skill.update({
        where: { id: skillId },
        data: { downloadCount: { increment: 1 } },
      }),
      prisma.skillVersion.update({
        where: { id: versionId },
        data: { downloadCount: { increment: 1 } },
      }),
    ]);

    return reply.status(204).send();
  });

  // Advanced analytics: Detailed skill metrics
  app.get('/skills/:skillId/detailed', {
    preHandler: authenticate,
    schema: {
      description: 'Get detailed analytics for a skill',
      tags: ['Analytics'],
      params: {
        type: 'object',
        properties: { skillId: { type: 'string' } },
        required: ['skillId'],
      },
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const user = request.user!;

    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: { versions: true },
    });

    if (!skill) {
      throw Errors.notFound('Skill');
    }

    if (skill.authorId !== user.id) {
      throw Errors.forbidden('You can only view analytics for your own skills');
    }

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 30);

    const [
      downloadsRaw,
      reviewsRaw,
      versionBreakdown,
      userRetention,
    ] = await Promise.all([
      // Downloads by day
      prisma.skillDownload.groupBy({
        by: ['timestamp'],
        where: {
          skillId,
          timestamp: { gte: startDate, lte: endDate },
        },
        _count: true,
      }),
      // Reviews over time
      prisma.review.findMany({
        where: {
          skillId,
          createdAt: { gte: startDate },
        },
        select: {
          rating: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      // Downloads by version
      prisma.skillDownload.groupBy({
        by: ['versionId'],
        where: { skillId },
        _count: { versionId: true },
      }),
      // Unique users over time
      prisma.skillDownload.groupBy({
        by: ['userId'],
        where: {
          skillId,
          userId: { not: null },
        },
        _count: { userId: true },
      }),
    ]);

    // Map version IDs to version numbers
    const versionMap = new Map(skill.versions.map(v => [v.id, v.version]));

    return {
      skill: {
        id: skill.id,
        name: skill.name,
        totalDownloads: skill.downloadCount,
        avgRating: skill.avgRating ? Number(skill.avgRating) : null,
        reviewCount: skill.reviewCount,
      },
      period: { start: startDate, end: endDate },
      downloads: {
        daily: aggregateByDay(
          downloadsRaw.map(d => ({ timestamp: d.timestamp, _count: d._count })),
          startDate,
          endDate
        ),
        total: skill.downloadCount,
      },
      reviews: {
        recent: reviewsRaw,
        averageByPeriod: calculateRollingAverage(reviewsRaw),
      },
      versions: versionBreakdown.map(v => ({
        version: versionMap.get(v.versionId) || 'unknown',
        downloads: v._count.versionId,
      })),
      users: {
        unique: userRetention.length,
        returningEstimate: userRetention.filter(u => u._count.userId > 1).length,
      },
    };
  });

  // Revenue analytics
  app.get('/skills/:skillId/revenue', {
    preHandler: authenticate,
    schema: {
      description: 'Get revenue analytics for a skill',
      tags: ['Analytics'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const { period = '30d' } = request.query as { period?: string };
    const user = request.user!;

    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
    });

    if (!skill || skill.authorId !== user.id) {
      throw Errors.forbidden('Access denied');
    }

    const endDate = new Date();
    const startDate = new Date();
    const days = period === '7d' ? 7 : period === '90d' ? 90 : 30;
    startDate.setDate(startDate.getDate() - days);

    const [purchases, refunds, subscriptions] = await Promise.all([
      prisma.purchase.findMany({
        where: {
          skillId,
          createdAt: { gte: startDate },
          status: 'ACTIVE',
        },
        select: {
          amount: true,
          creatorEarnings: true,
          createdAt: true,
          type: true,
        },
      }),
      prisma.purchase.count({
        where: {
          skillId,
          createdAt: { gte: startDate },
          status: 'REFUNDED',
        },
      }),
      prisma.purchase.count({
        where: {
          skillId,
          type: 'SUBSCRIPTION',
          status: 'ACTIVE',
        },
      }),
    ]);

    const totalRevenue = purchases.reduce((sum, p) => sum + Number(p.creatorEarnings || 0), 0);
    const totalSales = purchases.length;

    // Group by day
    const revenueByDay = new Map<string, number>();
    purchases.forEach(p => {
      const day = p.createdAt.toISOString().split('T')[0];
      revenueByDay.set(day, (revenueByDay.get(day) || 0) + Number(p.creatorEarnings || 0));
    });

    return {
      skill: { id: skill.id, name: skill.name },
      period: { start: startDate, end: endDate, days },
      revenue: {
        total: totalRevenue,
        daily: Array.from(revenueByDay.entries()).map(([date, amount]) => ({ date, amount })),
        average: totalSales > 0 ? totalRevenue / totalSales : 0,
      },
      sales: {
        total: totalSales,
        refunds,
        refundRate: totalSales > 0 ? (refunds / totalSales) * 100 : 0,
      },
      subscriptions: {
        active: subscriptions,
        mrr: subscriptions * Number(skill.price || 0) * 0.7, // 70% creator share
      },
    };
  });

  // Geographic analytics
  app.get('/skills/:skillId/geography', {
    preHandler: authenticate,
    schema: {
      description: 'Get geographic distribution of downloads',
      tags: ['Analytics'],
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };
    const user = request.user!;

    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
    });

    if (!skill || skill.authorId !== user.id) {
      throw Errors.forbidden('Access denied');
    }

    // Note: In production, you'd use IP geolocation
    // For now, return mock data structure
    return {
      skill: { id: skill.id, name: skill.name },
      geography: {
        note: 'Geographic data requires IP geolocation service',
        topCountries: [
          { country: 'United States', downloads: Math.floor(skill.downloadCount * 0.35) },
          { country: 'United Kingdom', downloads: Math.floor(skill.downloadCount * 0.12) },
          { country: 'Germany', downloads: Math.floor(skill.downloadCount * 0.10) },
          { country: 'Canada', downloads: Math.floor(skill.downloadCount * 0.08) },
          { country: 'France', downloads: Math.floor(skill.downloadCount * 0.06) },
        ],
      },
    };
  });

  // Export analytics data
  app.get('/export', {
    preHandler: authenticate,
    schema: {
      description: 'Export analytics data as CSV',
      tags: ['Analytics'],
      querystring: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
          format: { type: 'string', enum: ['csv', 'json'] },
          period: { type: 'string' },
        },
      },
    },
  }, async (request, reply) => {
    const { skillId, format = 'csv', period = '30d' } = request.query as {
      skillId?: string;
      format?: string;
      period?: string;
    };
    const user = request.user!;

    const where: any = {
      skill: { authorId: user.id },
    };

    if (skillId) {
      where.skillId = skillId;
    }

    const days = period === '7d' ? 7 : period === '90d' ? 90 : 30;
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);
    where.timestamp = { gte: startDate };

    const downloads = await prisma.skillDownload.findMany({
      where,
      orderBy: { timestamp: 'desc' },
      take: 10000,
    });

    // Get skill names for the downloads
    const skillIds = [...new Set(downloads.map(d => d.skillId))];
    const skills = await prisma.skill.findMany({
      where: { id: { in: skillIds } },
      select: { id: true, name: true },
    });
    const skillMap = new Map(skills.map(s => [s.id, s.name]));

    if (format === 'json') {
      return reply.send({
        exports: downloads.map(d => ({
          skillName: skillMap.get(d.skillId) || 'unknown',
          timestamp: d.timestamp,
          userId: d.userId,
        })),
        total: downloads.length,
      });
    }

    // CSV format
    const headers = ['Skill Name', 'Timestamp', 'User ID'];
    const rows = downloads.map(d => [
      skillMap.get(d.skillId) || '',
      d.timestamp.toISOString(),
      d.userId || 'anonymous',
    ]);

    const csv = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${cell}"`).join(',')),
    ].join('\n');

    reply.header('Content-Type', 'text/csv');
    reply.header('Content-Disposition', `attachment; filename="analytics-export-${new Date().toISOString().split('T')[0]}.csv"`);
    return reply.send(csv);
  });
}

// Helper to aggregate data by day
function aggregateByDay(
  data: Array<{ timestamp: Date; _count: number }>,
  startDate: Date,
  endDate: Date
): Array<{ date: string; count: number }> {
  const dayMs = 24 * 60 * 60 * 1000;
  const result: Map<string, number> = new Map();

  // Initialize all days with 0
  let current = new Date(startDate);
  while (current <= endDate) {
    const dateKey = current.toISOString().split('T')[0];
    result.set(dateKey, 0);
    current = new Date(current.getTime() + dayMs);
  }

  // Fill in actual data
  data.forEach(item => {
    const dateKey = item.timestamp.toISOString().split('T')[0];
    result.set(dateKey, (result.get(dateKey) || 0) + item._count);
  });

  return Array.from(result.entries()).map(([date, count]) => ({ date, count }));
}

// Helper for rolling average of ratings
function calculateRollingAverage(
  reviews: Array<{ rating: number; createdAt: Date }>
): Array<{ date: string; avgRating: number }> {
  const byDate = new Map<string, number[]>();
  
  reviews.forEach(r => {
    const date = r.createdAt.toISOString().split('T')[0];
    if (!byDate.has(date)) {
      byDate.set(date, []);
    }
    byDate.get(date)!.push(r.rating);
  });

  return Array.from(byDate.entries()).map(([date, ratings]) => ({
    date,
    avgRating: ratings.reduce((a, b) => a + b, 0) / ratings.length,
  }));
}
