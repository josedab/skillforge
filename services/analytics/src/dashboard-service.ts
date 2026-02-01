/**
 * Enhanced Analytics Service
 * Adds real-time metrics, anomaly detection, and comprehensive dashboards
 */

import { prisma } from '@skillforge/database';
import { z } from 'zod';
import type { AnalyticsPeriod, TimeSeriesDataPoint } from './types';

// ============================================================================
// Types & Schemas
// ============================================================================

export const DashboardFiltersSchema = z.object({
  period: z.enum(['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY']).default('WEEKLY'),
  skillIds: z.array(z.string()).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

export type DashboardFilters = z.infer<typeof DashboardFiltersSchema>;

export interface RealTimeMetrics {
  activeUsers: number;
  requestsPerMinute: number;
  avgResponseMs: number;
  errorRate: number;
  topSkillsNow: Array<{ skillId: string; skillName: string; requests: number }>;
}

export interface PerformanceMetrics {
  avgResponseMs: number;
  p50ResponseMs: number;
  p95ResponseMs: number;
  p99ResponseMs: number;
  throughput: number;
  errorRate: number;
  successRate: number;
  timeSeries: TimeSeriesDataPoint[];
}

export interface GeographicMetrics {
  topCountries: Array<{
    country: string;
    code: string;
    users: number;
    requests: number;
    revenue: number;
  }>;
  topCities: Array<{
    city: string;
    country: string;
    users: number;
  }>;
}

export interface ToolMetrics {
  name: string;
  invocations: number;
  avgResponseMs: number;
  errorRate: number;
  trend: number;
  successRate: number;
}

export interface AnomalyAlert {
  id: string;
  type: 'spike' | 'drop' | 'error_rate' | 'latency';
  severity: 'low' | 'medium' | 'high' | 'critical';
  metric: string;
  message: string;
  value: number;
  threshold: number;
  detectedAt: Date;
  skillId?: string;
  resolved: boolean;
}

export interface InsightRecommendation {
  id: string;
  type: 'optimization' | 'opportunity' | 'warning';
  title: string;
  description: string;
  impact: 'low' | 'medium' | 'high';
  actionUrl?: string;
  metric?: string;
  data?: Record<string, unknown>;
}

export interface CreatorAnalyticsDashboard {
  // Summary Cards
  summary: {
    totalRevenue: number;
    revenueTrend: number;
    totalDownloads: number;
    downloadsTrend: number;
    totalInvocations: number;
    invocationsTrend: number;
    avgRating: number;
    ratingTrend: number;
    activeUsers: number;
    activeUsersTrend: number;
  };

  // Performance
  performance: PerformanceMetrics;

  // Revenue Breakdown
  revenue: {
    total: number;
    bySkill: Array<{ skillId: string; skillName: string; revenue: number; percentage: number }>;
    byType: Array<{ type: string; revenue: number; percentage: number }>;
    timeSeries: TimeSeriesDataPoint[];
    projectedMonthly: number;
  };

  // User Engagement
  engagement: {
    dailyActiveUsers: number;
    weeklyActiveUsers: number;
    monthlyActiveUsers: number;
    avgSessionDuration: number;
    retentionRate: number;
    churrnRate: number;
  };

  // Geographic Distribution
  geographic: GeographicMetrics;

  // Tool Usage
  toolMetrics: ToolMetrics[];

  // Alerts & Insights
  alerts: AnomalyAlert[];
  insights: InsightRecommendation[];

  // Top Skills
  topSkills: Array<{
    skillId: string;
    skillName: string;
    downloads: number;
    revenue: number;
    rating: number;
    trend: number;
  }>;
}

// ============================================================================
// Analytics Dashboard Service
// ============================================================================

export class AnalyticsDashboardService {
  /**
   * Get comprehensive creator dashboard
   */
  async getCreatorDashboard(
    userId: string,
    filters: DashboardFilters
  ): Promise<CreatorAnalyticsDashboard> {
    const dateRange = this.getDateRange(filters.period, filters.startDate, filters.endDate);
    const previousRange = this.getPreviousDateRange(dateRange);

    // Get user's skills
    const skills = await prisma.skill.findMany({
      where: {
        authorId: userId,
        ...(filters.skillIds && { id: { in: filters.skillIds } }),
      },
      include: {
        reviews: { select: { rating: true } },
      },
    });

    const skillIds = skills.map(s => s.id);

    // Parallel data fetching
    const [
      currentRevenue,
      previousRevenue,
      currentDownloads,
      previousDownloads,
      currentInvocations,
      previousInvocations,
      performanceData,
      geographicData,
      toolData,
      alerts,
      insights,
    ] = await Promise.all([
      this.getRevenueMetrics(skillIds, dateRange),
      this.getRevenueMetrics(skillIds, previousRange),
      this.getDownloadMetrics(skillIds, dateRange),
      this.getDownloadMetrics(skillIds, previousRange),
      this.getInvocationMetrics(skillIds, dateRange),
      this.getInvocationMetrics(skillIds, previousRange),
      this.getPerformanceMetrics(skillIds, dateRange),
      this.getGeographicMetrics(skillIds, dateRange),
      this.getToolMetrics(skillIds, dateRange),
      this.detectAnomalies(skillIds, dateRange),
      this.generateInsights(skills, dateRange),
    ]);

    // Calculate trends
    const revenueTrend = this.calculateTrend(currentRevenue.total, previousRevenue.total);
    const downloadsTrend = this.calculateTrend(currentDownloads.total, previousDownloads.total);
    const invocationsTrend = this.calculateTrend(currentInvocations.total, previousInvocations.total);

    // Calculate average rating
    const allRatings = skills.flatMap(s => s.reviews.map(r => r.rating));
    const avgRating = allRatings.length > 0
      ? allRatings.reduce((a, b) => a + b, 0) / allRatings.length
      : 0;

    // Calculate engagement metrics
    const engagement = await this.getEngagementMetrics(skillIds, dateRange);

    // Build skill summaries
    const topSkills = await Promise.all(
      skills.slice(0, 10).map(async (skill) => {
        const skillRevenue = await this.getSkillRevenue(skill.id, dateRange);
        const skillRating = skill.reviews.length > 0
          ? skill.reviews.reduce((sum, r) => sum + r.rating, 0) / skill.reviews.length
          : 0;

        return {
          skillId: skill.id,
          skillName: skill.name,
          downloads: skill.downloadCount,
          revenue: skillRevenue,
          rating: Math.round(skillRating * 10) / 10,
          trend: 0,
        };
      })
    );

    // Sort by revenue
    topSkills.sort((a, b) => b.revenue - a.revenue);

    return {
      summary: {
        totalRevenue: currentRevenue.total,
        revenueTrend,
        totalDownloads: currentDownloads.total,
        downloadsTrend,
        totalInvocations: currentInvocations.total,
        invocationsTrend,
        avgRating: Math.round(avgRating * 10) / 10,
        ratingTrend: 0,
        activeUsers: engagement.monthlyActiveUsers,
        activeUsersTrend: 0,
      },
      performance: performanceData,
      revenue: {
        total: currentRevenue.total,
        bySkill: currentRevenue.bySkill,
        byType: currentRevenue.byType,
        timeSeries: currentRevenue.timeSeries,
        projectedMonthly: this.projectMonthlyRevenue(currentRevenue.timeSeries),
      },
      engagement,
      geographic: geographicData,
      toolMetrics: toolData,
      alerts,
      insights,
      topSkills,
    };
  }

  /**
   * Get real-time metrics
   */
  async getRealTimeMetrics(skillIds: string[]): Promise<RealTimeMetrics> {
    const now = new Date();
    const oneMinuteAgo = new Date(now.getTime() - 60 * 1000);
    const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);

    // Get recent events
    const recentEvents = await prisma.skillEventLog.findMany({
      where: {
        skillId: { in: skillIds },
        timestamp: { gte: fifteenMinutesAgo },
      },
      select: {
        skillId: true,
        userId: true,
        eventType: true,
        eventData: true,
        timestamp: true,
      },
    });

    // Count active users (unique users in last 15 minutes)
    const activeUsers = new Set(recentEvents.filter(e => e.userId).map(e => e.userId)).size;

    // Calculate requests per minute (from last minute)
    const lastMinuteEvents = recentEvents.filter(e => e.timestamp >= oneMinuteAgo);
    const requestsPerMinute = lastMinuteEvents.length;

    // Calculate average response time
    const responseTimes = lastMinuteEvents
      .map(e => (e.eventData as { durationMs?: number })?.durationMs)
      .filter((t): t is number => typeof t === 'number');
    const avgResponseMs = responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;

    // Calculate error rate
    const errors = lastMinuteEvents.filter(e => e.eventType === 'ERROR').length;
    const errorRate = lastMinuteEvents.length > 0 ? errors / lastMinuteEvents.length : 0;

    // Get top skills right now
    const skillCounts = new Map<string, number>();
    for (const event of lastMinuteEvents) {
      skillCounts.set(event.skillId, (skillCounts.get(event.skillId) || 0) + 1);
    }

    const skillNames = await prisma.skill.findMany({
      where: { id: { in: Array.from(skillCounts.keys()) } },
      select: { id: true, name: true },
    });
    const skillNameMap = new Map(skillNames.map(s => [s.id, s.name]));

    const topSkillsNow = Array.from(skillCounts.entries())
      .map(([skillId, requests]) => ({
        skillId,
        skillName: skillNameMap.get(skillId) || skillId,
        requests,
      }))
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 5);

    return {
      activeUsers,
      requestsPerMinute,
      avgResponseMs: Math.round(avgResponseMs),
      errorRate: Math.round(errorRate * 10000) / 100,
      topSkillsNow,
    };
  }

  /**
   * Detect anomalies in metrics
   */
  async detectAnomalies(
    skillIds: string[],
    dateRange: { start: Date; end: Date }
  ): Promise<AnomalyAlert[]> {
    const alerts: AnomalyAlert[] = [];

    // Get hourly metrics for the period
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId: { in: skillIds },
        timestamp: { gte: dateRange.start, lte: dateRange.end },
      },
      select: {
        skillId: true,
        eventType: true,
        eventData: true,
        timestamp: true,
      },
    });

    // Group by hour
    const hourlyMetrics = new Map<string, {
      requests: number;
      errors: number;
      totalLatency: number;
      latencyCount: number;
    }>();

    for (const event of events) {
      const hour = new Date(event.timestamp).toISOString().slice(0, 13);
      const existing = hourlyMetrics.get(hour) || { requests: 0, errors: 0, totalLatency: 0, latencyCount: 0 };
      
      existing.requests++;
      if (event.eventType === 'ERROR') existing.errors++;
      
      const latency = (event.eventData as { durationMs?: number })?.durationMs;
      if (typeof latency === 'number') {
        existing.totalLatency += latency;
        existing.latencyCount++;
      }
      
      hourlyMetrics.set(hour, existing);
    }

    // Calculate baselines
    const metricsArray = Array.from(hourlyMetrics.values());
    if (metricsArray.length < 3) return alerts;

    const avgRequests = metricsArray.reduce((a, b) => a + b.requests, 0) / metricsArray.length;
    const avgErrors = metricsArray.reduce((a, b) => a + b.errors, 0) / metricsArray.length;

    // Check for anomalies in the most recent hour
    const sortedHours = Array.from(hourlyMetrics.keys()).sort();
    const latestHour = sortedHours[sortedHours.length - 1];
    const latestMetrics = hourlyMetrics.get(latestHour)!;

    // Traffic spike detection
    if (latestMetrics.requests > avgRequests * 2) {
      alerts.push({
        id: `spike-${Date.now()}`,
        type: 'spike',
        severity: latestMetrics.requests > avgRequests * 5 ? 'high' : 'medium',
        metric: 'requests',
        message: `Traffic spike detected: ${latestMetrics.requests} requests (${Math.round(latestMetrics.requests / avgRequests * 100)}% of average)`,
        value: latestMetrics.requests,
        threshold: avgRequests * 2,
        detectedAt: new Date(),
        resolved: false,
      });
    }

    // Traffic drop detection
    if (latestMetrics.requests < avgRequests * 0.3 && avgRequests > 10) {
      alerts.push({
        id: `drop-${Date.now()}`,
        type: 'drop',
        severity: 'medium',
        metric: 'requests',
        message: `Traffic drop detected: ${latestMetrics.requests} requests (${Math.round(latestMetrics.requests / avgRequests * 100)}% of average)`,
        value: latestMetrics.requests,
        threshold: avgRequests * 0.3,
        detectedAt: new Date(),
        resolved: false,
      });
    }

    // Error rate spike
    const errorRate = latestMetrics.requests > 0 ? latestMetrics.errors / latestMetrics.requests : 0;
    const avgErrorRate = avgRequests > 0 ? avgErrors / avgRequests : 0;
    
    if (errorRate > 0.1 && errorRate > avgErrorRate * 2) {
      alerts.push({
        id: `error-${Date.now()}`,
        type: 'error_rate',
        severity: errorRate > 0.25 ? 'critical' : errorRate > 0.15 ? 'high' : 'medium',
        metric: 'error_rate',
        message: `High error rate: ${Math.round(errorRate * 100)}% (normal: ${Math.round(avgErrorRate * 100)}%)`,
        value: errorRate,
        threshold: 0.1,
        detectedAt: new Date(),
        resolved: false,
      });
    }

    // Latency spike
    if (latestMetrics.latencyCount > 0) {
      const avgLatency = latestMetrics.totalLatency / latestMetrics.latencyCount;
      const overallAvgLatency = metricsArray
        .filter(m => m.latencyCount > 0)
        .reduce((sum, m) => sum + m.totalLatency / m.latencyCount, 0) / metricsArray.length;

      if (avgLatency > overallAvgLatency * 2 && avgLatency > 500) {
        alerts.push({
          id: `latency-${Date.now()}`,
          type: 'latency',
          severity: avgLatency > 2000 ? 'high' : 'medium',
          metric: 'response_time',
          message: `High latency detected: ${Math.round(avgLatency)}ms (normal: ${Math.round(overallAvgLatency)}ms)`,
          value: avgLatency,
          threshold: overallAvgLatency * 2,
          detectedAt: new Date(),
          resolved: false,
        });
      }
    }

    return alerts;
  }

  /**
   * Generate AI-powered insights
   */
  async generateInsights(
    skills: Array<{ id: string; name: string; downloadCount: number; reviews: Array<{ rating: number }> }>,
    _dateRange: { start: Date; end: Date }
  ): Promise<InsightRecommendation[]> {
    const insights: InsightRecommendation[] = [];

    // Analyze each skill
    for (const skill of skills) {
      // Low rating alert
      const avgRating = skill.reviews.length > 0
        ? skill.reviews.reduce((sum, r) => sum + r.rating, 0) / skill.reviews.length
        : null;

      if (avgRating !== null && avgRating < 3.5 && skill.reviews.length >= 5) {
        insights.push({
          id: `rating-${skill.id}`,
          type: 'warning',
          title: `${skill.name} has low ratings`,
          description: `Average rating is ${avgRating.toFixed(1)} stars. Review user feedback to identify improvement areas.`,
          impact: avgRating < 3 ? 'high' : 'medium',
          metric: 'rating',
          data: { avgRating, reviewCount: skill.reviews.length },
        });
      }

      // High download but low engagement
      if (skill.downloadCount > 100 && skill.reviews.length < 5) {
        insights.push({
          id: `reviews-${skill.id}`,
          type: 'opportunity',
          title: `${skill.name} could benefit from more reviews`,
          description: `With ${skill.downloadCount} downloads but only ${skill.reviews.length} reviews, consider prompting users for feedback.`,
          impact: 'medium',
          metric: 'reviews',
          data: { downloads: skill.downloadCount, reviews: skill.reviews.length },
        });
      }
    }

    if (skills.length > 1) {
      // Find best performing skill
      const bestSkill = skills.reduce((best, s) => 
        s.downloadCount > best.downloadCount ? s : best
      );
      
      insights.push({
        id: 'best-skill',
        type: 'optimization',
        title: `${bestSkill.name} is your top performer`,
        description: `Consider creating similar skills or expanding its functionality to maximize growth.`,
        impact: 'medium',
        data: { skillId: bestSkill.id, downloads: bestSkill.downloadCount },
      });
    }

    // Seasonal opportunity
    const now = new Date();
    const month = now.getMonth();
    if (month === 0 || month === 8) { // January or September
      insights.push({
        id: 'seasonal',
        type: 'opportunity',
        title: 'High activity season approaching',
        description: 'Developer activity typically increases at the start of the year and after summer. Great time to publish updates!',
        impact: 'low',
      });
    }

    return insights;
  }

  // ============================================================================
  // Helper Methods
  // ============================================================================

  private async getRevenueMetrics(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<{
    total: number;
    bySkill: Array<{ skillId: string; skillName: string; revenue: number; percentage: number }>;
    byType: Array<{ type: string; revenue: number; percentage: number }>;
    timeSeries: TimeSeriesDataPoint[];
  }> {
    const purchases = await prisma.purchase.findMany({
      where: {
        skillId: { in: skillIds },
        status: 'ACTIVE',
        createdAt: { gte: range.start, lte: range.end },
      },
      include: {
        skill: { select: { name: true } },
      },
    });

    const total = purchases.reduce((sum, p) => sum + Number(p.creatorEarnings), 0);

    // By skill
    const bySkillMap = new Map<string, { name: string; revenue: number }>();
    for (const purchase of purchases) {
      const existing = bySkillMap.get(purchase.skillId) || { name: purchase.skill.name, revenue: 0 };
      existing.revenue += Number(purchase.creatorEarnings);
      bySkillMap.set(purchase.skillId, existing);
    }

    const bySkill = Array.from(bySkillMap.entries())
      .map(([skillId, data]) => ({
        skillId,
        skillName: data.name,
        revenue: data.revenue,
        percentage: total > 0 ? Math.round((data.revenue / total) * 100) : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    // By type
    const byTypeMap = new Map<string, number>();
    for (const purchase of purchases) {
      const type = purchase.type;
      byTypeMap.set(type, (byTypeMap.get(type) || 0) + Number(purchase.creatorEarnings));
    }

    const byType = Array.from(byTypeMap.entries())
      .map(([type, revenue]) => ({
        type,
        revenue,
        percentage: total > 0 ? Math.round((revenue / total) * 100) : 0,
      }));

    // Time series
    const dailyRevenue = new Map<string, number>();
    for (const purchase of purchases) {
      const day = purchase.createdAt.toISOString().split('T')[0];
      dailyRevenue.set(day, (dailyRevenue.get(day) || 0) + Number(purchase.creatorEarnings));
    }

    const timeSeries = Array.from(dailyRevenue.entries())
      .map(([day, value]) => ({ timestamp: new Date(day), value }))
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    return { total, bySkill, byType, timeSeries };
  }

  private async getDownloadMetrics(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<{ total: number }> {
    const count = await prisma.skillEventLog.count({
      where: {
        skillId: { in: skillIds },
        eventType: 'DOWNLOAD',
        timestamp: { gte: range.start, lte: range.end },
      },
    });

    return { total: count };
  }

  private async getInvocationMetrics(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<{ total: number }> {
    const count = await prisma.skillEventLog.count({
      where: {
        skillId: { in: skillIds },
        eventType: 'TOOL_INVOCATION',
        timestamp: { gte: range.start, lte: range.end },
      },
    });

    return { total: count };
  }

  private async getPerformanceMetrics(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<PerformanceMetrics> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId: { in: skillIds },
        eventType: 'TOOL_INVOCATION',
        timestamp: { gte: range.start, lte: range.end },
      },
      select: { eventData: true, timestamp: true },
    });

    const responseTimes = events
      .map(e => (e.eventData as { durationMs?: number })?.durationMs)
      .filter((t): t is number => typeof t === 'number')
      .sort((a, b) => a - b);

    const errorCount = await prisma.skillEventLog.count({
      where: {
        skillId: { in: skillIds },
        eventType: 'ERROR',
        timestamp: { gte: range.start, lte: range.end },
      },
    });

    const total = events.length;
    const errorRate = total > 0 ? errorCount / total : 0;
    const successRate = 1 - errorRate;

    // Calculate percentiles
    const p50 = responseTimes[Math.floor(responseTimes.length * 0.5)] || 0;
    const p95 = responseTimes[Math.floor(responseTimes.length * 0.95)] || 0;
    const p99 = responseTimes[Math.floor(responseTimes.length * 0.99)] || 0;
    const avg = responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : 0;

    // Calculate throughput (requests per second)
    const durationMs = range.end.getTime() - range.start.getTime();
    const throughput = durationMs > 0 ? (total / durationMs) * 1000 : 0;

    // Time series
    const hourlyMetrics = new Map<string, number[]>();
    for (const event of events) {
      const hour = new Date(event.timestamp).toISOString().slice(0, 13);
      const latency = (event.eventData as { durationMs?: number })?.durationMs;
      if (typeof latency === 'number') {
        const existing = hourlyMetrics.get(hour) || [];
        existing.push(latency);
        hourlyMetrics.set(hour, existing);
      }
    }

    const timeSeries = Array.from(hourlyMetrics.entries())
      .map(([hour, latencies]) => ({
        timestamp: new Date(hour + ':00:00Z'),
        value: latencies.reduce((a, b) => a + b, 0) / latencies.length,
      }))
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    return {
      avgResponseMs: Math.round(avg),
      p50ResponseMs: Math.round(p50),
      p95ResponseMs: Math.round(p95),
      p99ResponseMs: Math.round(p99),
      throughput: Math.round(throughput * 100) / 100,
      errorRate: Math.round(errorRate * 10000) / 100,
      successRate: Math.round(successRate * 10000) / 100,
      timeSeries,
    };
  }

  private async getGeographicMetrics(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<GeographicMetrics> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId: { in: skillIds },
        timestamp: { gte: range.start, lte: range.end },
        country: { not: null },
      },
      select: { country: true, userId: true },
    });

    const countryStats = new Map<string, { users: Set<string | null>; requests: number }>();
    for (const event of events) {
      const country = event.country || 'Unknown';
      const existing = countryStats.get(country) || { users: new Set(), requests: 0 };
      existing.users.add(event.userId);
      existing.requests++;
      countryStats.set(country, existing);
    }

    const topCountries = Array.from(countryStats.entries())
      .map(([country, stats]) => ({
        country,
        code: this.getCountryCode(country),
        users: stats.users.size,
        requests: stats.requests,
        revenue: 0, // Would be populated from purchases
      }))
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 10);

    return {
      topCountries,
      topCities: [], // Would require city data
    };
  }

  private async getToolMetrics(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<ToolMetrics[]> {
    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId: { in: skillIds },
        eventType: { in: ['TOOL_INVOCATION', 'ERROR'] },
        timestamp: { gte: range.start, lte: range.end },
      },
      select: { eventType: true, eventData: true },
    });

    const toolStats = new Map<string, {
      invocations: number;
      errors: number;
      totalLatency: number;
      latencyCount: number;
    }>();

    for (const event of events) {
      const toolName = (event.eventData as { toolName?: string })?.toolName || 'unknown';
      const existing = toolStats.get(toolName) || {
        invocations: 0,
        errors: 0,
        totalLatency: 0,
        latencyCount: 0,
      };

      if (event.eventType === 'TOOL_INVOCATION') {
        existing.invocations++;
        const latency = (event.eventData as { durationMs?: number })?.durationMs;
        if (typeof latency === 'number') {
          existing.totalLatency += latency;
          existing.latencyCount++;
        }
      } else if (event.eventType === 'ERROR') {
        existing.errors++;
      }

      toolStats.set(toolName, existing);
    }

    return Array.from(toolStats.entries())
      .map(([name, stats]) => ({
        name,
        invocations: stats.invocations,
        avgResponseMs: stats.latencyCount > 0
          ? Math.round(stats.totalLatency / stats.latencyCount)
          : 0,
        errorRate: stats.invocations > 0
          ? Math.round((stats.errors / stats.invocations) * 10000) / 100
          : 0,
        trend: 0,
        successRate: stats.invocations > 0
          ? Math.round(((stats.invocations - stats.errors) / stats.invocations) * 10000) / 100
          : 100,
      }))
      .sort((a, b) => b.invocations - a.invocations);
  }

  private async getEngagementMetrics(
    skillIds: string[],
    range: { start: Date; end: Date }
  ): Promise<{
    dailyActiveUsers: number;
    weeklyActiveUsers: number;
    monthlyActiveUsers: number;
    avgSessionDuration: number;
    retentionRate: number;
    churrnRate: number;
  }> {
    const now = new Date();
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const oneWeekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const events = await prisma.skillEventLog.findMany({
      where: {
        skillId: { in: skillIds },
        timestamp: { gte: range.start, lte: range.end },
        userId: { not: null },
      },
      select: { userId: true, timestamp: true },
    });

    const dailyUsers = new Set(
      events.filter(e => e.timestamp >= oneDayAgo).map(e => e.userId)
    );
    const weeklyUsers = new Set(
      events.filter(e => e.timestamp >= oneWeekAgo).map(e => e.userId)
    );
    const monthlyUsers = new Set(events.map(e => e.userId));

    return {
      dailyActiveUsers: dailyUsers.size,
      weeklyActiveUsers: weeklyUsers.size,
      monthlyActiveUsers: monthlyUsers.size,
      avgSessionDuration: 0, // Would require session tracking
      retentionRate: 0, // Would require cohort analysis
      churrnRate: 0, // Would require historical comparison
    };
  }

  private async getSkillRevenue(skillId: string, range: { start: Date; end: Date }): Promise<number> {
    const purchases = await prisma.purchase.findMany({
      where: {
        skillId,
        status: 'ACTIVE',
        createdAt: { gte: range.start, lte: range.end },
      },
      select: { creatorEarnings: true },
    });

    return purchases.reduce((sum, p) => sum + Number(p.creatorEarnings), 0);
  }

  private getDateRange(
    period: AnalyticsPeriod,
    startDate?: string,
    endDate?: string
  ): { start: Date; end: Date } {
    const end = endDate ? new Date(endDate) : new Date();
    let start: Date;

    if (startDate) {
      start = new Date(startDate);
    } else {
      switch (period) {
        case 'HOURLY':
          start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
          break;
        case 'DAILY':
          start = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000);
          break;
        case 'WEEKLY':
          start = new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
          break;
        case 'MONTHLY':
          start = new Date(end.getTime() - 365 * 24 * 60 * 60 * 1000);
          break;
      }
    }

    return { start, end };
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

  private projectMonthlyRevenue(timeSeries: TimeSeriesDataPoint[]): number {
    if (timeSeries.length === 0) return 0;
    
    const totalRevenue = timeSeries.reduce((sum, dp) => sum + dp.value, 0);
    const days = timeSeries.length;
    const dailyAvg = totalRevenue / days;
    
    return Math.round(dailyAvg * 30);
  }

  private getCountryCode(country: string): string {
    const codes: Record<string, string> = {
      'United States': 'US',
      'United Kingdom': 'GB',
      'Germany': 'DE',
      'France': 'FR',
      'Japan': 'JP',
      'China': 'CN',
      'India': 'IN',
      'Brazil': 'BR',
      'Canada': 'CA',
      'Australia': 'AU',
    };
    return codes[country] || country.slice(0, 2).toUpperCase();
  }
}

export const analyticsDashboardService = new AnalyticsDashboardService();
