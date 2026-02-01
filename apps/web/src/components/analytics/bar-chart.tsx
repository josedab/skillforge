'use client';

import { useMemo } from 'react';

interface BarData {
  label: string;
  value: number;
  color?: string;
}

interface BarChartProps {
  data: BarData[];
  title?: string;
  className?: string;
  height?: number;
  orientation?: 'horizontal' | 'vertical';
  showValues?: boolean;
  format?: 'number' | 'currency' | 'percentage';
  loading?: boolean;
  maxBars?: number;
}

export function BarChart({
  data,
  title,
  className = '',
  height = 200,
  orientation = 'horizontal',
  showValues = true,
  format = 'number',
  loading = false,
  maxBars = 10,
}: BarChartProps) {
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return null;

    const sortedData = [...data].sort((a, b) => b.value - a.value).slice(0, maxBars);
    const maxValue = Math.max(...sortedData.map(d => d.value));

    return sortedData.map(d => ({
      ...d,
      percentage: maxValue > 0 ? (d.value / maxValue) * 100 : 0,
    }));
  }, [data, maxBars]);

  const formatValue = (val: number): string => {
    switch (format) {
      case 'currency':
        return new Intl.NumberFormat('en-US', {
          style: 'currency',
          currency: 'USD',
          notation: 'compact',
        }).format(val);
      case 'percentage':
        return `${val.toFixed(1)}%`;
      default:
        return new Intl.NumberFormat('en-US', { notation: 'compact' }).format(val);
    }
  };

  const defaultColors = [
    '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6',
    '#EC4899', '#06B6D4', '#84CC16', '#F97316', '#6366F1',
  ];

  const baseClass = 'bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700';

  if (loading) {
    return (
      <div className={`${baseClass} ${className}`}>
        {title && (
          <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 mb-4 animate-pulse"></div>
        )}
        <div className="space-y-3 animate-pulse">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="w-20 h-4 bg-gray-200 dark:bg-gray-700 rounded"></div>
              <div className="flex-1 h-6 bg-gray-200 dark:bg-gray-700 rounded"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (!chartData || chartData.length === 0) {
    return (
      <div className={`${baseClass} ${className}`}>
        {title && (
          <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4">
            {title}
          </h3>
        )}
        <div 
          className="flex items-center justify-center text-gray-500"
          style={{ height }}
        >
          No data available
        </div>
      </div>
    );
  }

  if (orientation === 'horizontal') {
    return (
      <div className={`${baseClass} ${className}`}>
        {title && (
          <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4">
            {title}
          </h3>
        )}
        <div className="space-y-3" style={{ maxHeight: height, overflowY: 'auto' }}>
          {chartData.map((item, i) => (
            <div key={item.label} className="flex items-center gap-3">
              <span className="w-24 text-sm text-gray-600 dark:text-gray-400 truncate">
                {item.label}
              </span>
              <div className="flex-1 h-6 bg-gray-100 dark:bg-gray-700 rounded overflow-hidden">
                <div
                  className="h-full rounded transition-all duration-300"
                  style={{
                    width: `${item.percentage}%`,
                    backgroundColor: item.color || defaultColors[i % defaultColors.length],
                  }}
                />
              </div>
              {showValues && (
                <span className="w-20 text-sm text-gray-900 dark:text-white text-right">
                  {formatValue(item.value)}
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Vertical bars
  const barWidth = 100 / chartData.length - 2;
  
  return (
    <div className={`${baseClass} ${className}`}>
      {title && (
        <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4">
          {title}
        </h3>
      )}
      <div className="flex items-end gap-1 justify-around" style={{ height }}>
        {chartData.map((item, i) => (
          <div
            key={item.label}
            className="flex flex-col items-center gap-1"
            style={{ width: `${barWidth}%` }}
          >
            {showValues && (
              <span className="text-xs text-gray-600 dark:text-gray-400">
                {formatValue(item.value)}
              </span>
            )}
            <div
              className="w-full rounded-t transition-all duration-300"
              style={{
                height: `${item.percentage}%`,
                backgroundColor: item.color || defaultColors[i % defaultColors.length],
                minHeight: '4px',
              }}
            />
            <span className="text-xs text-gray-600 dark:text-gray-400 truncate max-w-full">
              {item.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
