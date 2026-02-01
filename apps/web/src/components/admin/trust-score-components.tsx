'use client';

import { useState } from 'react';

// =============================================================================
// Types
// =============================================================================

export interface TrustScoreData {
  skillId: string;
  skillName: string;
  authorName: string;
  overallScore: number;
  securityScore: number;
  qualityScore: number;
  reliabilityScore: number;
  documentationScore: number;
  communityScore: number;
  lastAuditDate: string | null;
  certificationStatus: 'pending' | 'certified' | 'rejected' | 'expired';
  version: string;
  submittedAt: string;
}

interface TrustScoreBadgeProps {
  score: number;
  size?: 'sm' | 'md' | 'lg';
}

// =============================================================================
// Trust Score Badge Component
// =============================================================================

export function TrustScoreBadge({ score, size = 'md' }: TrustScoreBadgeProps) {
  const getScoreColor = (s: number): string => {
    if (s >= 90) return 'text-green-600 bg-green-100 border-green-200';
    if (s >= 70) return 'text-blue-600 bg-blue-100 border-blue-200';
    if (s >= 50) return 'text-yellow-600 bg-yellow-100 border-yellow-200';
    return 'text-red-600 bg-red-100 border-red-200';
  };

  const sizeClasses = {
    sm: 'w-10 h-10 text-sm',
    md: 'w-14 h-14 text-lg',
    lg: 'w-20 h-20 text-2xl',
  };

  return (
    <div
      className={`rounded-full border-2 flex items-center justify-center font-bold ${getScoreColor(score)} ${sizeClasses[size]}`}
    >
      {score}
    </div>
  );
}

// =============================================================================
// Score Bar Component
// =============================================================================

interface ScoreBarProps {
  label: string;
  score: number;
  maxScore?: number;
}

