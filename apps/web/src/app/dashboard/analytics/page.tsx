'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  Download,
  Star,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Calendar,
  BarChart3,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react';

interface SkillStat {
  name: string;
  downloads: number;
  revenue: number;
  rating: number;
  change: number;
}

interface TimeSeriesData {
  date: string;
  downloads: number;
  revenue: number;
}

const MOCK_TIME_SERIES: TimeSeriesData[] = [
  { date: '2026-01-01', downloads: 120, revenue: 45.50 },
  { date: '2026-01-02', downloads: 145, revenue: 52.00 },
  { date: '2026-01-03', downloads: 98, revenue: 38.25 },
  { date: '2026-01-04', downloads: 167, revenue: 61.00 },
  { date: '2026-01-05', downloads: 189, revenue: 72.50 },
  { date: '2026-01-06', downloads: 134, revenue: 49.00 },
  { date: '2026-01-07', downloads: 156, revenue: 58.75 },
  { date: '2026-01-08', downloads: 201, revenue: 78.00 },
  { date: '2026-01-09', downloads: 178, revenue: 65.50 },
  { date: '2026-01-10', downloads: 223, revenue: 89.25 },
  { date: '2026-01-11', downloads: 198, revenue: 74.00 },
  { date: '2026-01-12', downloads: 245, revenue: 95.50 },
  { date: '2026-01-13', downloads: 267, revenue: 102.00 },
  { date: '2026-01-14', downloads: 234, revenue: 88.75 },
];

const MOCK_SKILL_STATS: SkillStat[] = [
  { name: '@yourname/api-connector', downloads: 5234, revenue: 1523.50, rating: 4.9, change: 12.5 },
  { name: '@yourname/test-helper', downloads: 892, revenue: 0, rating: 4.6, change: -3.2 },
  { name: '@yourname/legacy-helper', downloads: 1245, revenue: 324.00, rating: 3.8, change: -8.4 },
];

