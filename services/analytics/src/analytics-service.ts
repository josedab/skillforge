import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import type {
  SkillAnalyticsOverview,
  CreatorDashboardData,
  TrackEventInput,
  AnalyticsQuery,
  AnalyticsPeriod,
  TimeSeriesDataPoint,
  RevenueReport,
} from './types';

const logger = createChildLogger('analytics-service');

export class AnalyticsService {
  async trackEvent(input: TrackEventInput): Promise<void> {
    await prisma.skillEventLog.create({
      data: {
        skillId: input.skillId,
        eventType: input.eventType,
        eventData: (input.eventData || {}) as Prisma.JsonObject,
        userId: input.userId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        country: input.country,
      },
    });

    logger.debug({ skillId: input.skillId, eventType: input.eventType }, 'Event tracked');
  }

  async getSkillAnalytics(skillId: string, query: AnalyticsQuery): Promise<SkillAnalyticsOverview> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    const { period, startDate, endDate } = query;
    const dateRange = this.getDateRange(period, startDate, endDate);

    // Get aggregated analytics
    const [downloads, invocations, errors, countries, toolUsage, revenue] = await Promise.all([
      this.getDownloadsData(skillId, dateRange),
      this.getInvocationsData(skillId, dateRange),
      this.getErrorsData(skillId, dateRange),
      this.getCountryDistribution(skillId, dateRange),
      this.getToolUsageBreakdown(skillId, dateRange),
      this.getRevenueData(skillId, dateRange),
    ]);

    // Calculate trends (compare to previous period)
    const previousRange = this.getPreviousDateRange(dateRange);
    const [previousDownloads, previousInvocations, previousRevenue] = await Promise.all([
      this.getDownloadsData(skillId, previousRange),
      this.getInvocationsData(skillId, previousRange),
      this.getRevenueData(skillId, previousRange),
    ]);

