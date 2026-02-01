'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  MetricsCard,
  MetricsGrid,
  LineChart,
  BarChart,
  DonutChart,
  AlertsPanel,
  InsightsPanel,
  RealTimeWidget,
  GeoMap,
  ToolsTable,
} from '@/components/analytics';
import { 
  Activity, 
  DollarSign, 
  Download, 
  Star,
  Users,
  RefreshCw,
} from 'lucide-react';

// Mock data for demonstration
const mockDashboardData = {
  summary: {
    totalRevenue: 12450,
    revenueTrend: 15.3,
    totalDownloads: 8420,
    downloadsTrend: 8.7,
    totalInvocations: 145230,
    invocationsTrend: 23.5,
    avgRating: 4.6,
    ratingTrend: 0.2,
    activeUsers: 1234,
    activeUsersTrend: 12.1,
  },
  performance: {
    avgResponseMs: 245,
    p50ResponseMs: 180,
    p95ResponseMs: 450,
    p99ResponseMs: 890,
    throughput: 15.3,
    errorRate: 0.8,
    successRate: 99.2,
    timeSeries: Array.from({ length: 30 }, (_, i) => ({
      timestamp: new Date(Date.now() - (29 - i) * 24 * 60 * 60 * 1000),
      value: 200 + Math.random() * 100,
    })),
  },
  revenue: {
    total: 12450,
    bySkill: [
      { skillId: '1', skillName: 'Code Analyzer Pro', revenue: 4500, percentage: 36 },
      { skillId: '2', skillName: 'Test Generator', revenue: 3200, percentage: 26 },
      { skillId: '3', skillName: 'Doc Writer', revenue: 2400, percentage: 19 },
      { skillId: '4', skillName: 'API Helper', revenue: 1550, percentage: 12 },
      { skillId: '5', skillName: 'Debug Assistant', revenue: 800, percentage: 7 },
    ],
    byType: [
      { type: 'SUBSCRIPTION', revenue: 7800, percentage: 63 },
      { type: 'ONE_TIME', revenue: 3200, percentage: 26 },
      { type: 'USAGE_BASED', revenue: 1450, percentage: 11 },
    ],
    timeSeries: Array.from({ length: 30 }, (_, i) => ({
      timestamp: new Date(Date.now() - (29 - i) * 24 * 60 * 60 * 1000),
      value: 300 + Math.random() * 200,
    })),
    projectedMonthly: 15200,
  },
  geographic: {
    topCountries: [
      { country: 'United States', code: 'US', users: 4520, requests: 89000, revenue: 6200 },
      { country: 'Germany', code: 'DE', users: 1230, requests: 23000, revenue: 1800 },
      { country: 'United Kingdom', code: 'GB', users: 980, requests: 18000, revenue: 1400 },
      { country: 'Canada', code: 'CA', users: 750, requests: 14000, revenue: 1100 },
      { country: 'France', code: 'FR', users: 620, requests: 11000, revenue: 850 },
      { country: 'Japan', code: 'JP', users: 540, requests: 9500, revenue: 720 },
      { country: 'Australia', code: 'AU', users: 480, requests: 8200, revenue: 650 },
      { country: 'Netherlands', code: 'NL', users: 320, requests: 5800, revenue: 420 },
    ],
    topCities: [],
  },
  toolMetrics: [
    { name: 'analyzeCode', invocations: 45230, avgResponseMs: 320, errorRate: 0.5, trend: 12, successRate: 99.5 },
    { name: 'generateTests', invocations: 32100, avgResponseMs: 580, errorRate: 1.2, trend: 8, successRate: 98.8 },
    { name: 'writeDocumentation', invocations: 28400, avgResponseMs: 420, errorRate: 0.3, trend: 15, successRate: 99.7 },
    { name: 'suggestFixes', invocations: 21300, avgResponseMs: 280, errorRate: 0.8, trend: -3, successRate: 99.2 },
    { name: 'reviewPR', invocations: 18200, avgResponseMs: 750, errorRate: 2.1, trend: 5, successRate: 97.9 },
  ],
  alerts: [
    {
      id: '1',
      type: 'spike' as const,
      severity: 'medium' as const,
      metric: 'requests',
      message: 'Traffic spike detected on Code Analyzer Pro - 3x normal volume',
      value: 1500,
      threshold: 500,
      detectedAt: new Date(Date.now() - 30 * 60 * 1000),
      resolved: false,
    },
    {
      id: '2',
      type: 'latency' as const,
      severity: 'low' as const,
      metric: 'response_time',
      message: 'Elevated latency on Test Generator - avg 580ms vs 400ms baseline',
      value: 580,
      threshold: 400,
      detectedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      resolved: false,
    },
  ],
  insights: [
    {
      id: '1',
      type: 'opportunity' as const,
      title: 'Growing demand in Germany',
      description: 'German users have grown 45% this month. Consider localizing documentation and adding EUR pricing.',
      impact: 'high' as const,
    },
    {
      id: '2',
      type: 'optimization' as const,
      title: 'Test Generator could be faster',
      description: 'P95 latency is 580ms. Consider caching common test patterns to reduce to <400ms.',
      impact: 'medium' as const,
    },
    {
      id: '3',
      type: 'warning' as const,
      title: 'Debug Assistant has low ratings',
      description: 'Average rating is 3.8 stars with 12 reviews. Consider reviewing recent feedback for improvement areas.',
      impact: 'medium' as const,
    },
  ],
  topSkills: [
    { skillId: '1', skillName: 'Code Analyzer Pro', downloads: 3200, revenue: 4500, rating: 4.8, trend: 15 },
    { skillId: '2', skillName: 'Test Generator', downloads: 2400, revenue: 3200, rating: 4.5, trend: 8 },
    { skillId: '3', skillName: 'Doc Writer', downloads: 1800, revenue: 2400, rating: 4.7, trend: 12 },
  ],
  engagement: {
    dailyActiveUsers: 420,
    weeklyActiveUsers: 1890,
    monthlyActiveUsers: 5230,
    avgSessionDuration: 12.5,
    retentionRate: 68,
    churrnRate: 4.2,
  },
};