export default function AnalyticsPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [timeRange, setTimeRange] = useState('14d');

  useEffect(() => {
    const token = localStorage.getItem('sf_token');
    if (!token) {
      router.push('/login');
      return;
    }
    setIsLoading(false);
  }, [router]);

  // Calculate totals and trends
  const totalDownloads = MOCK_SKILL_STATS.reduce((sum, s) => sum + s.downloads, 0);
  const totalRevenue = MOCK_SKILL_STATS.reduce((sum, s) => sum + s.revenue, 0);
  const avgRating = MOCK_SKILL_STATS.reduce((sum, s) => sum + s.rating, 0) / MOCK_SKILL_STATS.length;
  
  const recentDownloads = MOCK_TIME_SERIES.slice(-7).reduce((sum, d) => sum + d.downloads, 0);
  const previousDownloads = MOCK_TIME_SERIES.slice(0, 7).reduce((sum, d) => sum + d.downloads, 0);
  const downloadTrend = ((recentDownloads - previousDownloads) / previousDownloads) * 100;

  const recentRevenue = MOCK_TIME_SERIES.slice(-7).reduce((sum, d) => sum + d.revenue, 0);
  const previousRevenue = MOCK_TIME_SERIES.slice(0, 7).reduce((sum, d) => sum + d.revenue, 0);
  const revenueTrend = ((recentRevenue - previousRevenue) / previousRevenue) * 100;

  // Simple bar chart rendering
  const maxDownloads = Math.max(...MOCK_TIME_SERIES.map(d => d.downloads));

  if (isLoading) {
    return (
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center">
        <div className="animate-pulse text-gray-500">Loading...</div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex justify-between items-start mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Analytics</h1>
          <p className="text-gray-600 mt-1">
            Track your skill performance and revenue
          </p>
        </div>
        <select
          value={timeRange}
          onChange={(e) => setTimeRange(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
        >
          <option value="7d">Last 7 days</option>
          <option value="14d">Last 14 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
        </select>
      </div>

      {/* Quick Nav */}
      <div className="flex gap-2 mb-8 border-b border-gray-200 pb-4">
        <Link href="/dashboard" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
          Overview
        </Link>
        <Link href="/dashboard/skills" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
          My Skills
        </Link>
        <Link href="/dashboard/analytics" className="px-4 py-2 bg-primary-50 text-primary-700 rounded-lg font-medium">
          Analytics
        </Link>
        <Link href="/dashboard/api-keys" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
          API Keys
        </Link>
        <Link href="/dashboard/settings" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">
          Settings
        </Link>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-blue-100 rounded-lg">
              <Download className="h-5 w-5 text-blue-600" />
            </div>
            <span className={`flex items-center gap-1 text-sm ${downloadTrend >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {downloadTrend >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
              {Math.abs(downloadTrend).toFixed(1)}%
            </span>
          </div>
          <p className="text-2xl font-bold text-gray-900">{totalDownloads.toLocaleString()}</p>
          <p className="text-sm text-gray-500">Total Downloads</p>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-green-100 rounded-lg">
              <DollarSign className="h-5 w-5 text-green-600" />
            </div>
            <span className={`flex items-center gap-1 text-sm ${revenueTrend >= 0 ? 'text-green-600' : 'text-red-600'}`}>
              {revenueTrend >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
              {Math.abs(revenueTrend).toFixed(1)}%
            </span>
          </div>
          <p className="text-2xl font-bold text-gray-900">${totalRevenue.toLocaleString()}</p>
          <p className="text-sm text-gray-500">Total Revenue</p>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-yellow-100 rounded-lg">
              <Star className="h-5 w-5 text-yellow-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{avgRating.toFixed(1)}</p>
          <p className="text-sm text-gray-500">Average Rating</p>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="p-2 bg-purple-100 rounded-lg">
              <BarChart3 className="h-5 w-5 text-purple-600" />
            </div>
          </div>
          <p className="text-2xl font-bold text-gray-900">{MOCK_SKILL_STATS.length}</p>
          <p className="text-sm text-gray-500">Active Skills</p>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
        {/* Downloads Chart */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold text-gray-900">Downloads Over Time</h2>
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <Calendar className="h-4 w-4" />
              Last 14 days
            </div>
          </div>
          
          {/* Simple Bar Chart */}
          <div className="h-64 flex items-end gap-2">
            {MOCK_TIME_SERIES.map((day, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-2">
                <div 
                  className="w-full bg-primary-500 rounded-t transition-all hover:bg-primary-600"
                  style={{ height: `${(day.downloads / maxDownloads) * 100}%` }}
                  title={`${day.date}: ${day.downloads} downloads`}
                />
                <span className="text-xs text-gray-400">
                  {new Date(day.date).getDate()}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Revenue Chart */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-lg font-semibold text-gray-900">Revenue Over Time</h2>
            <div className="flex items-center gap-2 text-sm text-gray-500">
              <Calendar className="h-4 w-4" />
              Last 14 days
            </div>
          </div>
          
          {/* Revenue Trend Line (simplified as bars) */}
          <div className="h-64 flex items-end gap-2">
            {MOCK_TIME_SERIES.map((day, i) => {
              const maxRevenue = Math.max(...MOCK_TIME_SERIES.map(d => d.revenue));
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-2">
                  <div 
                    className="w-full bg-green-500 rounded-t transition-all hover:bg-green-600"
                    style={{ height: `${(day.revenue / maxRevenue) * 100}%` }}
                    title={`${day.date}: $${day.revenue.toFixed(2)}`}
                  />
                  <span className="text-xs text-gray-400">
                    {new Date(day.date).getDate()}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Skills Performance Table */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-lg font-semibold text-gray-900">Skill Performance</h2>
        </div>
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-200 bg-gray-50">
              <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Skill</th>
              <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Downloads</th>
              <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Revenue</th>
              <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Rating</th>
              <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Trend</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {MOCK_SKILL_STATS.map((skill) => (
              <tr key={skill.name} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4">
                  <Link href={`/dashboard/skills/${encodeURIComponent(skill.name)}`} className="font-medium text-gray-900 hover:text-primary-600">
                    {skill.name}
                  </Link>
                </td>
                <td className="px-6 py-4">
                  <span className="flex items-center gap-1 text-gray-600">
                    <Download className="h-4 w-4" />
                    {skill.downloads.toLocaleString()}
                  </span>
                </td>
                <td className="px-6 py-4 text-gray-600">
                  {skill.revenue > 0 ? `$${skill.revenue.toFixed(2)}` : '—'}
                </td>
                <td className="px-6 py-4">
                  <span className="flex items-center gap-1 text-gray-600">
                    <Star className="h-4 w-4 text-yellow-500" />
                    {skill.rating.toFixed(1)}
                  </span>
                </td>
                <td className="px-6 py-4">
                  <span className={`flex items-center gap-1 ${skill.change >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {skill.change >= 0 ? (
                      <TrendingUp className="h-4 w-4" />
                    ) : (
                      <TrendingDown className="h-4 w-4" />
                    )}
                    {Math.abs(skill.change).toFixed(1)}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
