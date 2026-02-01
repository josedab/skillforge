/**
 * Analytics Dashboard API Routes (Fastify)
 */

import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { z } from 'zod';
import { prisma } from '@skillforge/database';
import { analyticsDashboardService, DashboardFiltersSchema } from '@skillforge/analytics-service';
import { authenticate } from '../middleware/auth';

// Schema types
const DashboardQuerySchema = z.object({
  period: z.enum(['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY']).optional().default('WEEKLY'),
  skillIds: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

const SkillPerformanceParamsSchema = z.object({
  skillId: z.string(),
});

const SkillPerformanceQuerySchema = z.object({
  period: z.enum(['DAILY', 'WEEKLY', 'MONTHLY']).optional().default('WEEKLY'),
});

const ExportQuerySchema = z.object({
  format: z.enum(['csv', 'json']).optional().default('csv'),
  type: z.enum(['summary', 'revenue', 'tools']).optional().default('summary'),
});

export async function analyticsDashboardRoutes(app: FastifyInstance): Promise<void> {
  /**
   * Get creator dashboard data
   */
  app.get('/dashboard', {
    preHandler: [authenticate],
    schema: {
      tags: ['Analytics Dashboard'],
      summary: 'Get comprehensive creator dashboard',
      querystring: DashboardQuerySchema,
    },
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = (request as { userId?: string }).userId || 'anonymous';
    const query = DashboardQuerySchema.parse(request.query);
    
    const filters = DashboardFiltersSchema.parse({
      period: query.period,
      skillIds: query.skillIds ? query.skillIds.split(',') : undefined,
      startDate: query.startDate,
      endDate: query.endDate,
    });

    const dashboard = await analyticsDashboardService.getCreatorDashboard(userId, filters);
    
    return reply.send({
      success: true,
      data: dashboard,
    });
  });

  /**
   * Get real-time metrics
   */
  app.get('/realtime', {
    preHandler: [authenticate],
    schema: {
      tags: ['Analytics Dashboard'],
      summary: 'Get real-time metrics for user skills',
    },
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = (request as { userId?: string }).userId || 'anonymous';
    
    // Get user's skill IDs
    const skills = await prisma.skill.findMany({
      where: { authorId: userId },
      select: { id: true },
    });
    
    const skillIds = skills.map(s => s.id);
    const metrics = await analyticsDashboardService.getRealTimeMetrics(skillIds);
    
    return reply.send({
      success: true,
      data: metrics,
    });
  });

  /**
   * Get alerts for user's skills
   */
  app.get('/alerts', {
    preHandler: [authenticate],
    schema: {
      tags: ['Analytics Dashboard'],
      summary: 'Get anomaly alerts for user skills',
    },
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = (request as { userId?: string }).userId || 'anonymous';
    
    // Get user's skill IDs
    const skills = await prisma.skill.findMany({
      where: { authorId: userId },
      select: { id: true },
    });
    
    const skillIds = skills.map(s => s.id);
    
    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    
    const alerts = await analyticsDashboardService.detectAnomalies(skillIds, {
      start: weekAgo,
      end: now,
    });
    
    return reply.send({
      success: true,
      data: alerts,
    });
  });

  /**
   * Get insights for user's skills
   */
  app.get('/insights', {
    preHandler: [authenticate],
    schema: {
      tags: ['Analytics Dashboard'],
      summary: 'Get AI-powered insights for user skills',
    },
  }, async (request: FastifyRequest, reply: FastifyReply) => {
    const userId = (request as { userId?: string }).userId || 'anonymous';
    
    // Get user's skills with reviews
    const skills = await prisma.skill.findMany({
      where: { authorId: userId },
      include: {
        reviews: { select: { rating: true } },
      },
    });
    
    const now = new Date();
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    
    const insights = await analyticsDashboardService.generateInsights(skills, {
      start: monthAgo,
      end: now,
    });
    
    return reply.send({
      success: true,
      data: insights,
    });
  });

  /**
   * Get performance metrics for a specific skill
   */
  app.get<{
    Params: { skillId: string };
    Querystring: { period?: string };
  }>('/skills/:skillId/performance', {
    preHandler: [authenticate],
    schema: {
      tags: ['Analytics Dashboard'],
      summary: 'Get performance metrics for a specific skill',
      params: SkillPerformanceParamsSchema,
      querystring: SkillPerformanceQuerySchema,
    },
  }, async (request, reply) => {
    const userId = (request as { userId?: string }).userId || 'anonymous';
    const { skillId } = request.params;
    const { period = 'WEEKLY' } = request.query;
    
    // Verify ownership
    const skill = await prisma.skill.findFirst({
      where: {
        id: skillId,
        authorId: userId,
      },
    });
    
    if (!skill) {
      return reply.status(404).send({
        success: false,
        error: 'Skill not found or not owned by user',
      });
    }
    
    const periodDays = period === 'DAILY' ? 1 : period === 'WEEKLY' ? 7 : 30;
    
    const now = new Date();
    const start = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);
    
    // Get events for this skill
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId,
        timestamp: { gte: start },
      },
      select: {
        eventType: true,
        eventData: true,
        timestamp: true,
      },
      orderBy: { timestamp: 'asc' },
    });
    
    // Calculate metrics
    const invocations = events.filter(e => e.eventType === 'TOOL_INVOCATION');
    const errors = events.filter(e => e.eventType === 'ERROR');
    const downloads = events.filter(e => e.eventType === 'DOWNLOAD');
    
    const responseTimes = invocations
      .map(e => (e.eventData as { durationMs?: number })?.durationMs)
      .filter((t): t is number => typeof t === 'number')
      .sort((a, b) => a - b);
    
    const avgResponseMs = responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;
    
    const p95Index = Math.floor(responseTimes.length * 0.95);
    const p95ResponseMs = responseTimes[p95Index] || 0;
    
    // Group by day for time series
    const dailyStats = new Map<string, { invocations: number; errors: number; downloads: number }>();
    
    for (const event of events) {
      const day = event.timestamp.toISOString().split('T')[0];
      const existing = dailyStats.get(day) || { invocations: 0, errors: 0, downloads: 0 };
      
      if (event.eventType === 'TOOL_INVOCATION') existing.invocations++;
      else if (event.eventType === 'ERROR') existing.errors++;
      else if (event.eventType === 'DOWNLOAD') existing.downloads++;
      
      dailyStats.set(day, existing);
    }
    
    const timeSeries = Array.from(dailyStats.entries())
      .map(([day, stats]) => ({
        timestamp: new Date(day),
        ...stats,
      }))
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    
    return reply.send({
      success: true,
      data: {
        skillId,
        skillName: skill.name,
        period,
        summary: {
          totalInvocations: invocations.length,
          totalErrors: errors.length,
          totalDownloads: downloads.length,
          errorRate: invocations.length > 0 ? (errors.length / invocations.length) * 100 : 0,
          avgResponseMs: Math.round(avgResponseMs),
          p95ResponseMs: Math.round(p95ResponseMs),
        },
        timeSeries,
      },
    });
  });

  /**
   * Export analytics data as CSV
   */
  app.get<{
    Querystring: { format?: string; type?: string };
  }>('/export', {
    preHandler: [authenticate],
    schema: {
      tags: ['Analytics Dashboard'],
      summary: 'Export analytics data',
      querystring: ExportQuerySchema,
    },
  }, async (request, reply) => {
    const userId = (request as { userId?: string }).userId || 'anonymous';
    const { format = 'csv', type = 'summary' } = ExportQuerySchema.parse(request.query);
    
    // Get dashboard data
    const dashboard = await analyticsDashboardService.getCreatorDashboard(userId, {
      period: 'MONTHLY',
    });
    
    if (format === 'json') {
      return reply.send({
        success: true,
        data: dashboard,
      });
    }
    
    // Generate CSV
    let csv = '';
    
    if (type === 'summary') {
      csv = 'Metric,Value,Trend\n';
      csv += `Revenue,$${dashboard.summary.totalRevenue},${dashboard.summary.revenueTrend}%\n`;
      csv += `Downloads,${dashboard.summary.totalDownloads},${dashboard.summary.downloadsTrend}%\n`;
      csv += `Invocations,${dashboard.summary.totalInvocations},${dashboard.summary.invocationsTrend}%\n`;
      csv += `Rating,${dashboard.summary.avgRating},${dashboard.summary.ratingTrend}\n`;
    } else if (type === 'revenue') {
      csv = 'Skill,Revenue,Percentage\n';
      for (const skill of dashboard.revenue.bySkill) {
        csv += `"${skill.skillName}",$${skill.revenue},${skill.percentage}%\n`;
      }
    } else if (type === 'tools') {
      csv = 'Tool,Invocations,Avg Response (ms),Error Rate,Success Rate\n';
      for (const tool of dashboard.toolMetrics) {
        csv += `"${tool.name}",${tool.invocations},${tool.avgResponseMs},${tool.errorRate}%,${tool.successRate}%\n`;
      }
    }
    
    return reply
      .header('Content-Type', 'text/csv')
      .header('Content-Disposition', `attachment; filename=skillforge-analytics-${type}-${Date.now()}.csv`)
      .send(csv);
  });
}
