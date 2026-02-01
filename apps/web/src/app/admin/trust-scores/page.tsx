'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  TrustScoreCard,
  TrustScoreStats,
  TrustScoreFilters,
  TrustScoreData,
} from '../../../components/admin/trust-score-components';

// =============================================================================
// Mock Data (replace with API calls in production)
// =============================================================================

const mockTrustScores: TrustScoreData[] = [
  {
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
  },
  {
    skillId: 'skill-2',
    skillName: 'Database Query Optimizer',
    authorName: 'dbmaster',
    overallScore: 94,
    securityScore: 96,
    qualityScore: 93,
    reliabilityScore: 95,
    documentationScore: 91,
    communityScore: 88,
    lastAuditDate: '2024-01-10',
    certificationStatus: 'certified',
    version: '1.5.2',
    submittedAt: '2024-01-12T14:20:00Z',
  },
  {
    skillId: 'skill-3',
    skillName: 'API Documentation Generator',
    authorName: 'docwriter',
    overallScore: 72,
    securityScore: 78,
    qualityScore: 70,
    reliabilityScore: 68,
    documentationScore: 85,
    communityScore: 65,
    lastAuditDate: null,
    certificationStatus: 'pending',
    version: '1.0.0',
    submittedAt: '2024-01-25T09:15:00Z',
  },
  {
    skillId: 'skill-4',
    skillName: 'Legacy Code Migrator',
    authorName: 'migratorpro',
    overallScore: 45,
    securityScore: 40,
    qualityScore: 50,
    reliabilityScore: 42,
    documentationScore: 55,
    communityScore: 38,
    lastAuditDate: '2024-01-05',
    certificationStatus: 'rejected',
    version: '0.9.1',
    submittedAt: '2024-01-08T11:45:00Z',
  },
  {
    skillId: 'skill-5',
    skillName: 'Test Suite Generator',
    authorName: 'testmaster',
    overallScore: 81,
    securityScore: 85,
    qualityScore: 80,
    reliabilityScore: 82,
    documentationScore: 78,
    communityScore: 79,
    lastAuditDate: '2023-06-15',
    certificationStatus: 'expired',
    version: '3.2.1',
    submittedAt: '2023-06-20T16:30:00Z',
  },
];

const mockStats = {
  totalSkills: 156,
  certifiedSkills: 89,
  pendingReview: 23,
  rejectedThisMonth: 7,
  averageTrustScore: 76,
};

// =============================================================================
// Admin Dashboard Page
// =============================================================================

export default function TrustScoreAdminPage() {
  const [trustScores, setTrustScores] = useState<TrustScoreData[]>([]);
  const [filteredScores, setFilteredScores] = useState<TrustScoreData[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Fetch data on mount
  useEffect(() => {
    // In production, this would be an API call
    const fetchData = async () => {
      setLoading(true);
      try {
        // Simulate API delay
        await new Promise((resolve) => setTimeout(resolve, 500));
        setTrustScores(mockTrustScores);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Filter scores based on status and search
  useEffect(() => {
    let filtered = trustScores;

    if (selectedStatus !== 'all') {
      filtered = filtered.filter((s) => s.certificationStatus === selectedStatus);
    }

    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (s) =>
          s.skillName.toLowerCase().includes(query) ||
          s.authorName.toLowerCase().includes(query)
      );
    }

    setFilteredScores(filtered);
  }, [trustScores, selectedStatus, searchQuery]);

  // Clear notification after 3 seconds
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 3000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  const handleApprove = useCallback(async (skillId: string) => {
    try {
      // In production, this would be an API call
      // await fetch(`/api/admin/trust-scores/${skillId}/certify`, { method: 'POST' });
      
      setTrustScores((prev) =>
        prev.map((s) =>
          s.skillId === skillId ? { ...s, certificationStatus: 'certified' as const } : s
        )
      );
      setNotification({ type: 'success', message: 'Skill certified successfully!' });
    } catch {
      setNotification({ type: 'error', message: 'Failed to certify skill.' });
    }
  }, []);

  const handleReject = useCallback(async (skillId: string, reason: string) => {
    try {
      // In production, this would be an API call
      // await fetch(`/api/admin/trust-scores/${skillId}/reject`, {
      //   method: 'POST',
      //   body: JSON.stringify({ reason }),
      // });
      
      console.log('Rejection reason:', reason);
      setTrustScores((prev) =>
        prev.map((s) =>
          s.skillId === skillId ? { ...s, certificationStatus: 'rejected' as const } : s
        )
      );
      setNotification({ type: 'success', message: 'Skill rejected.' });
    } catch {
      setNotification({ type: 'error', message: 'Failed to reject skill.' });
    }
  }, []);

  const handleViewDetails = useCallback((skillId: string) => {
    // In production, navigate to detail page
    window.location.href = `/admin/trust-scores/${skillId}`;
  }, []);

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Trust Score Management</h1>
              <p className="mt-1 text-sm text-gray-500">
                Review and certify skills based on their trust scores
              </p>
            </div>
            <div className="flex items-center gap-4">
              <button className="px-4 py-2 bg-gray-100 text-gray-700 rounded-md text-sm hover:bg-gray-200">
                Export Report
              </button>
              <button className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm hover:bg-blue-700">
                Run Audit Scan
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Notification */}
        {notification && (
          <div
            data-testid={notification.type === 'success' ? 'toast-success' : 'toast-error'}
            className={`mb-6 p-4 rounded-md ${
              notification.type === 'success'
                ? 'bg-green-50 text-green-800 border border-green-200'
                : 'bg-red-50 text-red-800 border border-red-200'
            }`}
          >
            {notification.message}
          </div>
        )}

        {/* Stats */}
        <TrustScoreStats stats={mockStats} />

        {/* Filters */}
        <TrustScoreFilters
          selectedStatus={selectedStatus}
          onStatusChange={setSelectedStatus}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />

        {/* Loading State */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
          </div>
        ) : (
          <>
            {/* Results Count */}
            <div className="mb-4 text-sm text-gray-500">
              Showing {filteredScores.length} of {trustScores.length} skills
            </div>

            {/* Trust Score Cards */}
            {filteredScores.length === 0 ? (
              <div className="bg-white rounded-lg border border-gray-200 p-12 text-center">
                <p className="text-gray-500">No skills found matching your criteria.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredScores.map((score) => (
                  <TrustScoreCard
                    key={score.skillId}
                    data={score}
                    onApprove={handleApprove}
                    onReject={handleReject}
                    onViewDetails={handleViewDetails}
                  />
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
