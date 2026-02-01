'use client';

import { use } from 'react';
import Link from 'next/link';
import { ReviewSection } from '@/components/review-section';
import { useSkill } from '@/lib/hooks';
import { categoryDisplayNames } from '@/lib/types';
import type { Skill, SkillCategory } from '@/lib/types';

// Fallback data when API is unavailable
const FALLBACK_SKILL: Skill = {
  id: '1',
  name: '@skillforge/github',
  description: 'GitHub integration for Copilot agents - access repositories, issues, PRs, and more',
  longDescription: `The GitHub skill provides comprehensive access to the GitHub API for your Copilot agents. 
    
With this skill, your agents can:
- List and search repositories
- Read and create issues
- Review pull requests
- Access file contents
- Manage branches and commits

This is the official GitHub integration maintained by the SkillForge team.`,
  version: '1.0.0',
  author: {
    username: 'skillforge',
    displayName: 'SkillForge',
  },
  category: 'INTEGRATIONS',
  downloads: 12453,
  rating: 4.9,
  reviewCount: 156,
  license: 'MIT',
  isFree: true,
  isVerified: true,
  repository: 'https://github.com/skillforge/github-skill',
  documentation: 'https://docs.skillforge.dev/skills/github',
  keywords: ['github', 'git', 'repositories', 'issues', 'pull-requests'],
  capabilities: ['github:read', 'github:write'],
  tools: [
    { name: 'github_get_repo', description: 'Get information about a GitHub repository' },
    { name: 'github_list_issues', description: 'List issues in a repository with filters' },
    { name: 'github_get_issue', description: 'Get details of a specific issue' },
    { name: 'github_create_issue', description: 'Create a new issue in a repository' },
    { name: 'github_list_prs', description: 'List pull requests with filters' },
    { name: 'github_get_pr', description: 'Get details of a specific pull request' },
    { name: 'github_get_file', description: 'Get contents of a file from a repository' },
  ],
  versions: [
    { version: '1.0.0', publishedAt: '2026-01-15' },
    { version: '0.9.0', publishedAt: '2026-01-01' },
    { version: '0.8.0', publishedAt: '2025-12-15' },
  ],
  changelog: `## 1.0.0 (2026-01-15)

### Features
- Added github_create_issue tool
- Added support for GitHub Enterprise
- Improved error handling

### Bug Fixes
- Fixed rate limiting issues
- Fixed pagination for large result sets`,
};

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}

