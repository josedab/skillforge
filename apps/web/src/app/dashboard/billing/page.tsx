'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  CreditCard,
  Calendar,
  ExternalLink,
  DollarSign,
  Package,
  Clock,
  AlertCircle,
} from 'lucide-react';

interface Purchase {
  id: string;
  skillId: string;
  skillName: string;
  amount: number;
  currency: string;
  status: 'active' | 'cancelled' | 'expired';
  type: 'subscription' | 'one_time';
  createdAt: string;
  expiresAt?: string;
}

interface EarningsSummary {
  totalGross: number;
  platformFee: number;
  totalEarnings: number;
  currency: string;
  pendingPayout: number;
  lastPayout: string | null;
}

const MOCK_PURCHASES: Purchase[] = [
  {
    id: 'purchase_1',
    skillId: 'skill_1',
    skillName: '@acme/jira-integration',
    amount: 29.99,
    currency: 'USD',
    status: 'active',
    type: 'subscription',
    createdAt: '2026-01-15T00:00:00Z',
    expiresAt: '2026-02-15T00:00:00Z',
  },
  {
    id: 'purchase_2',
    skillId: 'skill_2',
    skillName: '@premium/data-analyzer',
    amount: 49.99,
    currency: 'USD',
    status: 'active',
    type: 'one_time',
    createdAt: '2025-12-01T00:00:00Z',
  },
];

const MOCK_EARNINGS: EarningsSummary = {
  totalGross: 2847.50,
  platformFee: 854.25,
  totalEarnings: 1993.25,
  currency: 'USD',
  pendingPayout: 523.00,
  lastPayout: '2026-01-01',
};

