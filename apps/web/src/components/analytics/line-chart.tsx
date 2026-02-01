'use client';

import { useMemo } from 'react';

interface DataPoint {
  timestamp: Date | string;
  value: number;
  label?: string;
}

interface LineChartProps {
  data: DataPoint[];
  title?: string;
  className?: string;
  height?: number;
  color?: string;
  showGrid?: boolean;
  showArea?: boolean;
  format?: 'number' | 'currency' | 'percentage' | 'ms';
  loading?: boolean;
}

export function LineChart({
  data,
  title,
  className = '',
  height = 200,
  color = '#3B82F6',
  showGrid = true,
  showArea = true,
  format = 'number',
  loading = false,
}: LineChartProps) {
  const chartData = useMemo(() => {
    if (!data || data.length === 0) return null;

    const values = data.map(d => d.value);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const padding = 0.1;
    const adjustedMin = min - range * padding;
    const adjustedMax = max + range * padding;
    const adjustedRange = adjustedMax - adjustedMin;

    const width = 100;
    const svgHeight = height;
    const chartPadding = { top: 20, right: 10, bottom: 30, left: 50 };
    const chartWidth = width;
    const chartHeight = svgHeight - chartPadding.top - chartPadding.bottom;

    const points = data.map((d, i) => ({
      x: chartPadding.left + (i / (data.length - 1 || 1)) * (chartWidth - chartPadding.left - chartPadding.right),
      y: chartPadding.top + chartHeight - ((d.value - adjustedMin) / adjustedRange) * chartHeight,
      value: d.value,
      timestamp: d.timestamp,
    }));

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
      .join(' ');

    const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(2)} ${chartPadding.top + chartHeight} L ${points[0].x.toFixed(2)} ${chartPadding.top + chartHeight} Z`;

    const yLabels = [adjustedMax, (adjustedMax + adjustedMin) / 2, adjustedMin].map(v => ({
      value: v,
      y: chartPadding.top + chartHeight - ((v - adjustedMin) / adjustedRange) * chartHeight,
    }));

    return {
      points,
      linePath,
      areaPath,
      yLabels,
      chartHeight,
      chartPadding,
    };
  }, [data, height]);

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
      case 'ms':
        return val >= 1000 ? `${(val / 1000).toFixed(1)}s` : `${Math.round(val)}ms`;
      default:
        return new Intl.NumberFormat('en-US', { notation: 'compact' }).format(val);
    }
  };

  if (loading) {
    return (
      <div className={`bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700 ${className}`}>
        {title && (
          <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 mb-4 animate-pulse"></div>
        )}
        <div 
          className="bg-gray-100 dark:bg-gray-700 rounded animate-pulse"
          style={{ height }}
        ></div>
      </div>
    );
  }

  if (!chartData || data.length === 0) {
    return (
      <div className={`bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700 ${className}`}>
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

  return (
    <div className={`bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700 ${className}`}>
      {title && (
        <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4">
          {title}
        </h3>
      )}
      <svg
        viewBox={`0 0 100 ${height}`}
        className="w-full overflow-visible"
        preserveAspectRatio="none"
        style={{ height }}
      >
        {showGrid && (
          <g className="text-gray-200 dark:text-gray-700">
            {chartData.yLabels.map((label, i) => (
              <line
                key={i}
                x1={chartData.chartPadding.left}
                y1={label.y}
                x2={100 - chartData.chartPadding.right}
                y2={label.y}
                stroke="currentColor"
                strokeWidth="0.5"
                strokeDasharray="2,2"
              />
            ))}
          </g>
        )}

        {chartData.yLabels.map((label, i) => (
          <text
            key={i}
            x={chartData.chartPadding.left - 2}
            y={label.y}
            textAnchor="end"
            dominantBaseline="middle"
            className="fill-gray-500 dark:fill-gray-400"
            style={{ fontSize: '3px' }}
          >
            {formatValue(label.value)}
          </text>
        ))}

        {showArea && (
          <path
            d={chartData.areaPath}
            fill={color}
            fillOpacity="0.1"
          />
        )}

        <path
          d={chartData.linePath}
          fill="none"
          stroke={color}
          strokeWidth="1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {chartData.points.map((point, i) => (
          <g key={i}>
            <circle
              cx={point.x}
              cy={point.y}
              r="1.5"
              fill="white"
              stroke={color}
              strokeWidth="0.5"
              className="opacity-0 hover:opacity-100 transition-opacity"
            />
            <title>{formatValue(point.value)}</title>
          </g>
        ))}
      </svg>
    </div>
  );
}
