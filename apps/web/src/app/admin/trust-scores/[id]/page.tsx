'use client';

import { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import {
  TrustScoreBadge,
  ScoreBar,
  CertificationStatus,
  TrustScoreData,
} from '../../../../components/admin/trust-score-components';

// =============================================================================
// Types for Detail View
// =============================================================================

interface AuditLog {
  id: string;
  action: string;
  performedBy: string;
  timestamp: string;
  details?: string;
}

interface SecurityFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  status: 'open' | 'resolved' | 'acknowledged';
}

// =============================================================================
// Mock Data
// =============================================================================

const mockDetailData: TrustScoreData & {
  auditLogs: AuditLog[];
  securityFindings: SecurityFinding[];
  codeMetrics: {
    linesOfCode: number;
    testCoverage: number;
    dependencies: number;
    vulnerableDependencies: number;
  };
} = {
  skillId: 'skill-1',
  skillName: 'Advanced Code Reviewer',
  authorName: 'techguru',
  overallScore: 87,
  securityScore: 92,
  qualityScore: 85,
  reliabilityScore: 88,
  documentationScore: 82,
  communityScore: 90,
  lastAuditDate: '2024-01-15',
  certificationStatus: 'pending',
  version: '2.1.0',
  submittedAt: '2024-01-20T10:30:00Z',
  auditLogs: [
    {
      id: 'log-1',
      action: 'Submitted for certification',
      performedBy: 'techguru',
      timestamp: '2024-01-20T10:30:00Z',
    },
    {
      id: 'log-2',
      action: 'Automated security scan completed',
      performedBy: 'system',
      timestamp: '2024-01-20T10:35:00Z',
      details: 'No critical issues found',
    },
    {
      id: 'log-3',
      action: 'Code quality review initiated',
      performedBy: 'reviewer-bot',
      timestamp: '2024-01-20T11:00:00Z',
    },
  ],
  securityFindings: [
    {
      id: 'finding-1',
      severity: 'medium',
      title: 'Outdated dependency detected',
      description: 'lodash@4.17.15 has known vulnerabilities. Update to 4.17.21 recommended.',
      status: 'open',
    },
    {
      id: 'finding-2',
      severity: 'low',
      title: 'Missing input validation',
      description: 'Parameter "maxResults" should be validated for numeric range.',
      status: 'acknowledged',
    },
  ],
  codeMetrics: {
    linesOfCode: 2450,
    testCoverage: 78,
    dependencies: 12,
    vulnerableDependencies: 1,
  },
};

// =============================================================================
// Detail Page
// =============================================================================