export default function BillingPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [earnings, setEarnings] = useState<EarningsSummary | null>(null);
  const [activeTab, setActiveTab] = useState<'purchases' | 'earnings'>('purchases');

  useEffect(() => {
    const token = localStorage.getItem('sf_token');
    if (!token) {
      router.push('/login');
      return;
    }

    setPurchases(MOCK_PURCHASES);
    setEarnings(MOCK_EARNINGS);
    setIsLoading(false);
  }, [router]);

  const handleManageSubscription = async () => {
    alert('Redirecting to Stripe billing portal...');
  };

  const handleRequestPayout = async () => {
    alert('Payout requested! You will receive funds within 3-5 business days.');
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-700';
      case 'cancelled':
        return 'bg-gray-100 text-gray-600';
      case 'expired':
        return 'bg-red-100 text-red-700';
      default:
        return 'bg-gray-100 text-gray-600';
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center">
        <div className="animate-pulse text-gray-500">Loading...</div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Billing & Payments</h1>
        <p className="text-gray-600 mt-1">Manage your subscriptions and view your earnings</p>
      </div>

      {/* Quick Nav */}
      <div className="flex gap-2 mb-8 border-b border-gray-200 pb-4">
        <Link href="/dashboard" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Overview</Link>
        <Link href="/dashboard/skills" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">My Skills</Link>
        <Link href="/dashboard/analytics" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Analytics</Link>
        <Link href="/dashboard/billing" className="px-4 py-2 bg-primary-50 text-primary-700 rounded-lg font-medium">Billing</Link>
        <Link href="/dashboard/settings" className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg">Settings</Link>
      </div>

      {/* Tabs */}
      <div className="flex gap-4 mb-8">
        <button
          onClick={() => setActiveTab('purchases')}
          className={`px-6 py-3 rounded-lg font-medium transition-colors ${
            activeTab === 'purchases' ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            My Purchases
          </span>
        </button>
        <button
          onClick={() => setActiveTab('earnings')}
          className={`px-6 py-3 rounded-lg font-medium transition-colors ${
            activeTab === 'earnings' ? 'bg-primary-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
          }`}
        >
          <span className="flex items-center gap-2">
            <DollarSign className="h-5 w-5" />
            Creator Earnings
          </span>
        </button>
      </div>

      {/* Purchases Tab */}
      {activeTab === 'purchases' && (
        <div>
          {purchases.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 p-12 text-center">
              <Package className="h-12 w-12 text-gray-300 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-gray-900 mb-2">No purchases yet</h3>
              <p className="text-gray-600 mb-4">Browse the marketplace to discover premium skills</p>
              <Link href="/skills" className="inline-block bg-primary-600 text-white px-6 py-2 rounded-lg hover:bg-primary-700 transition-colors">
                Browse Skills
              </Link>
            </div>
          ) : (
            <div className="bg-white rounded-xl border border-gray-200">
              <div className="p-6 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900">Active Subscriptions & Purchases</h2>
              </div>
              <div className="divide-y divide-gray-100">
                {purchases.map((purchase) => (
                  <div key={purchase.id} className="p-6 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-primary-100 rounded-lg">
                        <Package className="h-6 w-6 text-primary-600" />
                      </div>
                      <div>
                        <Link href={`/skills/${encodeURIComponent(purchase.skillName)}`} className="font-medium text-gray-900 hover:text-primary-600">
                          {purchase.skillName}
                        </Link>
                        <div className="flex items-center gap-4 mt-1 text-sm text-gray-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="h-4 w-4" />
                            Purchased {new Date(purchase.createdAt).toLocaleDateString()}
                          </span>
                          {purchase.type === 'subscription' && purchase.expiresAt && (
                            <span className="flex items-center gap-1">
                              <Clock className="h-4 w-4" />
                              Renews {new Date(purchase.expiresAt).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="font-semibold text-gray-900">
                          ${purchase.amount.toFixed(2)}
                          {purchase.type === 'subscription' && <span className="text-gray-500 font-normal">/mo</span>}
                        </p>
                        <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${getStatusBadge(purchase.status)}`}>
                          {purchase.status}
                        </span>
                      </div>
                      {purchase.type === 'subscription' && purchase.status === 'active' && (
                        <button onClick={handleManageSubscription} className="flex items-center gap-1 text-sm text-primary-600 hover:text-primary-700">
                          Manage <ExternalLink className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Earnings Tab */}
      {activeTab === 'earnings' && earnings && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-sm text-gray-500 mb-1">Total Gross Revenue</p>
              <p className="text-2xl font-bold text-gray-900">${earnings.totalGross.toFixed(2)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-sm text-gray-500 mb-1">Platform Fee (30%)</p>
              <p className="text-2xl font-bold text-gray-500">-${earnings.platformFee.toFixed(2)}</p>
            </div>
            <div className="bg-white rounded-xl border border-gray-200 p-6">
              <p className="text-sm text-gray-500 mb-1">Your Earnings (70%)</p>
              <p className="text-2xl font-bold text-green-600">${earnings.totalEarnings.toFixed(2)}</p>
            </div>
            <div className="bg-gradient-to-br from-primary-600 to-primary-700 rounded-xl p-6 text-white">
              <p className="text-sm text-primary-100 mb-1">Available for Payout</p>
              <p className="text-2xl font-bold">${earnings.pendingPayout.toFixed(2)}</p>
              <button
                onClick={handleRequestPayout}
                disabled={earnings.pendingPayout < 50}
                className="mt-3 w-full bg-white text-primary-600 py-2 rounded-lg font-medium hover:bg-primary-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                Request Payout
              </button>
            </div>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-blue-500 flex-shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="text-blue-900 font-medium">Payout Information</p>
              <p className="text-blue-700">
                Payouts are processed within 3-5 business days. Minimum payout amount is $50.
                {earnings.lastPayout && <span> Last payout was on {new Date(earnings.lastPayout).toLocaleDateString()}.</span>}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Payout Method</h3>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-gray-100 rounded-lg">
                  <CreditCard className="h-6 w-6 text-gray-600" />
                </div>
                <div>
                  <p className="font-medium text-gray-900">Bank Account (ACH)</p>
                  <p className="text-sm text-gray-500">••••1234 - Wells Fargo</p>
                </div>
              </div>
              <button className="text-primary-600 hover:text-primary-700 font-medium">Update</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