function LoadingSkeleton() {
  return (
    <div className="max-w-7xl mx-auto px-4 py-8 animate-pulse">
      <div className="h-4 bg-gray-200 rounded w-32 mb-6"></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <div className="h-8 bg-gray-200 rounded w-2/3 mb-4"></div>
            <div className="h-4 bg-gray-200 rounded w-full mb-6"></div>
            <div className="h-12 bg-gray-200 rounded mb-4"></div>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <div className="h-6 bg-gray-200 rounded w-24 mb-4"></div>
            <div className="h-32 bg-gray-200 rounded"></div>
          </div>
        </div>
        <div className="space-y-6">
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <div className="h-6 bg-gray-200 rounded w-20 mb-4"></div>
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-4 bg-gray-200 rounded"></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SkillDetailPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = use(params);
  const decodedName = decodeURIComponent(name);
  
  // Fetch skill from API
  const { data: skill, loading, error } = useSkill(decodedName);
  
  // Use fallback for known skills when API is unavailable
  const displaySkill = skill || (decodedName === '@skillforge/github' ? FALLBACK_SKILL : null);
  const displayCategory = displaySkill 
    ? categoryDisplayNames[displaySkill.category as SkillCategory] || displaySkill.category
    : '';

  if (loading) {
    return <LoadingSkeleton />;
  }

  if (!displaySkill) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Skill Not Found</h1>
        <p className="text-gray-600 mb-8">
          The skill &quot;{decodedName}&quot; could not be found.
          {error && <span className="block text-sm text-amber-600 mt-2">API Error: {error}</span>}
        </p>
        <Link href="/skills" className="text-primary-600 hover:text-primary-700">
          ← Back to Skills
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Breadcrumb */}
      <nav className="mb-6 text-sm">
        <Link href="/skills" className="text-gray-500 hover:text-gray-700">
          Skills
        </Link>
        <span className="mx-2 text-gray-400">/</span>
        <span className="text-gray-900">{displaySkill.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2">
          {/* Header */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h1 className="text-3xl font-bold text-gray-900 mb-2">{displaySkill.name}</h1>
                <p className="text-gray-600">{displaySkill.description}</p>
              </div>
              {displaySkill.isVerified && (
                <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-sm">
                  ✓ Verified
                </span>
              )}
            </div>

            <div className="flex items-center gap-6 text-sm text-gray-600 mb-6">
              <span>by {displaySkill.author.displayName}</span>
              <span>★ {(displaySkill.rating || 0).toFixed(1)} ({displaySkill.reviewCount} reviews)</span>
              <span>↓ {formatNumber(displaySkill.downloads)} downloads</span>
              <span className="bg-gray-100 px-2 py-1 rounded">{displayCategory}</span>
            </div>

            {/* Install Command */}
            <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm mb-4">
              <span className="text-gray-400">$ </span>
              skillforge install {displaySkill.name}
            </div>

            <div className="flex gap-3">
              <button className="bg-primary-600 text-white px-6 py-2 rounded-lg font-semibold hover:bg-primary-700">
                {displaySkill.isFree ? 'Install' : `Buy for $${displaySkill.price}/mo`}
              </button>
              {displaySkill.documentation && (
                <a
                  href={displaySkill.documentation}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="border border-gray-300 text-gray-700 px-6 py-2 rounded-lg font-semibold hover:bg-gray-50"
                >
                  Documentation
                </a>
              )}
            </div>
          </div>

          {/* Description */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">About</h2>
            <div className="prose text-gray-700 whitespace-pre-line">
              {displaySkill.longDescription || displaySkill.description}
            </div>
          </div>

          {/* Tools */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">
              Tools ({displaySkill.tools?.length || 0})
            </h2>
            <div className="space-y-4">
              {(displaySkill.tools || []).map((tool) => (
                <div key={tool.name} className="border-l-4 border-primary-500 pl-4">
                  <code className="text-primary-600 font-semibold">{tool.name}</code>
                  <p className="text-gray-600 text-sm mt-1">{tool.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Changelog */}
          {displaySkill.changelog && (
            <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
              <h2 className="text-xl font-bold text-gray-900 mb-4">Changelog</h2>
              <div className="prose prose-sm text-gray-700 whitespace-pre-line font-mono bg-gray-50 p-4 rounded-lg">
                {displaySkill.changelog}
              </div>
            </div>
          )}

          {/* Reviews */}
          <ReviewSection 
            avgRating={displaySkill.rating || 0}
            reviewCount={displaySkill.reviewCount}
          />
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Quick Info */}
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="font-bold text-gray-900 mb-4">Details</h3>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-500">Version</dt>
                <dd className="font-medium">{displaySkill.version}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">License</dt>
                <dd className="font-medium">{displaySkill.license}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Price</dt>
                <dd className="font-medium">
                  {displaySkill.isFree ? (
                    <span className="text-green-600">Free</span>
                  ) : (
                    `$${displaySkill.price}/mo`
                  )}
                </dd>
              </div>
              {displaySkill.repository && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">Repository</dt>
                  <dd>
                    <a
                      href={displaySkill.repository}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary-600 hover:text-primary-700"
                    >
                      GitHub →
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </div>

          {/* Keywords */}
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="font-bold text-gray-900 mb-4">Keywords</h3>
            <div className="flex flex-wrap gap-2">
              {(displaySkill.keywords || []).map((keyword) => (
                <Link
                  key={keyword}
                  href={`/skills?q=${keyword}`}
                  className="bg-gray-100 text-gray-700 px-3 py-1 rounded-full text-sm hover:bg-gray-200"
                >
                  {keyword}
                </Link>
              ))}
            </div>
          </div>

          {/* Capabilities */}
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="font-bold text-gray-900 mb-4">Capabilities</h3>
            <ul className="space-y-2">
              {(displaySkill.capabilities || []).map((cap) => (
                <li key={cap} className="flex items-center gap-2 text-sm">
                  <span className="text-green-500">✓</span>
                  <code className="bg-gray-100 px-2 py-0.5 rounded">{cap}</code>
                </li>
              ))}
            </ul>
          </div>

          {/* Versions */}
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="font-bold text-gray-900 mb-4">Versions</h3>
            <ul className="space-y-2 text-sm">
              {(displaySkill.versions || []).map((v) => (
                <li key={v.version} className="flex justify-between">
                  <span className="font-mono">{v.version}</span>
                  <span className="text-gray-500">{v.publishedAt}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
