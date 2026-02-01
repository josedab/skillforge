'use client';

import { AlertTriangle, Bell, CheckCircle, Info, XCircle } from 'lucide-react';
import { useState } from 'react';

interface Alert {
  id: string;
  type: 'spike' | 'drop' | 'error_rate' | 'latency';
  severity: 'low' | 'medium' | 'high' | 'critical';
  metric: string;
  message: string;
  value: number;
  threshold: number;
  detectedAt: Date | string;
  skillId?: string;
  resolved: boolean;
}

interface AlertsPanelProps {
  alerts: Alert[];
  title?: string;
  className?: string;
  onDismiss?: (alertId: string) => void;
  onResolve?: (alertId: string) => void;
  loading?: boolean;
}

export function AlertsPanel({
  alerts,
  title = 'Alerts',
  className = '',
  onDismiss,
  onResolve,
  loading = false,
}: AlertsPanelProps) {
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());

  const visibleAlerts = alerts.filter(a => !dismissedIds.has(a.id));

  const handleDismiss = (alertId: string) => {
    setDismissedIds(prev => new Set([...prev, alertId]));
    onDismiss?.(alertId);
  };

  const getSeverityConfig = (severity: Alert['severity']) => {
    switch (severity) {
      case 'critical':
        return {
          bg: 'bg-red-50 dark:bg-red-900/20',
          border: 'border-red-200 dark:border-red-800',
          text: 'text-red-800 dark:text-red-200',
          icon: <XCircle className="w-5 h-5 text-red-500" />,
        };
      case 'high':
        return {
          bg: 'bg-orange-50 dark:bg-orange-900/20',
          border: 'border-orange-200 dark:border-orange-800',
          text: 'text-orange-800 dark:text-orange-200',
          icon: <AlertTriangle className="w-5 h-5 text-orange-500" />,
        };
      case 'medium':
        return {
          bg: 'bg-yellow-50 dark:bg-yellow-900/20',
          border: 'border-yellow-200 dark:border-yellow-800',
          text: 'text-yellow-800 dark:text-yellow-200',
          icon: <Bell className="w-5 h-5 text-yellow-500" />,
        };
      default:
        return {
          bg: 'bg-blue-50 dark:bg-blue-900/20',
          border: 'border-blue-200 dark:border-blue-800',
          text: 'text-blue-800 dark:text-blue-200',
          icon: <Info className="w-5 h-5 text-blue-500" />,
        };
    }
  };

  const formatTime = (date: Date | string) => {
    const d = typeof date === 'string' ? new Date(date) : date;
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  const baseClass = 'bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700';

  if (loading) {
    return (
      <div className={`${baseClass} ${className}`}>
        <div className="flex items-center justify-between mb-4">
          <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-20 animate-pulse"></div>
          <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-10 animate-pulse"></div>
        </div>
        <div className="space-y-3 animate-pulse">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-16 bg-gray-100 dark:bg-gray-700 rounded"></div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={`${baseClass} ${className}`}>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-medium text-gray-900 dark:text-white flex items-center gap-2">
          <Bell className="w-4 h-4" />
          {title}
        </h3>
        {visibleAlerts.length > 0 && (
          <span className="text-xs font-medium text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded-full">
            {visibleAlerts.length}
          </span>
        )}
      </div>

      {visibleAlerts.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-gray-500 dark:text-gray-400">
          <CheckCircle className="w-8 h-8 mb-2 text-green-500" />
          <span className="text-sm">All clear! No active alerts.</span>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleAlerts.map(alert => {
            const config = getSeverityConfig(alert.severity);
            return (
              <div
                key={alert.id}
                className={`p-3 rounded-lg border flex gap-3 ${config.bg} ${config.border}`}
              >
                <div className="flex-shrink-0 mt-0.5">
                  {config.icon}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-sm font-medium ${config.text}`}>
                      {alert.message}
                    </p>
                    <span className="text-xs text-gray-500 dark:text-gray-400 whitespace-nowrap">
                      {formatTime(alert.detectedAt)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <span className="text-xs text-gray-500 dark:text-gray-400">
                      {alert.metric} • {alert.severity}
                    </span>
                    {onResolve && !alert.resolved && (
                      <button
                        onClick={() => onResolve(alert.id)}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Mark resolved
                      </button>
                    )}
                    {onDismiss && (
                      <button
                        onClick={() => handleDismiss(alert.id)}
                        className="text-xs text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-300"
                      >
                        Dismiss
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
