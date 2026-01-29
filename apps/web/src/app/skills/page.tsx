'use client';

import { useState } from 'react';
import { SkillCard } from '@/components/skill-card';

// Mock data - in production this would come from API
const ALL_SKILLS = [
  {
    name: '@skillforge/github',
    description: 'GitHub integration for Copilot agents - access repositories, issues, PRs, and more',
    version: '1.0.0',
    author: 'SkillForge',
    category: 'Integrations',
    downloads: 12453,
    rating: 4.9,
    isFree: true,
    isVerified: true,
  },
  {
    name: '@skillforge/slack',
    description: 'Slack integration for sending messages, reading channels, and managing workflows',
    version: '1.0.0',
    author: 'SkillForge',
    category: 'Integrations',
    downloads: 8921,
    rating: 4.8,
    isFree: true,
    isVerified: true,
  },
  {
    name: '@acme/jira-integration',
    description: 'Complete Jira integration with JQL search, issue management, and sprint tracking',
    version: '2.3.1',
    author: 'Acme Corp',
    category: 'Integrations',
    downloads: 5234,
    rating: 4.7,
    price: 29.99,
    isFree: false,
    isVerified: true,
  },
  {
    name: '@skillforge/code-review',
    description: 'AI-powered code review assistant - analyze PRs, suggest improvements',
    version: '1.2.0',
    author: 'SkillForge',
    category: 'Analysis',
    downloads: 7832,
    rating: 4.6,
    isFree: true,
    isVerified: true,
  },
  {
    name: '@skillforge/test-generator',
    description: 'Generate unit tests automatically for your codebase with support for Jest, Vitest, and pytest',
    version: '1.0.0',
    author: 'SkillForge',
    category: 'Testing',
    downloads: 4521,
    rating: 4.5,
    isFree: true,
    isVerified: true,
  },
  {
    name: '@devtools/postgres-assistant',
    description: 'Query and manage PostgreSQL databases with natural language commands',
    version: '1.1.2',
    author: 'DevTools Inc',
    category: 'Data',
    downloads: 3892,
    rating: 4.4,
    price: 19.99,
    isFree: false,
    isVerified: true,
  },
  {
    name: '@skillforge/docker-helper',
    description: 'Docker container management - build, run, and debug containers',
    version: '2.0.0',
    author: 'SkillForge',
    category: 'DevOps',
    downloads: 6234,
    rating: 4.8,
    isFree: true,
    isVerified: true,
  },
  {
    name: '@securityfirst/vuln-scanner',
    description: 'Security vulnerability scanner for detecting OWASP Top 10 issues',
    version: '1.0.3',
    author: 'Security First',
    category: 'Security',
    downloads: 2891,
    rating: 4.7,
    price: 49.99,
    isFree: false,
    isVerified: true,
  },
];

const CATEGORIES = [
  'All',
  'Integrations',
  'Analysis',
  'Code Generation',
  'Documentation',
  'Testing',
  'DevOps',
  'Data',
  'Security',
];

type SortOption = 'downloads' | 'rating' | 'newest' | 'name';

export default function SkillsPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [sortBy, setSortBy] = useState<SortOption>('downloads');
  const [priceFilter, setPriceFilter] = useState<'all' | 'free' | 'paid'>('all');

  // Filter and sort skills
  const filteredSkills = ALL_SKILLS.filter((skill) => {
    const matchesSearch =
      skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      skill.description.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory =
      selectedCategory === 'All' || skill.category === selectedCategory;
    const matchesPrice =
      priceFilter === 'all' ||
      (priceFilter === 'free' && skill.isFree) ||
      (priceFilter === 'paid' && !skill.isFree);

    return matchesSearch && matchesCategory && matchesPrice;
  }).sort((a, b) => {
    switch (sortBy) {
      case 'downloads':
        return b.downloads - a.downloads;
      case 'rating':
        return b.rating - a.rating;
      case 'name':
        return a.name.localeCompare(b.name);
      case 'newest':
      default:
        return 0;
    }
  });

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Page Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Browse Skills</h1>
        <p className="text-gray-600">
          Discover {ALL_SKILLS.length}+ skills to extend your Copilot agents
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row gap-4 mb-8">
        {/* Search */}
        <div className="flex-1">
          <input
            type="search"
            placeholder="Search skills..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
          />
        </div>

        {/* Category */}
        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
        >
          {CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        {/* Price Filter */}
        <select
          value={priceFilter}
          onChange={(e) => setPriceFilter(e.target.value as typeof priceFilter)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
        >
          <option value="all">All Prices</option>
          <option value="free">Free Only</option>
          <option value="paid">Paid Only</option>
        </select>

        {/* Sort */}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500"
        >
          <option value="downloads">Most Downloads</option>
          <option value="rating">Highest Rated</option>
          <option value="newest">Newest</option>
          <option value="name">Name (A-Z)</option>
        </select>
      </div>

      {/* Results Count */}
      <div className="mb-6 text-sm text-gray-600">
        Showing {filteredSkills.length} skill{filteredSkills.length !== 1 ? 's' : ''}
        {selectedCategory !== 'All' && ` in ${selectedCategory}`}
        {priceFilter !== 'all' && ` (${priceFilter})`}
      </div>

      {/* Skills Grid */}
      {filteredSkills.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredSkills.map((skill) => (
            <SkillCard key={skill.name} skill={skill} />
          ))}
        </div>
      ) : (
        <div className="text-center py-16">
          <p className="text-gray-500 text-lg">No skills found matching your criteria</p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedCategory('All');
              setPriceFilter('all');
            }}
            className="mt-4 text-primary-600 hover:text-primary-700"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
