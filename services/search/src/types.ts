export interface SearchQuery {
  q: string;
  category?: string;
  priceType?: 'free' | 'paid' | 'all';
  minRating?: number;
  sort?: 'relevance' | 'downloads' | 'rating' | 'newest';
  page?: number;
  limit?: number;
}

export interface SearchResult {
  id: string;
  name: string;
  description: string;
  version: string;
  author: string;
  category: string;
  pricingType: string;
  price?: number;
  downloadCount: number;
  avgRating?: number;
  reviewCount: number;
  keywords: string[];
  publishedAt: string;
}

export interface SearchResponse {
  query: string;
  results: SearchResult[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  facets: {
    categories: Array<{ value: string; count: number }>;
    priceTypes: Array<{ value: string; count: number }>;
  };
  processingTimeMs: number;
}

export interface SkillDocument {
  id: string;
  name: string;
  namespace: string;
  packageName: string;
  description: string;
  longDescription?: string;
  version: string;
  author: string;
  authorUsername: string;
  organization?: string;
  category: string;
  pricingType: string;
  price?: number;
  downloadCount: number;
  avgRating?: number;
  reviewCount: number;
  keywords: string[];
  capabilities: string[];
  tools: string[];
  publishedAt: number;
  updatedAt: number;
}
