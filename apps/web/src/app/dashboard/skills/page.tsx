'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  Package, 
  Download, 
  Star, 
  Plus,
  Search,
  MoreVertical,
  Edit,
  Trash2,
  ExternalLink,
  AlertTriangle
} from 'lucide-react';

interface Skill {
  id: string;
  name: string;
  description: string;
  version: string;
  downloads: number;
  rating: number | null;
  status: 'published' | 'draft' | 'deprecated';
  category: string;
  createdAt: string;
  updatedAt: string;
}

const MOCK_SKILLS: Skill[] = [
  {
    id: '1',
    name: '@yourname/api-connector',
    description: 'Universal API connector for REST and GraphQL endpoints',
    version: '1.2.0',
    downloads: 5234,
    rating: 4.9,
    status: 'published',
    category: 'Integrations',
    createdAt: '2025-09-15',
    updatedAt: '2026-01-10',
  },
  {
    id: '2',
    name: '@yourname/test-helper',
    description: 'Generate unit tests and integration tests from code',
    version: '0.9.0',
    downloads: 892,
    rating: 4.6,
    status: 'published',
    category: 'Testing',
    createdAt: '2025-11-20',
    updatedAt: '2026-01-05',
  },
  {
    id: '3',
    name: '@yourname/doc-generator',
    description: 'Auto-generate API documentation from source code',
    version: '2.0.0-beta.1',
    downloads: 0,
    rating: null,
    status: 'draft',
    category: 'Documentation',
    createdAt: '2026-01-15',
    updatedAt: '2026-01-28',
  },
  {
    id: '4',
    name: '@yourname/legacy-helper',
    description: 'Helper utilities for legacy system integration (deprecated)',
    version: '1.0.5',
    downloads: 1245,
    rating: 3.8,
    status: 'deprecated',
    category: 'Integrations',
    createdAt: '2024-06-10',
    updatedAt: '2025-08-01',
  },
];

export default function MySkillsPage() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('sf_token');
    if (!token) {
      router.push('/login');
      return;
    }
    
    // Simulate API call
    setSkills(MOCK_SKILLS);
    setIsLoading(false);
  }, [router]);

  const filteredSkills = skills.filter(skill => {
    const matchesSearch = skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      skill.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || skill.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'published':
        return 'bg-green-100 text-green-700';
      case 'draft':
        return 'bg-gray-100 text-gray-600';
      case 'deprecated':
        return 'bg-orange-100 text-orange-700';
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
      {/* Header */}
      <div className="flex justify-between items-start mb-8">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">My Skills</h1>
          <p className="text-gray-600 mt-1">
            Manage and monitor your published skills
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
          className="px-4 py-2 text-gray-600 hover:bg-gray-100 rounded-lg"
        >
          Overview
        </Link>
        <Link 
          href="/dashboard/skills" 
          className="px-4 py-2 bg-primary-50 text-primary-700 rounded-lg font-medium"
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

      {/* Filters */}
      <div className="flex gap-4 mb-6">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-5 w-5 text-gray-400" />
          <input
            type="text"
            placeholder="Search skills..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
        >
          <option value="all">All Status</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="deprecated">Deprecated</option>
        </select>
      </div>

      {/* Skills List */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200">
        {filteredSkills.length === 0 ? (
          <div className="p-12 text-center">
            <Package className="h-12 w-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-1">No skills found</h3>
            <p className="text-gray-500 mb-4">
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your filters'
                : 'Get started by creating your first skill'
              }
            </p>
            {!searchQuery && statusFilter === 'all' && (
              <Link
                href="/dashboard/skills/new"
                className="inline-flex items-center gap-2 bg-primary-600 text-white px-4 py-2 rounded-lg hover:bg-primary-700 transition-colors"
              >
                <Plus className="h-5 w-5" />
                Create Skill
              </Link>
            )}
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50">
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Skill</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Status</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Version</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Downloads</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Rating</th>
                <th className="text-left px-6 py-4 text-sm font-medium text-gray-500">Updated</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredSkills.map((skill) => (
                <tr key={skill.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4">
                    <div>
                      <Link 
                        href={`/dashboard/skills/${encodeURIComponent(skill.name)}`}
                        className="font-medium text-gray-900 hover:text-primary-600"
                      >
                        {skill.name}
                      </Link>
                      <p className="text-sm text-gray-500 mt-0.5 line-clamp-1">{skill.description}</p>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-medium ${getStatusBadge(skill.status)}`}>
                      {skill.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-600">v{skill.version}</td>
                  <td className="px-6 py-4">
                    <span className="flex items-center gap-1 text-sm text-gray-600">
                      <Download className="h-4 w-4" />
                      {skill.downloads.toLocaleString()}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    {skill.rating ? (
                      <span className="flex items-center gap-1 text-sm text-gray-600">
                        <Star className="h-4 w-4 text-yellow-500" />
                        {skill.rating.toFixed(1)}
                      </span>
                    ) : (
                      <span className="text-sm text-gray-400">—</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-sm text-gray-500">
                    {new Date(skill.updatedAt).toLocaleDateString()}
                  </td>
                  <td className="px-6 py-4">
                    <div className="relative">
                      <button
                        onClick={() => setOpenMenu(openMenu === skill.id ? null : skill.id)}
                        className="p-1 hover:bg-gray-100 rounded"
                      >
                        <MoreVertical className="h-5 w-5 text-gray-400" />
                      </button>
                      {openMenu === skill.id && (
                        <div className="absolute right-0 mt-1 w-48 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10">
                          <Link
                            href={`/dashboard/skills/${encodeURIComponent(skill.name)}/edit`}
                            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                          >
                            <Edit className="h-4 w-4" />
                            Edit skill
                          </Link>
                          <Link
                            href={`/skills/${encodeURIComponent(skill.name)}`}
                            className="flex items-center gap-2 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                          >
                            <ExternalLink className="h-4 w-4" />
                            View public page
                          </Link>
                          {skill.status === 'published' && (
                            <button className="flex items-center gap-2 px-4 py-2 text-sm text-orange-600 hover:bg-orange-50 w-full">
                              <AlertTriangle className="h-4 w-4" />
                              Deprecate
                            </button>
                          )}
                          {skill.status === 'draft' && (
                            <button className="flex items-center gap-2 px-4 py-2 text-sm text-red-600 hover:bg-red-50 w-full">
                              <Trash2 className="h-4 w-4" />
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