export function ScoreBar({ label, score, maxScore = 100 }: ScoreBarProps) {
  const percentage = (score / maxScore) * 100;

  const getBarColor = (pct: number): string => {
    if (pct >= 90) return 'bg-green-500';
    if (pct >= 70) return 'bg-blue-500';
    if (pct >= 50) return 'bg-yellow-500';
    return 'bg-red-500';
  };

  return (
    <div className="mb-3">
      <div className="flex justify-between mb-1">
        <span className="text-sm text-gray-600">{label}</span>
        <span className="text-sm font-medium text-gray-900">{score}</span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2">
        <div
          className={`h-2 rounded-full transition-all duration-300 ${getBarColor(percentage)}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

// =============================================================================
// Certification Status Badge
// =============================================================================

interface CertificationStatusProps {
  status: TrustScoreData['certificationStatus'];
}

export function CertificationStatus({ status }: CertificationStatusProps) {
  const statusConfig = {
    pending: { label: 'Pending Review', color: 'bg-yellow-100 text-yellow-800' },
    certified: { label: 'Certified', color: 'bg-green-100 text-green-800' },
    rejected: { label: 'Rejected', color: 'bg-red-100 text-red-800' },
    expired: { label: 'Expired', color: 'bg-gray-100 text-gray-800' },
  };

  const config = statusConfig[status];

  return (
    <span className={`px-3 py-1 rounded-full text-sm font-medium ${config.color}`}>
      {config.label}
    </span>
  );
}

// =============================================================================
// Trust Score Card Component
// =============================================================================

interface TrustScoreCardProps {
  data: TrustScoreData;
  onApprove?: (skillId: string) => void;
  onReject?: (skillId: string, reason: string) => void;
  onViewDetails?: (skillId: string) => void;
  showActions?: boolean;
}

export function TrustScoreCard({
  data,
  onApprove,
  onReject,
  onViewDetails,
  showActions = true,
}: TrustScoreCardProps) {
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectForm, setShowRejectForm] = useState(false);

  const handleReject = () => {
    if (rejectReason.trim() && onReject) {
      onReject(data.skillId, rejectReason);
      setShowRejectForm(false);
      setRejectReason('');
    }
  };

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
      {/* Header */}
      <div className="flex items-start justify-between mb-4">
        <div className="flex items-center gap-4">
          <TrustScoreBadge score={data.overallScore} />
          <div>
            <h3 className="font-semibold text-lg text-gray-900">{data.skillName}</h3>
            <p className="text-sm text-gray-500">by {data.authorName}</p>
            <p className="text-xs text-gray-400 mt-1">v{data.version}</p>
          </div>
        </div>
        <CertificationStatus status={data.certificationStatus} />
      </div>

      {/* Score Breakdown */}
      <div className="border-t border-gray-100 pt-4 mt-4">
        <h4 className="text-sm font-medium text-gray-700 mb-3">Score Breakdown</h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6">
          <ScoreBar label="Security" score={data.securityScore} />
          <ScoreBar label="Quality" score={data.qualityScore} />
          <ScoreBar label="Reliability" score={data.reliabilityScore} />
          <ScoreBar label="Documentation" score={data.documentationScore} />
          <ScoreBar label="Community" score={data.communityScore} />
        </div>
      </div>

      {/* Metadata */}
      <div className="border-t border-gray-100 pt-4 mt-4 text-sm text-gray-500">
        <div className="flex gap-4">
          <span>Submitted: {new Date(data.submittedAt).toLocaleDateString()}</span>
          {data.lastAuditDate && (
            <span>Last Audit: {new Date(data.lastAuditDate).toLocaleDateString()}</span>
          )}
        </div>
      </div>

      {/* Actions */}
      {showActions && data.certificationStatus === 'pending' && (
        <div className="border-t border-gray-100 pt-4 mt-4">
          {showRejectForm ? (
            <div className="space-y-3">
              <textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Enter rejection reason..."
                className="w-full border border-gray-300 rounded-md p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                rows={3}
              />
              <div className="flex gap-2">
                <button
                  onClick={handleReject}
                  disabled={!rejectReason.trim()}
                  className="px-4 py-2 bg-red-600 text-white rounded-md text-sm hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Confirm Rejection
                </button>
                <button
                  onClick={() => setShowRejectForm(false)}
                  className="px-4 py-2 bg-gray-100 text-gray-700 rounded-md text-sm hover:bg-gray-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => onApprove?.(data.skillId)}
                className="px-4 py-2 bg-green-600 text-white rounded-md text-sm hover:bg-green-700"
              >
                Approve & Certify
              </button>
              <button
                onClick={() => setShowRejectForm(true)}
                className="px-4 py-2 bg-red-100 text-red-700 rounded-md text-sm hover:bg-red-200"
              >
                Reject
              </button>
              <button
                onClick={() => onViewDetails?.(data.skillId)}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-md text-sm hover:bg-gray-200 ml-auto"
              >
                View Details
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Trust Score Dashboard Stats
// =============================================================================

interface DashboardStats {
  totalSkills: number;
  certifiedSkills: number;
  pendingReview: number;
  rejectedThisMonth: number;
  averageTrustScore: number;
}

interface TrustScoreStatsProps {
  stats: DashboardStats;
}

export function TrustScoreStats({ stats }: TrustScoreStatsProps) {
  const statCards = [
    { label: 'Total Skills', value: stats.totalSkills, color: 'text-gray-900', testId: 'stats-total' },
    { label: 'Certified', value: stats.certifiedSkills, color: 'text-green-600', testId: 'stats-certified' },
    { label: 'Pending Review', value: stats.pendingReview, color: 'text-yellow-600', testId: 'stats-pending' },
    { label: 'Rejected (Month)', value: stats.rejectedThisMonth, color: 'text-red-600', testId: 'stats-rejected' },
    { label: 'Avg Trust Score', value: stats.averageTrustScore, color: 'text-blue-600', suffix: '%', testId: 'stats-average' },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
      {statCards.map((stat) => (
        <div
          key={stat.label}
          data-testid={stat.testId}
          className="bg-white rounded-lg border border-gray-200 p-4 text-center"
        >
          <p className="text-sm text-gray-500 mb-1">{stat.label}</p>
          <p className={`text-2xl font-bold ${stat.color}`}>
            {stat.value}{stat.suffix || ''}
          </p>
        </div>
      ))}
    </div>
  );
}

// =============================================================================
// Filters Component
// =============================================================================

interface FiltersProps {
  selectedStatus: string;
  onStatusChange: (status: string) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

export function TrustScoreFilters({
  selectedStatus,
  onStatusChange,
  searchQuery,
  onSearchChange,
}: FiltersProps) {
  const statuses = [
    { value: 'all', label: 'All' },
    { value: 'pending', label: 'Pending' },
    { value: 'certified', label: 'Certified' },
    { value: 'rejected', label: 'Rejected' },
    { value: 'expired', label: 'Expired' },
  ];

  return (
    <div className="flex flex-col md:flex-row gap-4 mb-6">
      <div className="flex-1">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search skills by name or author..."
          data-testid="search-input"
          className="w-full border border-gray-300 rounded-md px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>
      <div className="flex gap-2">
        {statuses.map((status) => (
          <button
            key={status.value}
            onClick={() => onStatusChange(status.value)}
            data-testid={`filter-${status.value}`}
            className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${
              selectedStatus === status.value
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {status.label}
          </button>
        ))}
      </div>
    </div>
  );
}