    return {
      skillId,
      period: `${dateRange.start.toISOString()} - ${dateRange.end.toISOString()}`,
      
      totalDownloads: downloads.total,
      downloadsTrend: this.calculateTrend(downloads.total, previousDownloads.total),
      downloadsTimeSeries: downloads.timeSeries,
      
      totalToolInvocations: invocations.total,
      invocationsTrend: this.calculateTrend(invocations.total, previousInvocations.total),
      invocationsTimeSeries: invocations.timeSeries,
      uniqueUsers: invocations.uniqueUsers,
      
      avgResponseMs: invocations.avgResponseMs,
      p95ResponseMs: invocations.p95ResponseMs,
      errorRate: errors.total > 0 ? errors.total / (invocations.total || 1) : 0,
      
      revenue: revenue.total,
      revenueTrend: this.calculateTrend(revenue.total, previousRevenue.total),
      transactions: revenue.transactions,
      
      topCountries: countries,
      errorBreakdown: errors.breakdown,
      toolUsage,
    };
  }

  async getCreatorDashboard(userId: string): Promise<CreatorDashboardData> {
    const skills = await prisma.skill.findMany({
      where: { authorId: userId },
      include: {
        reviews: {
          select: { rating: true },
        },
      },
    });

    if (skills.length === 0) {
      return {
        userId,
        totalSkills: 0,
        totalDownloads: 0,
        totalRevenue: 0,
        avgRating: 0,
        downloadsTrend: 0,
        revenueTrend: 0,
        skillSummaries: [],
        revenueTimeSeries: [],
        downloadsTimeSeries: [],
      };
    }

    const dateRange = this.getDateRange('MONTHLY');
    const previousRange = this.getPreviousDateRange(dateRange);

    // Aggregate metrics
    const totalDownloads = skills.reduce((sum, s) => sum + s.downloadCount, 0);
    
    // Get revenue data
    const purchases = await prisma.purchase.findMany({
      where: {
        skillId: { in: skills.map(s => s.id) },
        createdAt: { gte: dateRange.start, lte: dateRange.end },
        status: 'ACTIVE',
      },
    });
    
    const totalRevenue = purchases.reduce((sum, p) => sum + Number(p.creatorEarnings), 0);

    // Calculate average rating
    let totalRatingSum = 0;
    let totalRatingCount = 0;
    for (const skill of skills) {
      for (const review of skill.reviews) {
        totalRatingSum += review.rating;
        totalRatingCount++;
      }
    }
    const avgRating = totalRatingCount > 0 ? totalRatingSum / totalRatingCount : 0;

    // Get previous period data for trends
    const previousPurchases = await prisma.purchase.findMany({
      where: {
        skillId: { in: skills.map(s => s.id) },
        createdAt: { gte: previousRange.start, lte: previousRange.end },
        status: 'ACTIVE',
      },
    });
    const previousRevenue = previousPurchases.reduce((sum, p) => sum + Number(p.creatorEarnings), 0);

    // Skill summaries
    const skillSummaries = await Promise.all(
      skills.map(async (skill) => {
        const skillRevenue = purchases
          .filter(p => p.skillId === skill.id)
          .reduce((sum, p) => sum + Number(p.creatorEarnings), 0);
        
        const skillRating = skill.reviews.length > 0
          ? skill.reviews.reduce((sum, r) => sum + r.rating, 0) / skill.reviews.length
          : 0;

        return {
          skillId: skill.id,
          skillName: skill.name,
          downloads: skill.downloadCount,
          revenue: skillRevenue,
          rating: skillRating,
          trend: 0, // Would calculate from historical data
        };
      })
    );

    // Time series data
    const revenueTimeSeries = await this.getRevenueTimeSeries(skills.map(s => s.id), dateRange);
    const downloadsTimeSeries = await this.getDownloadsTimeSeries(skills.map(s => s.id), dateRange);

    return {
      userId,
      totalSkills: skills.length,
      totalDownloads,
      totalRevenue,
      avgRating,
      downloadsTrend: 0, // Would calculate from historical data
      revenueTrend: this.calculateTrend(totalRevenue, previousRevenue),
      skillSummaries,
      revenueTimeSeries,
      downloadsTimeSeries,
    };
  }

  async getRevenueReport(skillId: string, period: AnalyticsPeriod): Promise<RevenueReport> {
    const dateRange = this.getDateRange(period);

    const purchases = await prisma.purchase.findMany({
      where: {
        skillId,
        createdAt: { gte: dateRange.start, lte: dateRange.end },
      },
    });

    const activePurchases = purchases.filter(p => p.status === 'ACTIVE');
    const refundedPurchases = purchases.filter(p => p.status === 'REFUNDED');

    const grossRevenue = activePurchases.reduce((sum, p) => sum + Number(p.amount), 0);
    const platformFee = activePurchases.reduce((sum, p) => sum + Number(p.platformFee), 0);
    const creatorEarnings = activePurchases.reduce((sum, p) => sum + Number(p.creatorEarnings), 0);
    const refundAmount = refundedPurchases.reduce((sum, p) => sum + Number(p.amount), 0);

    return {
      skillId,
      period: `${dateRange.start.toISOString()} - ${dateRange.end.toISOString()}`,
      grossRevenue,
      platformFee,
      creatorEarnings,
      transactions: activePurchases.length,
      refunds: refundedPurchases.length,
      refundAmount,
    };
  }

  async aggregateAnalytics(period: AnalyticsPeriod): Promise<number> {
    const dateRange = this.getDateRange(period);
    
    // Get all skills with events in this period
    const skillsWithEvents = await prisma.skillEventLog.findMany({
      where: {
        timestamp: { gte: dateRange.start, lte: dateRange.end },
      },
      distinct: ['skillId'],
      select: { skillId: true },
    });

    let aggregated = 0;

    for (const { skillId } of skillsWithEvents) {
      try {
        // Aggregate events into analytics
        const events = await prisma.skillEventLog.groupBy({
          by: ['eventType'],
          where: {
            skillId,
            timestamp: { gte: dateRange.start, lte: dateRange.end },
          },
          _count: true,
        });

        const downloads = events.find(e => e.eventType === 'DOWNLOAD')?._count || 0;
        const invocations = events.find(e => e.eventType === 'TOOL_INVOCATION')?._count || 0;
        const errors = events.find(e => e.eventType === 'ERROR')?._count || 0;

        // Get unique users
        const uniqueUsers = await prisma.skillEventLog.findMany({
          where: {
            skillId,
            timestamp: { gte: dateRange.start, lte: dateRange.end },
            userId: { not: null },
          },
          distinct: ['userId'],
          select: { userId: true },
        });

        // Upsert analytics record
        await prisma.skillAnalytics.upsert({
          where: {
            skillId_period_periodStart: {
              skillId,
              period,
              periodStart: dateRange.start,
            },
          },
          create: {
            skillId,
            period,
            periodStart: dateRange.start,
            periodEnd: dateRange.end,
            downloads,
            uniqueUsers: uniqueUsers.length,
            toolInvocations: invocations,
            errorRate: invocations > 0 ? new Prisma.Decimal(errors / invocations) : null,
          },
          update: {
            downloads,
            uniqueUsers: uniqueUsers.length,
            toolInvocations: invocations,
            errorRate: invocations > 0 ? new Prisma.Decimal(errors / invocations) : null,
          },
        });

        aggregated++;
      } catch (error) {
        logger.error({ skillId, error }, 'Failed to aggregate analytics');
      }
    }

    logger.info({ aggregated, period }, 'Analytics aggregation completed');
    return aggregated;
  }

  private getDateRange(
    period: AnalyticsPeriod,
    startDate?: Date,
    endDate?: Date
  ): { start: Date; end: Date } {
    const end = endDate || new Date();
    let start = startDate;

    if (!start) {
      switch (period) {
        case 'HOURLY':
          start = new Date(end.getTime() - 24 * 60 * 60 * 1000); // 24 hours
          break;
        case 'DAILY':
          start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000); // 7 days
          break;
        case 'WEEKLY':
          start = new Date(end.getTime() - 4 * 7 * 24 * 60 * 60 * 1000); // 4 weeks
          break;
        case 'MONTHLY':
          start = new Date(end.getTime() - 12 * 30 * 24 * 60 * 60 * 1000); // 12 months
          break;
      }
    }

    return { start: start!, end };
  }

  private getPreviousDateRange(range: { start: Date; end: Date }): { start: Date; end: Date } {
    const duration = range.end.getTime() - range.start.getTime();
    return {
      start: new Date(range.start.getTime() - duration),
      end: range.start,
    };
  }

  private calculateTrend(current: number, previous: number): number {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  }

  private async getDownloadsData(
    skillId: string,
    range: { start: Date; end: Date }
  ): Promise<{ total: number; timeSeries: TimeSeriesDataPoint[] }> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId,
        eventType: 'DOWNLOAD',
        timestamp: { gte: range.start, lte: range.end },
      },
      select: { timestamp: true },
    });

    const timeSeries = this.aggregateToTimeSeries(events.map(e => e.timestamp), range);

    return {
      total: events.length,
      timeSeries,
    };
  }

  private async getInvocationsData(
    skillId: string,
    range: { start: Date; end: Date }
  ): Promise<{
    total: number;
    uniqueUsers: number;
    avgResponseMs: number;
    p95ResponseMs: number;
    timeSeries: TimeSeriesDataPoint[];
  }> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId,
        eventType: 'TOOL_INVOCATION',
        timestamp: { gte: range.start, lte: range.end },
      },
      select: { timestamp: true, userId: true, eventData: true },
    });

    const uniqueUserIds = new Set(events.filter(e => e.userId).map(e => e.userId));
    const responseTimes = events
      .map(e => (e.eventData as { durationMs?: number })?.durationMs)
      .filter((t): t is number => typeof t === 'number')
      .sort((a, b) => a - b);

    const avgResponseMs = responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;

    const p95Index = Math.floor(responseTimes.length * 0.95);
    const p95ResponseMs = responseTimes[p95Index] || 0;

    const timeSeries = this.aggregateToTimeSeries(events.map(e => e.timestamp), range);

    return {
      total: events.length,
      uniqueUsers: uniqueUserIds.size,
      avgResponseMs: Math.round(avgResponseMs),
      p95ResponseMs,
      timeSeries,
    };
  }

  private async getErrorsData(
    skillId: string,
    range: { start: Date; end: Date }
  ): Promise<{
    total: number;
    breakdown: Array<{ errorType: string; count: number; percentage: number }>;
  }> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId,
        eventType: 'ERROR',
        timestamp: { gte: range.start, lte: range.end },
      },
      select: { eventData: true },
    });

    const errorCounts = new Map<string, number>();
    for (const event of events) {
      const errorType = (event.eventData as { errorType?: string })?.errorType || 'unknown';
      errorCounts.set(errorType, (errorCounts.get(errorType) || 0) + 1);
    }

    const total = events.length;
    const breakdown = Array.from(errorCounts.entries())
      .map(([errorType, count]) => ({
        errorType,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count);

    return { total, breakdown };
  }

  private async getCountryDistribution(
    skillId: string,
    range: { start: Date; end: Date }
  ): Promise<Array<{ country: string; count: number; percentage: number }>> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId,
        timestamp: { gte: range.start, lte: range.end },
        country: { not: null },
      },
      select: { country: true },
    });

    const countryCounts = new Map<string, number>();
    for (const event of events) {
      if (event.country) {
        countryCounts.set(event.country, (countryCounts.get(event.country) || 0) + 1);
      }
    }

    const total = events.length;
    return Array.from(countryCounts.entries())
      .map(([country, count]) => ({
        country,
        count,
        percentage: total > 0 ? Math.round((count / total) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }

  private async getToolUsageBreakdown(
    skillId: string,
    range: { start: Date; end: Date }
  ): Promise<Array<{ toolName: string; invocations: number; avgResponseMs: number }>> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId,
        eventType: 'TOOL_INVOCATION',
        timestamp: { gte: range.start, lte: range.end },
      },
      select: { eventData: true },
    });

    const toolStats = new Map<string, { count: number; totalMs: number }>();
    
    for (const event of events) {
      const data = event.eventData as { toolName?: string; durationMs?: number };
      const toolName = data.toolName || 'unknown';
      const durationMs = data.durationMs || 0;
      
      const existing = toolStats.get(toolName) || { count: 0, totalMs: 0 };
      toolStats.set(toolName, {
        count: existing.count + 1,
        totalMs: existing.totalMs + durationMs,
      });
    }

    return Array.from(toolStats.entries())
      .map(([toolName, stats]) => ({
        toolName,
        invocations: stats.count,
        avgResponseMs: stats.count > 0 ? Math.round(stats.totalMs / stats.count) : 0,
      }))
      .sort((a, b) => b.invocations - a.invocations);
  }

  private async getRevenueData(
    skillId: string,
    range: { start: Date; end: Date }
  ): Promise<{ total: number; transactions: number }> {
    const purchases = await prisma.purchase.findMany({
      where: {
        skillId,
        status: 'ACTIVE',
        createdAt: { gte: range.start, lte: range.end },
      },
      select: { creatorEarnings: true },
    });

    return {
      total: purchases.reduce((sum, p) => sum + Number(p.creatorEarnings), 0),
      transactions: purchases.length,
    };
  }

  private async getRevenueTimeSeries(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<TimeSeriesDataPoint[]> {
    const purchases = await prisma.purchase.findMany({
      where: {
        skillId: { in: skillIds },
        status: 'ACTIVE',
        createdAt: { gte: range.start, lte: range.end },
      },
      select: { createdAt: true, creatorEarnings: true },
    });

    // Group by day
    const dailyRevenue = new Map<string, number>();
    for (const purchase of purchases) {
      const day = purchase.createdAt.toISOString().split('T')[0];
      dailyRevenue.set(day, (dailyRevenue.get(day) || 0) + Number(purchase.creatorEarnings));
    }

    return Array.from(dailyRevenue.entries())
      .map(([day, value]) => ({
        timestamp: new Date(day),
        value,
      }))
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  }

  private async getDownloadsTimeSeries(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<TimeSeriesDataPoint[]> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId: { in: skillIds },
        eventType: 'DOWNLOAD',
        timestamp: { gte: range.start, lte: range.end },
      },
      select: { timestamp: true },
    });

    return this.aggregateToTimeSeries(events.map(e => e.timestamp), range);
  }

  private aggregateToTimeSeries(
    timestamps: Date[],
    _range: { start: Date; end: Date }
  ): TimeSeriesDataPoint[] {
    // Group by day
    const dailyCounts = new Map<string, number>();
    
    for (const ts of timestamps) {
      const day = ts.toISOString().split('T')[0];
      dailyCounts.set(day, (dailyCounts.get(day) || 0) + 1);
    }

    return Array.from(dailyCounts.entries())
      .map(([day, value]) => ({
        timestamp: new Date(day),
        value,
      }))
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  }
}

export const analyticsService = new AnalyticsService();
