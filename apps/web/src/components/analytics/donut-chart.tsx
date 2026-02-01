'use client';

import { useMemo } from 'react';

interface DonutSegment {
  label: string;
  value: number;
  color?: string;
}

interface DonutChartProps {
  data: DonutSegment[];
  title?: string;
  className?: string;
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
  showLegend?: boolean;
  format?: 'number' | 'currency' | 'percentage';
  loading?: boolean;
}

export function DonutChart({
  data,
  title,
  className = '',
  size = 160,
  thickness = 24,
  centerLabel,
  centerValue,
  showLegend = true,
  format = 'number',
  loading = false,
}: DonutChartProps) {
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return null;

    const total = data.reduce((sum, d) => sum + d.value, 0);
    if (total === 0) return null;

    const defaultColors = [
      '#3B82F6', '#10B981', '#F59E0B', '#EF4444', '#8B5CF6',
      '#EC4899', '#06B6D4', '#84CC16', '#F97316', '#6366F1',
    ];

    const radius = size / 2;
    const innerRadius = radius - thickness;
    const centerX = radius;
    const centerY = radius;

    let currentAngle = -90; // Start from top

    const segments = data.map((d, i) => {
      const percentage = (d.value / total) * 100;
      const angle = (percentage / 100) * 360;
      const startAngle = currentAngle;
      const endAngle = currentAngle + angle;
      currentAngle = endAngle;

      const startRad = (startAngle * Math.PI) / 180;
      const endRad = (endAngle * Math.PI) / 180;

      const x1 = centerX + radius * Math.cos(startRad);
      const y1 = centerY + radius * Math.sin(startRad);
      const x2 = centerX + radius * Math.cos(endRad);
      const y2 = centerY + radius * Math.sin(endRad);
      const x3 = centerX + innerRadius * Math.cos(endRad);
      const y3 = centerY + innerRadius * Math.sin(endRad);
      const x4 = centerX + innerRadius * Math.cos(startRad);
      const y4 = centerY + innerRadius * Math.sin(startRad);

      const largeArcFlag = angle > 180 ? 1 : 0;

      const path = `
        M ${x1} ${y1}
        A ${radius} ${radius} 0 ${largeArcFlag} 1 ${x2} ${y2}
        L ${x3} ${y3}
        A ${innerRadius} ${innerRadius} 0 ${largeArcFlag} 0 ${x4} ${y4}
        Z
      `;

      return {
        ...d,
        percentage,
        color: d.color || defaultColors[i % defaultColors.length],
        path,
      };
    });

    return { segments, total };
  }, [data, size, thickness]);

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

  const baseClass = 'bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700';

  if (loading) {
    return (
      <div className={`${baseClass} ${className}`}>
        {title && (
          <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 mb-4 animate-pulse"></div>
        )}
        <div className="flex items-center gap-6">
          <div 
            className="rounded-full bg-gray-200 dark:bg-gray-700 animate-pulse"
            style={{ width: size, height: size }}
          ></div>
          {showLegend && (
            <div className="space-y-2 flex-1 animate-pulse">
              {[...Array(4)].map((_, i) => (
                <div key={i} className="flex items-center gap-2">
                  <div className="w-3 h-3 bg-gray-200 dark:bg-gray-700 rounded"></div>
                  <div className="w-20 h-3 bg-gray-200 dark:bg-gray-700 rounded"></div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!chartData) {
    return (
      <div className={`${baseClass} ${className}`}>
        {title && (
          <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4">
            {title}
          </h3>
        )}
        <div className="flex items-center justify-center text-gray-500" style={{ height: size }}>
          No data available
        </div>
      </div>
    );
  }

  return (
    <div className={`${baseClass} ${className}`}>
      {title && (
        <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4">
          {title}
        </h3>
      )}
      <div className="flex items-center gap-6">
        <div className="relative" style={{ width: size, height: size }}>
          <svg viewBox={`0 0 ${size} ${size}`} style={{ width: size, height: size }}>
            {chartData.segments.map((segment, i) => (
              <path
                key={i}
                d={segment.path}
                fill={segment.color}
                className="transition-opacity hover:opacity-80"
              >
                <title>{`${segment.label}: ${formatValue(segment.value)} (${segment.percentage.toFixed(1)}%)`}</title>
              </path>
            ))}
          </svg>
          {(centerLabel || centerValue) && (
            <div 
              className="absolute inset-0 flex flex-col items-center justify-center"
              style={{ padding: thickness }}
            >
              {centerValue && (
                <span className="text-xl font-bold text-gray-900 dark:text-white">
                  {centerValue}
                </span>
              )}
              {centerLabel && (
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {centerLabel}
                </span>
              )}
            </div>
          )}
        </div>
        
        {showLegend && (
          <div className="flex-1 space-y-2">
            {chartData.segments.map((segment) => (
              <div key={segment.label} className="flex items-center gap-2">
                <div
                  className="w-3 h-3 rounded"
                  style={{ backgroundColor: segment.color }}
                />
                <span className="text-sm text-gray-600 dark:text-gray-400 flex-1 truncate">
                  {segment.label}
                </span>
                <span className="text-sm text-gray-900 dark:text-white">
                  {segment.percentage.toFixed(0)}%
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
