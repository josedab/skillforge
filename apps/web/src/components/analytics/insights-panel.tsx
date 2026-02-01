'use client';

import { ArrowRight, Lightbulb, TrendingUp, AlertTriangle } from 'lucide-react';

interface Insight {
  id: string;
  type: 'optimization' | 'opportunity' | 'warning';
  title: string;
  description: string;
  impact: 'low' | 'medium' | 'high';
  actionUrl?: string;
  metric?: string;
  data?: Record<string, unknown>;
}

interface InsightsPanelProps {
  insights: Insight[];
  title?: string;
  className?: string;
  onAction?: (insight: Insight) => void;
  loading?: boolean;
}

export function InsightsPanel({
  insights,
  title = 'Insights & Recommendations',
  className = '',
  onAction,
  loading = false,
}: InsightsPanelProps) {
  const getTypeConfig = (type: Insight['type']) => {
    switch (type) {
      case 'optimization':
        return {
          bg: 'bg-blue-50 dark:bg-blue-900/20',
          border: 'border-blue-200 dark:border-blue-800',
          icon: <TrendingUp className="w-5 h-5 text-blue-500" />,
          label: 'Optimization',
          labelBg: 'bg-blue-100 dark:bg-blue-800 text-blue-700 dark:text-blue-300',
        };
      case 'opportunity':
        return {
          bg: 'bg-green-50 dark:bg-green-900/20',
          border: 'border-green-200 dark:border-green-800',
          icon: <Lightbulb className="w-5 h-5 text-green-500" />,
          label: 'Opportunity',
          labelBg: 'bg-green-100 dark:bg-green-800 text-green-700 dark:text-green-300',
        };
      case 'warning':
        return {
          bg: 'bg-amber-50 dark:bg-amber-900/20',
          border: 'border-amber-200 dark:border-amber-800',
          icon: <AlertTriangle className="w-5 h-5 text-amber-500" />,
          label: 'Warning',
          labelBg: 'bg-amber-100 dark:bg-amber-800 text-amber-700 dark:text-amber-300',
        };
    }
  };

  const getImpactBadge = (impact: Insight['impact']) => {
    switch (impact) {
      case 'high':
        return 'bg-red-100 dark:bg-red-800 text-red-700 dark:text-red-300';
      case 'medium':
        return 'bg-yellow-100 dark:bg-yellow-800 text-yellow-700 dark:text-yellow-300';
      default:
        return 'bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300';
    }
  };

  const baseClass = 'bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700';

  if (loading) {
    return (
      <div className={`${baseClass} ${className}`}>
        <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 mb-4 animate-pulse"></div>
        <div className="space-y-4 animate-pulse">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-24 bg-gray-100 dark:bg-gray-700 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  if (insights.length === 0) {
    return (
      <div className={`${baseClass} ${className}`}>
        <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4 flex items-center gap-2">
          <Lightbulb className="w-4 h-4" />
          {title}
        </h3>
        <div className="flex flex-col items-center justify-center py-8 text-gray-500 dark:text-gray-400">
          <Lightbulb className="w-8 h-8 mb-2 opacity-50" />
          <span className="text-sm">No insights available yet</span>
          <span className="text-xs mt-1">Check back as you collect more data</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`${baseClass} ${className}`}>
      <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4 flex items-center gap-2">
        <Lightbulb className="w-4 h-4" />
        {title}
      </h3>
      
      <div className="space-y-4">
        {insights.map(insight => {
          const config = getTypeConfig(insight.type);
          return (
            <div
              key={insight.id}
              className={`p-4 rounded-lg border ${config.bg} ${config.border}`}
            >
              <div className="flex items-start gap-3">
                <div className="flex-shrink-0 mt-0.5">
                  {config.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded ${config.labelBg}`}>
                      {config.label}
                    </span>
                    <span className={`text-xs font-medium px-2 py-0.5 rounded ${getImpactBadge(insight.impact)}`}>
                      {insight.impact} impact
                    </span>
                  </div>
                  <h4 className="text-sm font-medium text-gray-900 dark:text-white">
                    {insight.title}
                  </h4>
                  <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                    {insight.description}
                  </p>
                  {(insight.actionUrl || onAction) && (
                    <button
                      onClick={() => onAction?.(insight)}
                      className="mt-3 inline-flex items-center gap-1 text-sm text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Take action
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
