'use client';

import { MapPin } from 'lucide-react';

interface CountryData {
  country: string;
  code: string;
  users: number;
  requests: number;
  revenue: number;
}

interface GeoMapProps {
  data: CountryData[];
  title?: string;
  className?: string;
  loading?: boolean;
}

export function GeoMap({
  data,
  title = 'Geographic Distribution',
  className = '',
  loading = false,
}: GeoMapProps) {
  const formatNumber = (num: number) => {
    return new Intl.NumberFormat('en-US', { notation: 'compact' }).format(num);
  };

  const formatCurrency = (num: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      notation: 'compact',
    }).format(num);
  };

  const maxRequests = Math.max(...data.map(d => d.requests), 1);
  const baseClass = 'bg-white dark:bg-gray-800 rounded-lg p-4 shadow-sm border border-gray-200 dark:border-gray-700';

  if (loading) {
    return (
      <div className={`${baseClass} ${className}`}>
        <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-1/3 mb-4 animate-pulse"></div>
        <div className="space-y-3 animate-pulse">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="w-8 h-6 bg-gray-200 dark:bg-gray-700 rounded"></div>
              <div className="flex-1 h-4 bg-gray-200 dark:bg-gray-700 rounded"></div>
              <div className="w-16 h-4 bg-gray-200 dark:bg-gray-700 rounded"></div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className={`${baseClass} ${className}`}>
        <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4 flex items-center gap-2">
          <MapPin className="w-4 h-4" />
          {title}
        </h3>
        <div className="flex flex-col items-center justify-center py-8 text-gray-500 dark:text-gray-400">
          <MapPin className="w-8 h-8 mb-2 opacity-50" />
          <span className="text-sm">No geographic data available</span>
        </div>
      </div>
    );
  }

  return (
    <div className={`${baseClass} ${className}`}>
      <h3 className="text-sm font-medium text-gray-900 dark:text-white mb-4 flex items-center gap-2">
        <MapPin className="w-4 h-4" />
        {title}
      </h3>
      
      <div className="space-y-3">
        {data.slice(0, 10).map((country, i) => (
          <div key={country.code} className="flex items-center gap-3">
            <span className="text-xs text-gray-500 w-5">{i + 1}</span>
            <span className="text-lg" title={country.country}>
              {getFlagEmoji(country.code)}
            </span>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-medium text-gray-900 dark:text-white truncate">
                  {country.country}
                </span>
                <span className="text-sm text-gray-600 dark:text-gray-400">
                  {formatNumber(country.requests)} req
                </span>
              </div>
              <div className="h-1.5 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${(country.requests / maxRequests) * 100}%` }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-700 grid grid-cols-3 gap-4 text-center">
        <div>
          <div className="text-lg font-bold text-gray-900 dark:text-white">
            {formatNumber(data.reduce((sum, d) => sum + d.users, 0))}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">Total Users</div>
        </div>
        <div>
          <div className="text-lg font-bold text-gray-900 dark:text-white">
            {data.length}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">Countries</div>
        </div>
        <div>
          <div className="text-lg font-bold text-gray-900 dark:text-white">
            {formatCurrency(data.reduce((sum, d) => sum + d.revenue, 0))}
          </div>
          <div className="text-xs text-gray-500 dark:text-gray-400">Revenue</div>
        </div>
      </div>
    </div>
  );
}

function getFlagEmoji(countryCode: string): string {
  const codePoints = countryCode
    .toUpperCase()
    .split('')
    .map(char => 127397 + char.charCodeAt(0));
  return String.fromCodePoint(...codePoints);
}
