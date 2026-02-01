// API Response Types for SkillForge Web Frontend

export interface Skill {
  id: string;
  name: string;
  description: string;
  longDescription?: string;
  version: string;
  author: {
    username: string;
    displayName: string;
  };
  category: SkillCategory;
  keywords: string[];
  capabilities: string[];
  downloads: number;
  rating: number | null;
  reviewCount: number;
  license: string;
  isFree: boolean;
  isVerified: boolean;
  price?: number;
  repository?: string;
  documentation?: string;
  tools: ToolDefinition[];
  versions: VersionInfo[];
  changelog?: string;
  publishedAt?: string;
}

export interface SkillSummary {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  authorUsername: string;
  category: string;
  downloads: number;
  rating: number | null;
  isFree: boolean;
  isVerified: boolean;
  price?: number;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
}

export interface VersionInfo {
  version: string;
  publishedAt: string;
}

export type SkillCategory =
  | 'INTEGRATIONS'
  | 'ANALYSIS'
  | 'CODE_GENERATION'
  | 'DOCUMENTATION'
  | 'TESTING'
  | 'DEVOPS'
  | 'DATA'
  | 'SECURITY'
  | 'OTHER';

export interface CategoryInfo {
  id: SkillCategory;
  name: string;
  description: string;
  count: number;
  icon?: string;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

// API Responses
export interface SkillsListResponse {
  skills: SkillSummary[];
  pagination: Pagination;
}

export interface SearchResponse {
  query: string;
  results: SkillSummary[];
  pagination: Pagination;
  facets?: {
    categories: Array<{ value: string; count: number }>;
    priceTypes: Array<{ value: string; count: number }>;
  };
}

export interface CategoriesResponse {
  categories: CategoryInfo[];
}

export interface TrendingResponse {
  period: string;
  skills: SkillSummary[];
}

export interface RecommendationsResponse {
  recommendations: SkillSummary[];
}

// User Types
export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  bio?: string;
  website?: string;
}

export interface DashboardStats {
  totalSkills: number;
  totalDownloads: number;
  totalEarnings: number;
  avgRating: number;
}

export interface UserSkill {
  id: string;
  name: string;
  version: string;
  downloads: number;
  rating: number | null;
  status: 'published' | 'draft' | 'deprecated';
  publishedAt?: string;
}

// Auth Types
export interface LoginResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface RegisterResponse {
  user: User;
  accessToken: string;
  refreshToken: string;
}

// Review Types
export interface Review {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  rating: number;
  title?: string;
  content: string;
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  creatorResponse?: string;
  createdAt: string;
}

export interface ReviewsResponse {
  reviews: Review[];
  pagination: Pagination;
  summary: {
    avgRating: number;
    totalReviews: number;
    distribution: Record<number, number>;
  };
}

// API Key Types
export interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string;
  expiresAt?: string;
}

export interface CreateApiKeyResponse {
  apiKey: ApiKey;
  secretKey: string; // Only returned once at creation
}

// Helper to map API category to display name
export const categoryDisplayNames: Record<SkillCategory, string> = {
  INTEGRATIONS: 'Integrations',
  ANALYSIS: 'Analysis',
  CODE_GENERATION: 'Code Generation',
  DOCUMENTATION: 'Documentation',
  TESTING: 'Testing',
  DEVOPS: 'DevOps',
  DATA: 'Data',
  SECURITY: 'Security',
  OTHER: 'Other',
};

// Helper to map category to icon
export const categoryIcons: Record<SkillCategory, string> = {
  INTEGRATIONS: '🔌',
  ANALYSIS: '🔍',
  CODE_GENERATION: '⚡',
  DOCUMENTATION: '📝',
  TESTING: '🧪',
  DEVOPS: '🚀',
  DATA: '📊',
  SECURITY: '🔒',
  OTHER: '📦',
};
