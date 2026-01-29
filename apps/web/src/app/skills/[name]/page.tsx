'use client';

import { use } from 'react';
import Link from 'next/link';

// Mock data - in production this would be fetched from API
const SKILL_DETAILS: Record<string, SkillDetail> = {
  '@skillforge/github': {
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
    category: 'Integrations',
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
  },
};

interface SkillDetail {
  name: string;
  description: string;
  longDescription: string;
  version: string;
  author: {
    username: string;
    displayName: string;
  };
  category: string;
  downloads: number;
  rating: number;
  reviewCount: number;
  license: string;
  isFree: boolean;
  isVerified: boolean;
  price?: number;
  repository?: string;
  documentation?: string;
  keywords: string[];
  capabilities: string[];
  tools: Array<{ name: string; description: string }>;
  versions: Array<{ version: string; publishedAt: string }>;
  changelog?: string;
}

function formatNumber(num: number): string {
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toString();
}

export default function SkillDetailPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = use(params);
  const decodedName = decodeURIComponent(name);
  const skill = SKILL_DETAILS[decodedName];

  if (!skill) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">Skill Not Found</h1>
        <p className="text-gray-600 mb-8">
          The skill &quot;{decodedName}&quot; could not be found.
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
        <span className="text-gray-900">{skill.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Main Content */}
        <div className="lg:col-span-2">
          {/* Header */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h1 className="text-3xl font-bold text-gray-900 mb-2">{skill.name}</h1>
                <p className="text-gray-600">{skill.description}</p>
              </div>
              {skill.isVerified && (
                <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-sm">
                  ✓ Verified
                </span>
              )}
            </div>

            <div className="flex items-center gap-6 text-sm text-gray-600 mb-6">
              <span>by {skill.author.displayName}</span>
              <span>★ {skill.rating.toFixed(1)} ({skill.reviewCount} reviews)</span>
              <span>↓ {formatNumber(skill.downloads)} downloads</span>
              <span className="bg-gray-100 px-2 py-1 rounded">{skill.category}</span>
            </div>

            {/* Install Command */}
            <div className="bg-gray-900 text-white p-4 rounded-lg font-mono text-sm mb-4">
              <span className="text-gray-400">$ </span>
              skillforge install {skill.name}
            </div>

            <div className="flex gap-3">
              <button className="bg-primary-600 text-white px-6 py-2 rounded-lg font-semibold hover:bg-primary-700">
                {skill.isFree ? 'Install' : `Buy for $${skill.price}/mo`}
              </button>
              {skill.documentation && (
                <a
                  href={skill.documentation}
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
              {skill.longDescription}
            </div>
          </div>

          {/* Tools */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-900 mb-4">
              Tools ({skill.tools.length})
            </h2>
            <div className="space-y-4">
              {skill.tools.map((tool) => (
                <div key={tool.name} className="border-l-4 border-primary-500 pl-4">
                  <code className="text-primary-600 font-semibold">{tool.name}</code>
                  <p className="text-gray-600 text-sm mt-1">{tool.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Changelog */}
          {skill.changelog && (
            <div className="bg-white rounded-lg border border-gray-200 p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-4">Changelog</h2>
              <div className="prose prose-sm text-gray-700 whitespace-pre-line font-mono bg-gray-50 p-4 rounded-lg">
                {skill.changelog}
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-6">
          {/* Quick Info */}
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="font-bold text-gray-900 mb-4">Details</h3>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-500">Version</dt>
                <dd className="font-medium">{skill.version}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">License</dt>
                <dd className="font-medium">{skill.license}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-500">Price</dt>
                <dd className="font-medium">
                  {skill.isFree ? (
                    <span className="text-green-600">Free</span>
                  ) : (
                    `$${skill.price}/mo`
                  )}
                </dd>
              </div>
              {skill.repository && (
                <div className="flex justify-between">
                  <dt className="text-gray-500">Repository</dt>
                  <dd>
                    <a
                      href={skill.repository}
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
              {skill.keywords.map((keyword) => (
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
              {skill.capabilities.map((cap) => (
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
              {skill.versions.map((v) => (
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