export default function TrustScoreDetailPage() {
  const params = useParams();
  const skillId = params.id as string;
  const [data, setData] = useState<typeof mockDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'security' | 'audit'>('overview');
  const [certifyReason, setCertifyReason] = useState('');
  const [showCertifyModal, setShowCertifyModal] = useState(false);
  const [actionType, setActionType] = useState<'approve' | 'reject'>('approve');

  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        await new Promise((resolve) => setTimeout(resolve, 500));
        // In production: fetch(`/api/admin/trust-scores/${skillId}`)
        setData(mockDetailData);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [skillId]);

  const handleCertificationAction = async () => {
    if (!data) return;
    
    // In production, this would be an API call
    console.log(`${actionType} skill ${skillId} with reason: ${certifyReason}`);
    
    setData({
      ...data,
      certificationStatus: actionType === 'approve' ? 'certified' : 'rejected',
    });
    setShowCertifyModal(false);
    setCertifyReason('');
  };

  const openModal = (type: 'approve' | 'reject') => {
    setActionType(type);
    setShowCertifyModal(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-gray-500">Skill not found</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center gap-4 mb-4">
            <a
              href="/admin/trust-scores"
              className="text-blue-600 hover:text-blue-700 text-sm"
            >
              ← Back to Dashboard
            </a>
          </div>
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-6">
              <TrustScoreBadge score={data.overallScore} size="lg" />
              <div>
                <h1 className="text-2xl font-bold text-gray-900">{data.skillName}</h1>
                <p className="text-gray-500">by {data.authorName} • v{data.version}</p>
                <div className="mt-2">
                  <CertificationStatus status={data.certificationStatus} />
                </div>
              </div>
            </div>
            {data.certificationStatus === 'pending' && (
              <div className="flex gap-2">
                <button
                  onClick={() => openModal('approve')}
                  className="px-4 py-2 bg-green-600 text-white rounded-md text-sm hover:bg-green-700"
                >
                  Approve & Certify
                </button>
                <button
                  onClick={() => openModal('reject')}
                  className="px-4 py-2 bg-red-100 text-red-700 rounded-md text-sm hover:bg-red-200"
                >
                  Reject
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex gap-8">
            {(['overview', 'security', 'audit'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`py-4 text-sm font-medium border-b-2 transition-colors ${
                  activeTab === tab
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                {tab.charAt(0).toUpperCase() + tab.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Score Breakdown */}
            <div className="bg-white rounded-lg border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Score Breakdown</h2>
              <ScoreBar label="Security" score={data.securityScore} />
              <ScoreBar label="Quality" score={data.qualityScore} />
              <ScoreBar label="Reliability" score={data.reliabilityScore} />
              <ScoreBar label="Documentation" score={data.documentationScore} />
              <ScoreBar label="Community" score={data.communityScore} />
            </div>

            {/* Code Metrics */}
            <div className="bg-white rounded-lg border border-gray-200 p-6">
              <h2 className="text-lg font-semibold text-gray-900 mb-4">Code Metrics</h2>
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Lines of Code</p>
                  <p className="text-2xl font-bold text-gray-900">
                    {data.codeMetrics.linesOfCode.toLocaleString()}
                  </p>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Test Coverage</p>
                  <p className="text-2xl font-bold text-gray-900">{data.codeMetrics.testCoverage}%</p>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Dependencies</p>
                  <p className="text-2xl font-bold text-gray-900">{data.codeMetrics.dependencies}</p>
                </div>
                <div className="p-4 bg-gray-50 rounded-lg">
                  <p className="text-sm text-gray-500">Vulnerable Deps</p>
                  <p className={`text-2xl font-bold ${data.codeMetrics.vulnerableDependencies > 0 ? 'text-red-600' : 'text-green-600'}`}>
                    {data.codeMetrics.vulnerableDependencies}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Security Findings</h2>
            {data.securityFindings.length === 0 ? (
              <p className="text-gray-500">No security findings.</p>
            ) : (
              <div className="space-y-4">
                {data.securityFindings.map((finding) => (
                  <div
                    key={finding.id}
                    className={`p-4 rounded-lg border ${
                      finding.severity === 'critical'
                        ? 'bg-red-50 border-red-200'
                        : finding.severity === 'high'
                        ? 'bg-orange-50 border-orange-200'
                        : finding.severity === 'medium'
                        ? 'bg-yellow-50 border-yellow-200'
                        : 'bg-blue-50 border-blue-200'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-medium px-2 py-1 rounded ${
                            finding.severity === 'critical'
                              ? 'bg-red-100 text-red-800'
                              : finding.severity === 'high'
                              ? 'bg-orange-100 text-orange-800'
                              : finding.severity === 'medium'
                              ? 'bg-yellow-100 text-yellow-800'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {finding.severity.toUpperCase()}
                        </span>
                        <h3 className="font-medium text-gray-900">{finding.title}</h3>
                      </div>
                      <span
                        className={`text-xs px-2 py-1 rounded ${
                          finding.status === 'resolved'
                            ? 'bg-green-100 text-green-800'
                            : finding.status === 'acknowledged'
                            ? 'bg-gray-100 text-gray-800'
                            : 'bg-yellow-100 text-yellow-800'
                        }`}
                      >
                        {finding.status}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600">{finding.description}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Audit Log</h2>
            <div className="space-y-4">
              {data.auditLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-4 pb-4 border-b border-gray-100 last:border-0">
                  <div className="w-2 h-2 mt-2 rounded-full bg-blue-500" />
                  <div className="flex-1">
                    <p className="font-medium text-gray-900">{log.action}</p>
                    {log.details && <p className="text-sm text-gray-500">{log.details}</p>}
                    <p className="text-xs text-gray-400 mt-1">
                      by {log.performedBy} • {new Date(log.timestamp).toLocaleString()}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Certification Modal */}
      {showCertifyModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 w-full max-w-md">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">
              {actionType === 'approve' ? 'Approve & Certify' : 'Reject'} Skill
            </h2>
            <p className="text-gray-600 mb-4">
              {actionType === 'approve'
                ? 'This will certify the skill and make the certification badge visible to users.'
                : 'Please provide a reason for rejecting this skill.'}
            </p>
            <textarea
              value={certifyReason}
              onChange={(e) => setCertifyReason(e.target.value)}
              placeholder={actionType === 'approve' ? 'Optional notes...' : 'Rejection reason (required)...'}
              className="w-full border border-gray-300 rounded-md p-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
              rows={4}
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowCertifyModal(false)}
                className="px-4 py-2 bg-gray-100 text-gray-700 rounded-md text-sm hover:bg-gray-200"
              >
                Cancel
              </button>
              <button
                onClick={handleCertificationAction}
                disabled={actionType === 'reject' && !certifyReason.trim()}
                className={`px-4 py-2 rounded-md text-sm text-white ${
                  actionType === 'approve'
                    ? 'bg-green-600 hover:bg-green-700'
                    : 'bg-red-600 hover:bg-red-700'
                } disabled:opacity-50 disabled:cursor-not-allowed`}
              >
                {actionType === 'approve' ? 'Certify' : 'Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
