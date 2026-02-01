'use client';

import { ArrowDown, ArrowUp, Minus, Server } from 'lucide-react';

interface ToolMetric {
  name: string;
  invocations: number;
  avgResponseMs: number;
  errorRate: number;
  trend: number;
  successRate: number;
}

interface ToolsTableProps {
  data: ToolMetric[];
  title?: string;
  className?: string;
  loading?: boolean;
  maxRows?: number;
}

export function ToolsTable({
  data,
  title = 'Tool Performance',
  className = '',
  loading = false,
  maxRows = 10,
}: ToolsTableProps) {
  const getTrendIcon = (trend: number) => {
    if (trend === 0) return <Minus className="w-4 h-4 text-gray-400" />;
    return trend > 0
      ? <ArrowUp className="w-4 h-4 text-green-500" />
      : <ArrowDown className="w-4 h-4 text-red-500" />;
  };

  const getStatusColor = (successRate: number) => {
    if (successRate >= 99) return 'bg-green-500';
    if (successRate >= 95) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  const getSuccessRateClass = (successRate: number) => {
    if (successRate >= 99) return 'text-green-600 dark:text-green-400';
    if (successRate >= 95) return 'text-yellow-600 dark:text-yellow-400';
    return 'text-red-600 dark:text-red-400';
  };

  const formatNumber = (num: number) => {
    return new Intl.NumberFormat('en-US', { notation: 'compact' }).format(num);
  };

  const formatMs = (ms: number) => {
    if (ms >= 1000) return `${(ms / 1000).toFixed(1)}s`;
    return `${Math.round(ms)}ms`;
  };

  if (loading) {
    return (
      <div className={`bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700 ${className}`}>
        <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 mb-4 animate-pulse"></div>
        <div className="space-y-2 animate-pulse">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-12 bg-gray-100 dark:bg-gray-700 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className={`bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700 ${className}`}>
        <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4 flex items-center gap-2">
          <Server className="w-4 h-4" />
          {title}
        </h3>
        <div className="flex flex-col items-center justify-center py-8 text-gray-500 dark:text-gray-400">
          <Server className="w-8 h-8 mb-2 opacity-50" />
          <span className="text-sm">No tool data available</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700 ${className}`}>
      <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4 flex items-center gap-2">
        <Server className="w-4 h-4" />
        {title}
      </h3>
      
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
              <th className="pb-2 font-medium">Tool</th>
              <th className="pb-2 font-medium text-right">Calls</th>
              <th className="pb-2 font-medium text-right">Latency</th>
              <th className="pb-2 font-medium text-right">Success</th>
              <th className="pb-2 font-medium text-center">Trend</th>
            </tr>
          </thead>
          <tbody>
            {data.slice(0, maxRows).map(tool => (
              <tr
                key={tool.name}
                className="border-b border-gray-100 dark:border-gray-700 last:border-0"
              >
                <td className="py-3">
                  <div className="flex items-center gap-2">
                    <div className={`w-2 h-2 rounded-full ${getStatusColor(tool.successRate)}`} />
                    <span className="font-medium text-gray-900 dark:text-white truncate max-w-[150px]">
                      {tool.name}
                    </span>
                  </div>
                </td>
                <td className="py-3 text-right text-gray-600 dark:text-gray-400">
                  {formatNumber(tool.invocations)}
                </td>
                <td className="py-3 text-right text-gray-600 dark:text-gray-400">
                  {formatMs(tool.avgResponseMs)}
                </td>
                <td className="py-3 text-right">
                  <span className={`font-medium ${getSuccessRateClass(tool.successRate)}`}>
                    {tool.successRate.toFixed(1)}%
                  </span>
                </td>
                <td className="py-3">
                  <div className="flex items-center justify-center">
                    {getTrendIcon(tool.trend)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
