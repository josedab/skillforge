import { z } from 'zod';

export const AnalyticsPeriodSchema = z.enum(['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY']);
export const SkillEventTypeSchema = z.enum([
  'VIEW',
  'DOWNLOAD',
  'INSTALL',
  'UNINSTALL',
  'TOOL_INVOCATION',
  'ERROR',
  'REVIEW',
  'PURCHASE',
]);

export type AnalyticsPeriod = z.infer<typeof AnalyticsPeriodSchema>;
export type SkillEventType = z.infer<typeof SkillEventTypeSchema>;

export interface TimeSeriesDataPoint {
  timestamp: Date;
  value: number;
}

export interface SkillAnalyticsOverview {
  skillId: string;
  period: string;
  
  // Download metrics
  totalDownloads: number;
  downloadsTrend: number; // Percentage change
  downloadsTimeSeries: TimeSeriesDataPoint[];
  
  // Usage metrics
  totalToolInvocations: number;
  invocationsTrend: number;
  invocationsTimeSeries: TimeSeriesDataPoint[];
  uniqueUsers: number;
  
  // Performance metrics
  avgResponseMs: number;
  p95ResponseMs: number;
  errorRate: number;
  
  // Revenue metrics (if paid)
  revenue?: number;
  revenueTrend?: number;
  transactions?: number;
  
  // Geographic distribution
  topCountries: Array<{ country: string; count: number; percentage: number }>;
  
  // Error breakdown
  errorBreakdown: Array<{ errorType: string; count: number; percentage: number }>;
  
  // Tool usage breakdown
  toolUsage: Array<{ toolName: string; invocations: number; avgResponseMs: number }>;
}

export interface CreatorDashboardData {
  userId: string;
  
  // Aggregate metrics
  totalSkills: number;
  totalDownloads: number;
  totalRevenue: number;
  avgRating: number;
  
  // Trends
  downloadsTrend: number;
  revenueTrend: number;
  
  // Per-skill summary
  skillSummaries: Array<{
    skillId: string;
    skillName: string;
    downloads: number;
    revenue: number;
    rating: number;
    trend: number;
  }>;
  
  // Time series
  revenueTimeSeries: TimeSeriesDataPoint[];
  downloadsTimeSeries: TimeSeriesDataPoint[];
}

export interface TrackEventInput {
  skillId: string;
  eventType: SkillEventType;
  eventData?: Record<string, unknown>;
  userId?: string;
  ipAddress?: string;
  userAgent?: string;
  country?: string;
}

export interface AnalyticsQuery {
  skillId?: string;
  period: AnalyticsPeriod;
  startDate?: Date;
  endDate?: Date;
}

export interface RevenueReport {
  skillId: string;
  period: string;
  grossRevenue: number;
  platformFee: number;
  creatorEarnings: number;
  transactions: number;
  refunds: number;
  refundAmount: number;
}
