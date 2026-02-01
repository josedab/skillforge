import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { SearchQuery } from '../types';

// Create mock functions before vi.mock
const mockSearchFn = vi.fn();
const mockAddDocumentsFn = vi.fn();
const mockDeleteDocumentFn = vi.fn();
const mockUpdateSettingsFn = vi.fn();

// Mock MeiliSearch
vi.mock('meilisearch', () => ({
  MeiliSearch: vi.fn().mockImplementation(() => ({
    createIndex: vi.fn().mockResolvedValue({}),
    index: vi.fn().mockReturnValue({
      search: mockSearchFn,
      addDocuments: mockAddDocumentsFn,
      deleteDocument: mockDeleteDocumentFn,
      updateSettings: mockUpdateSettingsFn,
    }),
  })),
}));

// Mock database
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

// Mock logger
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: vi.fn().mockReturnValue({
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}));

// Mock errors
vi.mock('@skillforge/shared/errors', () => ({
  Errors: {
    internal: vi.fn().mockImplementation((msg: string) => new Error(msg)),
  },
}));

// Import dynamically to avoid hoisting issues
describe('SearchService', () => {
  let SearchService: typeof import('../search-service.js').SearchService;
  let service: InstanceType<typeof SearchService>;

  beforeEach(async () => {
    vi.clearAllMocks();
    // Dynamically import to get fresh instance
    const mod = await import('../search-service.js');
    SearchService = mod.SearchService;
    service = new SearchService();
  });

  describe('search', () => {
    it('should search with default parameters', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [
          {
            id: 'skill_1',
            name: '@test/skill',
            description: 'A test skill',
            version: '1.0.0',
            author: 'Test Author',
            category: 'INTEGRATIONS',
            pricingType: 'FREE',
            downloadCount: 100,
            avgRating: 4.5,
            reviewCount: 10,
            keywords: ['test'],
            publishedAt: Date.now(),
          },
        ],
        estimatedTotalHits: 1,
        processingTimeMs: 5,
        facetDistribution: {
          category: { INTEGRATIONS: 1 },
          pricingType: { FREE: 1 },
        },
      });

      const query: SearchQuery = {
        q: 'test',
      };

      const result = await service.search(query);

      expect(result.query).toBe('test');
      expect(result.results).toHaveLength(1);
      expect(result.results[0].name).toBe('@test/skill');
      expect(result.pagination.total).toBe(1);
      expect(result.processingTimeMs).toBe(5);
    });

    it('should apply category filter', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        category: 'INTEGRATIONS',
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        filter: 'category = "INTEGRATIONS"',
      }));
    });

    it('should apply free price filter', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        priceType: 'free',
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        filter: 'pricingType = "FREE"',
      }));
    });

    it('should apply paid price filter', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        priceType: 'paid',
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        filter: 'pricingType != "FREE"',
      }));
    });

    it('should apply minimum rating filter', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        minRating: 4,
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        filter: 'avgRating >= 4',
      }));
    });

    it('should combine multiple filters', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        category: 'ANALYSIS',
        priceType: 'free',
        minRating: 3.5,
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        filter: 'category = "ANALYSIS" AND pricingType = "FREE" AND avgRating >= 3.5',
      }));
    });

    it('should sort by downloads', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        sort: 'downloads',
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        sort: ['downloadCount:desc'],
      }));
    });

    it('should sort by rating', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        sort: 'rating',
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        sort: ['avgRating:desc'],
      }));
    });

    it('should sort by newest', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 0,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        sort: 'newest',
      };

      await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        sort: ['publishedAt:desc'],
      }));
    });

    it('should handle pagination', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 50,
        processingTimeMs: 2,
        facetDistribution: {},
      });

      const query: SearchQuery = {
        q: 'test',
        page: 3,
        limit: 10,
      };

      const result = await service.search(query);

      expect(mockSearchFn).toHaveBeenCalledWith('test', expect.objectContaining({
        offset: 20, // (page - 1) * limit
        limit: 10,
      }));
      expect(result.pagination.page).toBe(3);
      expect(result.pagination.limit).toBe(10);
      expect(result.pagination.totalPages).toBe(5);
    });

    it('should return facets', async () => {
      mockSearchFn.mockResolvedValue({
        hits: [],
        estimatedTotalHits: 10,
        processingTimeMs: 2,
        facetDistribution: {
          category: { INTEGRATIONS: 5, ANALYSIS: 3, TESTING: 2 },
          pricingType: { FREE: 7, SUBSCRIPTION: 3 },
        },
      });

      const result = await service.search({ q: 'test' });

      expect(result.facets.categories).toEqual([
        { value: 'INTEGRATIONS', count: 5 },
        { value: 'ANALYSIS', count: 3 },
        { value: 'TESTING', count: 2 },
      ]);
      expect(result.facets.priceTypes).toEqual([
        { value: 'FREE', count: 7 },
        { value: 'SUBSCRIPTION', count: 3 },
      ]);
    });

    it('should handle search errors', async () => {
      mockSearchFn.mockRejectedValue(new Error('MeiliSearch error'));

      await expect(service.search({ q: 'test' })).rejects.toThrow();
    });
  });

  describe('removeSkill', () => {
    it('should delete document from index', async () => {
      mockDeleteDocumentFn.mockResolvedValue({});

      await service.removeSkill('skill_123');

      expect(mockDeleteDocumentFn).toHaveBeenCalledWith('skill_123');
    });

    it('should not throw if document does not exist', async () => {
      mockDeleteDocumentFn.mockRejectedValue(new Error('Not found'));

      await expect(service.removeSkill('nonexistent')).resolves.not.toThrow();
    });
  });
});