const mockRealTimeMetrics = {
  activeUsers: 42,
  requestsPerMinute: 156,
  avgResponseMs: 234,
  errorRate: 0.5,
  topSkillsNow: [
    { skillId: '1', skillName: 'Code Analyzer Pro', requests: 45 },
    { skillId: '2', skillName: 'Test Generator', requests: 32 },
    { skillId: '3', skillName: 'Doc Writer', requests: 28 },
  ],
};

type Period = 'DAILY' | 'WEEKLY' | 'MONTHLY';

export default function AnalyticsDashboard() {
  const [period, setPeriod] = useState<Period>('WEEKLY');
  const [loading, setLoading] = useState(false);
  const [data] = useState(mockDashboardData);
  const [realTimeData, setRealTimeData] = useState(mockRealTimeMetrics);

  const refreshData = useCallback(() => {
    setLoading(true);
    // Simulate API call
    setTimeout(() => {
      setLoading(false);
    }, 1000);
  }, []);

  const refreshRealTime = useCallback(() => {
    // Simulate real-time update
    setRealTimeData(prev => ({
      ...prev,
      activeUsers: prev.activeUsers + Math.floor(Math.random() * 5) - 2,
      requestsPerMinute: prev.requestsPerMinute + Math.floor(Math.random() * 20) - 10,
      avgResponseMs: prev.avgResponseMs + Math.floor(Math.random() * 50) - 25,
    }));
  }, []);

  useEffect(() => {
    refreshData();
  }, [period, refreshData]);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-7xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
              Analytics Dashboard
            </h1>
            <p className="text-gray-600 dark:text-gray-400 mt-1">
              Track your skills performance and revenue
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-1">
              {(['DAILY', 'WEEKLY', 'MONTHLY'] as Period[]).map(p => (
                <button
                  key={p}
                  onClick={() => setPeriod(p)}
                  className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${
                    period === p
                      ? 'bg-blue-500 text-white'
                      : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  {p.charAt(0) + p.slice(1).toLowerCase()}
                </button>
              ))}
            </div>
            <button
              onClick={refreshData}
              className="p-2 rounded-lg bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Real-time Widget + Summary Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-4 mb-6">
          <RealTimeWidget
            metrics={realTimeData}
            onRefresh={refreshRealTime}
            className="lg:col-span-1"
          />
          <div className="lg:col-span-3">
            <MetricsGrid columns={4}>
              <MetricsCard
                title="Total Revenue"
                value={data.summary.totalRevenue}
                change={data.summary.revenueTrend}
                icon={<DollarSign className="w-5 h-5" />}
                format="currency"
                loading={loading}
              />
              <MetricsCard
                title="Downloads"
                value={data.summary.totalDownloads}
                change={data.summary.downloadsTrend}
                icon={<Download className="w-5 h-5" />}
                loading={loading}
              />
              <MetricsCard
                title="Invocations"
                value={data.summary.totalInvocations}
                change={data.summary.invocationsTrend}
                icon={<Activity className="w-5 h-5" />}
                loading={loading}
              />
              <MetricsCard
                title="Avg Rating"
                value={data.summary.avgRating}
                change={data.summary.ratingTrend}
                icon={<Star className="w-5 h-5" />}
                loading={loading}
              />
            </MetricsGrid>
          </div>
        </div>

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <LineChart
            title="Revenue Over Time"
            data={data.revenue.timeSeries}
            height={240}
            color="#10B981"
            format="currency"
            loading={loading}
          />
          <LineChart
            title="Response Time (P50)"
            data={data.performance.timeSeries}
            height={240}
            color="#3B82F6"
            format="ms"
            loading={loading}
          />
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          <DonutChart
            title="Revenue by Skill"
            data={data.revenue.bySkill.map(s => ({
              label: s.skillName,
              value: s.revenue,
            }))}
            centerValue={`$${(data.revenue.total / 1000).toFixed(1)}k`}
            centerLabel="Total"
            format="currency"
            loading={loading}
          />
          <DonutChart
            title="Revenue by Type"
            data={data.revenue.byType.map(t => ({
              label: t.type.replace('_', ' '),
              value: t.revenue,
            }))}
            centerValue={`$${(data.revenue.projectedMonthly / 1000).toFixed(1)}k`}
            centerLabel="Projected"
            format="currency"
            loading={loading}
          />
          <BarChart
            title="Top Skills by Downloads"
            data={data.topSkills.map(s => ({
              label: s.skillName,
              value: s.downloads,
            }))}
            orientation="horizontal"
            loading={loading}
          />
        </div>

        {/* Engagement & Geographic */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <div className="bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700">
            <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4 flex items-center gap-2">
              <Users className="w-4 h-4" />
              User Engagement
            </h3>
            <div className="grid grid-cols-3 gap-4">
              <div className="text-center p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                <div className="text-2xl font-bold text-gray-900 dark:text-white">
                  {data.engagement.dailyActiveUsers}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">DAU</div>
              </div>
              <div className="text-center p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                <div className="text-2xl font-bold text-gray-900 dark:text-white">
                  {data.engagement.weeklyActiveUsers}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">WAU</div>
              </div>
              <div className="text-center p-4 bg-gray-50 dark:bg-gray-700 rounded-lg">
                <div className="text-2xl font-bold text-gray-900 dark:text-white">
                  {data.engagement.monthlyActiveUsers}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">MAU</div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 mt-4">
              <div className="flex items-center justify-between p-3 bg-green-50 dark:bg-green-900/20 rounded-lg">
                <span className="text-sm text-gray-600 dark:text-gray-400">Retention</span>
                <span className="text-lg font-bold text-green-600 dark:text-green-400">
                  {data.engagement.retentionRate}%
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-red-50 dark:bg-red-900/20 rounded-lg">
                <span className="text-sm text-gray-600 dark:text-gray-400">Churn</span>
                <span className="text-lg font-bold text-red-600 dark:text-red-400">
                  {data.engagement.churrnRate}%
                </span>
              </div>
            </div>
          </div>
          <GeoMap
            data={data.geographic.topCountries}
            loading={loading}
          />
        </div>

        {/* Tools & Alerts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
          <ToolsTable
            data={data.toolMetrics}
            loading={loading}
          />
          <AlertsPanel
            alerts={data.alerts}
            onDismiss={(id) => console.log('Dismiss:', id)}
            onResolve={(id) => console.log('Resolve:', id)}
            loading={loading}
          />
        </div>

        {/* Insights */}
        <InsightsPanel
          insights={data.insights}
          onAction={(insight) => console.log('Action:', insight)}
          loading={loading}
        />
      </div>
    </div>
  );
}
