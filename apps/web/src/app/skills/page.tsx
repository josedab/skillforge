'use client';

import { useState, useEffect, useMemo } from 'react';
import { SkillCard } from '@/components/skill-card';
import { useSkills, useSearchSkills } from '@/lib/hooks';
import { categoryDisplayNames } from '@/lib/types';
import type { SkillSummary, SkillCategory } from '@/lib/types';

// Fallback data when API is unavailable
const FALLBACK_SKILLS: SkillSummary[] = [
  {
    id: '1',
    name: '@skillforge/github',
    description: 'GitHub integration for Copilot agents - access repositories, issues, PRs, and more',
    version: '1.0.0',
    author: 'SkillForge',
    authorUsername: 'skillforge',
    category: 'INTEGRATIONS',
    downloads: 12453,
    rating: 4.9,
    isFree: true,
    isVerified: true,
  },
  {
    id: '2',
    name: '@skillforge/slack',
    description: 'Slack integration for sending messages, reading channels, and managing workflows',
    version: '1.0.0',
    author: 'SkillForge',
    authorUsername: 'skillforge',
    category: 'INTEGRATIONS',
    downloads: 8921,
    rating: 4.8,
    isFree: true,
    isVerified: true,
  },
  {
    id: '3',
    name: '@acme/jira-integration',
    description: 'Complete Jira integration with JQL search, issue management, and sprint tracking',
    version: '2.3.1',
    author: 'Acme Corp',
    authorUsername: 'acme',
    category: 'INTEGRATIONS',
    downloads: 5234,
    rating: 4.7,
    price: 29.99,
    isFree: false,
    isVerified: true,
  },
  {
    id: '4',
    name: '@skillforge/code-review',
    description: 'AI-powered code review assistant - analyze PRs, suggest improvements',
    version: '1.2.0',
    author: 'SkillForge',
    authorUsername: 'skillforge',
    category: 'ANALYSIS',
    downloads: 7832,
    rating: 4.6,
    isFree: true,
    isVerified: true,
  },
  {
    id: '5',
    name: '@skillforge/test-generator',
    description: 'Generate unit tests automatically for your codebase with support for Jest, Vitest, and pytest',
    version: '1.0.0',
    author: 'SkillForge',
    authorUsername: 'skillforge',
    category: 'TESTING',
    downloads: 4521,
    rating: 4.5,
    isFree: true,
    isVerified: true,
  },
  {
    id: '6',
    name: '@devtools/postgres-assistant',
    description: 'Query and manage PostgreSQL databases with natural language commands',
    version: '1.1.2',
    author: 'DevTools Inc',
    authorUsername: 'devtools',
    category: 'DATA',
    downloads: 3892,
    rating: 4.4,
    price: 19.99,
    isFree: false,
    isVerified: true,
  },
  {
    id: '7',
    name: '@skillforge/docker-helper',
    description: 'Docker container management - build, run, and debug containers',
    version: '2.0.0',
    author: 'SkillForge',
    authorUsername: 'skillforge',
    category: 'DEVOPS',
    downloads: 6234,
    rating: 4.8,
    isFree: true,
    isVerified: true,
  },
  {
    id: '8',
    name: '@securityfirst/vuln-scanner',
    description: 'Security vulnerability scanner for detecting OWASP Top 10 issues',
    version: '1.0.3',
    author: 'Security First',
    authorUsername: 'securityfirst',
    category: 'SECURITY',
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
  const [debouncedQuery, setDebouncedQuery] = useState('');

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Use search API when there's a query, otherwise use list API
  const shouldSearch = debouncedQuery.length > 0;
  
  const skillsResult = useSkills({
    category: selectedCategory,
    sort: sortBy,
    limit: 50,
  });
  
  const searchResult = useSearchSkills({
    q: debouncedQuery || '*',
    category: selectedCategory,
    priceType: priceFilter,
    sort: sortBy === 'downloads' ? 'downloads' : sortBy === 'rating' ? 'rating' : 'relevance',
  });

  // Determine which data to show
  const isLoading = shouldSearch ? searchResult.loading : skillsResult.loading;
  const apiError = shouldSearch ? searchResult.error : skillsResult.error;
  
  // Get skills from API or fallback
  const apiSkills = useMemo(() => {
    if (shouldSearch && searchResult.data) {
      return searchResult.data.results;
    }
    if (!shouldSearch && skillsResult.data) {
      return skillsResult.data.skills;
    }
    return null;
  }, [shouldSearch, searchResult.data, skillsResult.data]);

  // Apply local filtering when using fallback data
  const displaySkills = useMemo(() => {
    const skills = apiSkills || FALLBACK_SKILLS;
    
    // If using API data with search, filtering is done server-side
    if (apiSkills && shouldSearch) {
      return skills;
    }
    
    // Local filtering for fallback data or list endpoint
    return skills.filter((skill) => {
      const matchesSearch = !searchQuery || 
        skill.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        skill.description.toLowerCase().includes(searchQuery.toLowerCase());
      
      const categoryKey = selectedCategory.toUpperCase().replace(' ', '_') as SkillCategory;
      const matchesCategory = selectedCategory === 'All' || skill.category === categoryKey;
      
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
          return (b.rating || 0) - (a.rating || 0);
        case 'name':
          return a.name.localeCompare(b.name);
        case 'newest':
        default:
          return 0;
      }
    });
  }, [apiSkills, searchQuery, selectedCategory, priceFilter, sortBy, shouldSearch]);

  // Convert category for display
  const formatCategory = (cat: string) => {
    return categoryDisplayNames[cat as SkillCategory] || cat;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      {/* Page Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Browse Skills</h1>
        <p className="text-gray-600">
          Discover {displaySkills.length}+ skills to extend your Copilot agents
          {apiError && <span className="text-amber-600 ml-2">(showing cached data)</span>}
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
        {isLoading ? (
          <span className="animate-pulse">Loading...</span>
        ) : (
          <>
            Showing {displaySkills.length} skill{displaySkills.length !== 1 ? 's' : ''}
            {selectedCategory !== 'All' && ` in ${selectedCategory}`}
            {priceFilter !== 'all' && ` (${priceFilter})`}
          </>
        )}
      </div>

      {/* Skills Grid */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {[...Array(8)].map((_, i) => (
            <div key={i} className="bg-white rounded-lg border border-gray-200 p-6 animate-pulse">
              <div className="h-6 bg-gray-200 rounded mb-2"></div>
              <div className="h-4 bg-gray-200 rounded w-2/3 mb-4"></div>
              <div className="h-16 bg-gray-200 rounded mb-4"></div>
              <div className="h-4 bg-gray-200 rounded w-1/2"></div>
            </div>
          ))}
        </div>
      ) : displaySkills.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {displaySkills.map((skill) => (
            <SkillCard 
              key={skill.id || skill.name} 
              skill={{
                name: skill.name,
                description: skill.description,
                version: skill.version,
                author: skill.author,
                category: formatCategory(skill.category),
                downloads: skill.downloads,
                rating: skill.rating || 0,
                isFree: skill.isFree,
                isVerified: skill.isVerified,
                price: skill.price,
              }} 
            />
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
