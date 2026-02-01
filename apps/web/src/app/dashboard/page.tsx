'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  Package, 
  Download, 
  Star, 
  Plus,
  Settings,
  Key,
  DollarSign,
  LogOut
} from 'lucide-react';
import { useCurrentUser, useDashboardStats, useUserSkills, logout } from '@/lib/hooks';
import type { DashboardStats, UserSkill } from '@/lib/types';

// Fallback data when API is unavailable
const FALLBACK_STATS: DashboardStats = {
  totalSkills: 3,
  totalDownloads: 12453,
  totalEarnings: 2847.50,
  avgRating: 4.8,
};

const FALLBACK_SKILLS: UserSkill[] = [
  { id: '1', name: '@yourname/api-connector', version: '1.2.0', downloads: 5234, rating: 4.9, status: 'published' },
  { id: '2', name: '@yourname/test-helper', version: '0.9.0', downloads: 892, rating: 4.6, status: 'published' },
  { id: '3', name: '@yourname/doc-generator', version: '2.0.0-beta.1', downloads: 0, rating: null, status: 'draft' },
];

export default function DashboardPage() {
  const router = useRouter();
  const { user, loading: userLoading } = useCurrentUser();
  const { data: statsData, loading: statsLoading } = useDashboardStats();
  const { data: skillsData, loading: skillsLoading } = useUserSkills();

  // Use API data or fallbacks
  const stats = statsData || FALLBACK_STATS;
  const recentSkills = skillsData?.skills || FALLBACK_SKILLS;

  useEffect(() => {
    const token = localStorage.getItem('sf_token');
    if (!token) {
      router.push('/login');
    }
  }, [router]);

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  if (userLoading) {
    return (
      <div className="min-h-[calc(100vh-200px)] flex items-center justify-center">
        <div className="animate-pulse text-gray-500">Loading...</div>
      </div>
    );
  }

  if (!user) {
    return null; // Will redirect
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex justify-between items-start mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">
            Welcome back, {user?.displayName?.split(' ')[0]}!
          </h1>
          <p className="text-gray-600 mt-1">
            Here's what's happening with your skills
          </p>
        </div>
        <Link
          href="/dashboard/skills/new"
          className="flex items-center gap-2 bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700 transition-colors"
        >
          <Plus className="h-5 w-5" />
          New Skill
        </Link>
      </div>

      {/* Quick Nav */}
      <div className="flex gap-2 mb-8 border-b border-gray-200 pb-4">
        <Link 
          href="/dashboard" 
          className="px-4 py-2 bg-primary-50 text-primary-700 rounded-lg font-medium"
        >
          Overview
        </Link>
        <Link 
          href="/dashboard/skills" 
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
        >
          My Skills
        </Link>
        <Link 
          href="/dashboard/analytics" 
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
        >
          Analytics
        </Link>
        <Link 
          href="/dashboard/api-keys" 
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
        >
          API Keys
        </Link>
        <Link 
          href="/dashboard/settings" 
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
        >
          Settings
        </Link>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-blue-100 rounded-lg">
              <Package className="h-6 w-6 text-blue-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Published Skills</p>
              <p className="text-2xl font-bold text-gray-900">
                {statsLoading ? '...' : stats.totalSkills}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-green-100 rounded-lg">
              <Download className="h-6 w-6 text-green-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Total Downloads</p>
              <p className="text-2xl font-bold text-gray-900">
                {statsLoading ? '...' : stats.totalDownloads.toLocaleString()}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-yellow-100 rounded-lg">
              <Star className="h-6 w-6 text-yellow-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Average Rating</p>
              <p className="text-2xl font-bold text-gray-900">
                {statsLoading ? '...' : stats.avgRating.toFixed(1)}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-purple-100 rounded-lg">
              <DollarSign className="h-6 w-6 text-purple-600" />
            </div>
            <div>
              <p className="text-sm text-gray-500">Total Earnings</p>
              <p className="text-2xl font-bold text-gray-900">
                {statsLoading ? '...' : `$${stats.totalEarnings.toLocaleString()}`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Recent Skills */}
        <div className="lg:col-span-2 bg-white rounded-xl shadow-sm border border-gray-200">
          <div className="p-6 border-b border-gray-200 flex justify-between items-center">
            <h2 className="text-lg font-semibold text-gray-900">Your Skills</h2>
            <Link href="/dashboard/skills" className="text-primary-600 hover:text-primary-700 text-sm">
              View all →
            </Link>
          </div>
          <div className="divide-y divide-gray-100">
            {skillsLoading ? (
              <div className="p-6 animate-pulse">
                <div className="h-6 bg-gray-200 rounded w-1/2 mb-2"></div>
                <div className="h-4 bg-gray-200 rounded w-1/4"></div>
              </div>
            ) : recentSkills.map((skill) => (
              <div key={skill.id || skill.name} className="p-6 hover:bg-gray-50 transition-colors">
                <div className="flex justify-between items-start">
                  <div>
                    <Link 
                      href={`/dashboard/skills/${encodeURIComponent(skill.name)}`}
                      className="font-medium text-gray-900 hover:text-primary-600"
                    >
                      {skill.name}
                    </Link>
                    <p className="text-sm text-gray-500 mt-1">v{skill.version}</p>
                  </div>
                  <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                    skill.status === 'published' 
                      ? 'bg-green-100 text-green-700' 
                      : 'bg-gray-100 text-gray-600'
                  }`}>
                    {skill.status}
                  </span>
                </div>
                <div className="flex gap-6 mt-3 text-sm text-gray-500">
                  <span className="flex items-center gap-1">
                    <Download className="h-4 w-4" />
                    {skill.downloads.toLocaleString()} downloads
                  </span>
                  {skill.rating && (
                    <span className="flex items-center gap-1">
                      <Star className="h-4 w-4 text-yellow-500" />
                      {skill.rating}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Quick Actions */}
        <div className="space-y-6">
          <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Quick Actions</h2>
            <div className="space-y-3">
              <Link
                href="/dashboard/skills/new"
                className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-lg transition-colors"
              >
                <Plus className="h-5 w-5 text-gray-400" />
                <span className="text-gray-700">Create new skill</span>
              </Link>
              <Link
                href="/dashboard/api-keys"
                className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-lg transition-colors"
              >
                <Key className="h-5 w-5 text-gray-400" />
                <span className="text-gray-700">Manage API keys</span>
              </Link>
              <Link
                href="/dashboard/settings"
                className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-lg transition-colors"
              >
                <Settings className="h-5 w-5 text-gray-400" />
                <span className="text-gray-700">Account settings</span>
              </Link>
              <button
                onClick={handleLogout}
                className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-lg transition-colors w-full text-left"
              >
                <LogOut className="h-5 w-5 text-gray-400" />
                <span className="text-gray-700">Sign out</span>
              </button>
            </div>
          </div>

          {/* Getting Started */}
          <div className="bg-gradient-to-br from-primary-500 to-primary-700 rounded-xl p-6 text-white">
            <h2 className="text-lg font-semibold mb-2">Ready to publish?</h2>
            <p className="text-primary-100 text-sm mb-4">
              Learn how to create and publish your first skill with our getting started guide.
            </p>
            <Link
              href="/docs/creating-skills"
              className="inline-block bg-white text-primary-600 px-4 py-2 rounded-lg font-medium hover:bg-primary-50 transition-colors"
            >
              Read the guide
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
