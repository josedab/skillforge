'use client';

import { Activity, Users, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';

interface RealTimeMetrics {
  activeUsers: number;
  requestsPerMinute: number;
  avgResponseMs: number;
  errorRate: number;
  topSkillsNow: Array<{ skillId: string; skillName: string; requests: number }>;
}

interface RealTimeWidgetProps {
  metrics: RealTimeMetrics;
  className?: string;
  refreshInterval?: number;
  onRefresh?: () => void;
  loading?: boolean;
}

export function RealTimeWidget({
  metrics,
  className = '',
  refreshInterval = 30000,
  onRefresh,
  loading = false,
}: RealTimeWidgetProps) {
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [isLive, setIsLive] = useState(true);

  useEffect(() => {
    if (!onRefresh || !isLive) return;

    const interval = setInterval(() => {
      onRefresh();
      setLastUpdated(new Date());
    }, refreshInterval);

    return () => clearInterval(interval);
  }, [onRefresh, refreshInterval, isLive]);

  const getStatusColor = (errorRate: number) => {
    if (errorRate >= 10) return 'bg-red-500';
    if (errorRate >= 5) return 'bg-yellow-500';
    return 'bg-green-500';
  };

  const formatTime = (ms: number) => {
    if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
    return `${Math.round(ms)}ms`;
  };

  if (loading) {
    return (
      <div className={`bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg p-4 shadow-lg text-white ${className}`}>
        <div className="animate-pulse space-y-4">
          <div className="flex items-center justify-between">
            <div className="h-5 bg-gray-700 rounded w-24"></div>
            <div className="h-3 bg-gray-700 rounded w-16"></div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="h-8 bg-gray-700 rounded"></div>
                <div className="h-3 bg-gray-700 rounded w-1/2"></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`bg-gradient-to-br from-gray-900 to-gray-800 rounded-lg p-4 shadow-lg text-white ${className}`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full animate-pulse ${getStatusColor(metrics.errorRate)}`} />
          <span className="text-sm font-medium">Real-Time</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsLive(!isLive)}
            className={`text-xs px-2 py-1 rounded ${isLive ? 'bg-green-500/20 text-green-400' : 'bg-gray-600 text-gray-400'}`}
          >
            {isLive ? 'LIVE' : 'PAUSED'}
          </button>
          <span className="text-xs text-gray-400">
            {lastUpdated.toLocaleTimeString()}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4 mb-4">
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Users className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold">{metrics.activeUsers}</div>
          <div className="text-xs text-gray-400">Active Users</div>
        </div>
        
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Zap className="w-4 h-4 text-yellow-400" />
          </div>
          <div className="text-2xl font-bold">{metrics.requestsPerMinute}</div>
          <div className="text-xs text-gray-400">Req/min</div>
        </div>
        
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 mb-1">
            <Activity className="w-4 h-4 text-green-400" />
          </div>
          <div className="text-2xl font-bold">{formatTime(metrics.avgResponseMs)}</div>
          <div className="text-xs text-gray-400">Avg Response</div>
        </div>
      </div>

      {metrics.errorRate > 0 && (
        <div className={`p-2 rounded text-center text-sm ${metrics.errorRate >= 10 ? 'bg-red-500/20 text-red-300' : 'bg-yellow-500/20 text-yellow-300'}`}>
          Error rate: {metrics.errorRate.toFixed(1)}%
        </div>
      )}

      {metrics.topSkillsNow.length > 0 && (
        <div className="mt-4 pt-4 border-t border-gray-700">
          <div className="text-xs text-gray-400 mb-2">Trending Now</div>
          <div className="space-y-1">
            {metrics.topSkillsNow.slice(0, 3).map((skill, i) => (
              <div key={skill.skillId} className="flex items-center justify-between text-sm">
                <span className="truncate flex-1 mr-2">
                  <span className="text-gray-500 mr-2">#{i + 1}</span>
                  {skill.skillName}
                </span>
                <span className="text-blue-400">{skill.requests} req</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
