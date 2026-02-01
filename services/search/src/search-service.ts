import { MeiliSearch, Index } from 'meilisearch';

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { getSearchConfig } from '@skillforge/shared/config';

import type { SearchQuery, SearchResponse, SearchResult, SkillDocument } from './types';

const logger = createChildLogger('search-service');

const SKILLS_INDEX = 'skills';

export class SearchService {
  private client: MeiliSearch;
  private skillsIndex: Index<SkillDocument>;

  constructor() {
    const config = getSearchConfig();

    this.client = new MeiliSearch({ 
      host: config.MEILISEARCH_URL, 
      apiKey: config.MEILISEARCH_API_KEY,
    });
    this.skillsIndex = this.client.index(SKILLS_INDEX);
  }

  async initialize(): Promise<void> {
    try {
      // Create index if it doesn't exist
      await this.client.createIndex(SKILLS_INDEX, { primaryKey: 'id' });
      
      // Configure index settings
      await this.skillsIndex.updateSettings({
        searchableAttributes: [
          'name',
          'description',
          'longDescription',
          'keywords',
          'capabilities',
          'tools',
          'author',
          'organization',
        ],
        filterableAttributes: [
          'category',
          'pricingType',
          'avgRating',
          'namespace',
          'authorUsername',
        ],
        sortableAttributes: [
          'downloadCount',
          'avgRating',
          'publishedAt',
          'name',
        ],
        rankingRules: [
          'words',
          'typo',
          'proximity',
          'attribute',
          'sort',
          'exactness',
          'downloadCount:desc',
        ],
      });

      logger.info('Search index initialized');
    } catch (error) {
      logger.error({ error }, 'Failed to initialize search index');
      throw error;
    }
  }

  async search(query: SearchQuery): Promise<SearchResponse> {
    const {
      q,
      category,
      priceType = 'all',
      minRating,
      sort = 'relevance',
      page = 1,
      limit = 20,
    } = query;

    // Build filters
    const filters: string[] = [];
    
    if (category) {
      filters.push(`category = "${category}"`);
    }
    
    if (priceType === 'free') {
      filters.push('pricingType = "FREE"');
    } else if (priceType === 'paid') {
      filters.push('pricingType != "FREE"');
    }
    
    if (minRating !== undefined) {
      filters.push(`avgRating >= ${minRating}`);
    }

    // Build sort
    const sortOptions = (() => {
      switch (sort) {
        case 'downloads':
          return ['downloadCount:desc'];
        case 'rating':
          return ['avgRating:desc'];
        case 'newest':
          return ['publishedAt:desc'];
        default:
          return undefined; // Use relevance
      }
    })();

    try {
      const result = await this.skillsIndex.search(q, {
        filter: filters.length > 0 ? filters.join(' AND ') : undefined,
        sort: sortOptions,
        offset: (page - 1) * limit,
        limit,
        facets: ['category', 'pricingType'],
      });

      const results: SearchResult[] = result.hits.map(hit => ({
        id: hit.id,
        name: hit.name,
        description: hit.description,
        version: hit.version,
        author: hit.author,
        category: hit.category,
        pricingType: hit.pricingType,
        price: hit.price,
        downloadCount: hit.downloadCount,
        avgRating: hit.avgRating,
        reviewCount: hit.reviewCount,
        keywords: hit.keywords,
        publishedAt: new Date(hit.publishedAt).toISOString(),
      }));

      const facetDistribution = result.facetDistribution || {};
      
      return {
        query: q,
        results,
        pagination: {
          page,
          limit,
          total: result.estimatedTotalHits || 0,
          totalPages: Math.ceil((result.estimatedTotalHits || 0) / limit),
        },
        facets: {
          categories: Object.entries(facetDistribution.category || {}).map(([value, count]) => ({
            value,
            count: count as number,
          })),
          priceTypes: Object.entries(facetDistribution.pricingType || {}).map(([value, count]) => ({
            value,
            count: count as number,
          })),
        },
        processingTimeMs: result.processingTimeMs,
      };
    } catch (error) {
      logger.error({ error, query }, 'Search failed');
      throw Errors.internal('Search service unavailable');
    }
  }

  async indexSkill(skillId: string): Promise<void> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        author: {
          select: { displayName: true, username: true },
        },
        organization: {
          select: { displayName: true },
        },
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!skill || !skill.publishedAt || skill.isPrivate) {
      // Remove from index if not publishable
      await this.removeSkill(skillId);
      return;
    }

    const latestVersion = skill.versions[0];
    const manifest = latestVersion?.manifest as Record<string, unknown> | undefined;
    const tools = (manifest?.tools as Array<{ name: string }>) || [];

    const document: SkillDocument = {
      id: skill.id,
      name: skill.name,
      namespace: skill.namespace,
      packageName: skill.packageName,
      description: skill.description,
      longDescription: skill.longDescription || undefined,
      version: latestVersion?.version || '0.0.0',
      author: skill.author.displayName,
      authorUsername: skill.author.username,
      organization: skill.organization?.displayName,
      category: skill.category,
      pricingType: skill.pricingType,
      price: skill.price ? Number(skill.price) : undefined,
      downloadCount: skill.downloadCount,
      avgRating: skill.avgRating ? Number(skill.avgRating) : undefined,
      reviewCount: skill.reviewCount,
      keywords: skill.keywords,
      capabilities: skill.capabilities,
      tools: tools.map(t => t.name),
      publishedAt: skill.publishedAt.getTime(),
      updatedAt: skill.updatedAt.getTime(),
    };

    await this.skillsIndex.addDocuments([document]);
    logger.debug({ skillId, name: skill.name }, 'Skill indexed');
  }

  async removeSkill(skillId: string): Promise<void> {
    try {
      await this.skillsIndex.deleteDocument(skillId);
      logger.debug({ skillId }, 'Skill removed from index');
    } catch {
      // Ignore if document doesn't exist
    }
  }

  async reindexAll(): Promise<void> {
    logger.info('Starting full reindex');

    // Get all published, public skills
    const skills = await prisma.skill.findMany({
      where: {
        publishedAt: { not: null },
        isPrivate: false,
        isDeprecated: false,
      },
      select: { id: true },
    });

    // Index in batches
    const batchSize = 100;
    for (let i = 0; i < skills.length; i += batchSize) {
      const batch = skills.slice(i, i + batchSize);
      await Promise.all(batch.map(s => this.indexSkill(s.id)));
      logger.info({ indexed: Math.min(i + batchSize, skills.length), total: skills.length }, 'Indexing progress');
    }

    logger.info({ total: skills.length }, 'Full reindex completed');
  }

  async getRecommendations(skillIds: string[], limit = 10): Promise<SearchResult[]> {
    if (skillIds.length === 0) {
      // Return popular skills
      const result = await this.skillsIndex.search('', {
        sort: ['downloadCount:desc'],
        limit,
      });

      return result.hits.map(hit => ({
        id: hit.id,
        name: hit.name,
        description: hit.description,
        version: hit.version,
        author: hit.author,
        category: hit.category,
        pricingType: hit.pricingType,
        price: hit.price,
        downloadCount: hit.downloadCount,
        avgRating: hit.avgRating,
        reviewCount: hit.reviewCount,
        keywords: hit.keywords,
        publishedAt: new Date(hit.publishedAt).toISOString(),
      }));
    }

    // Get keywords from installed skills for recommendations
    const skills = await prisma.skill.findMany({
      where: { id: { in: skillIds } },
      select: { keywords: true, category: true },
    });

    const keywords = [...new Set(skills.flatMap(s => s.keywords))];

    // Search for similar skills
    const result = await this.skillsIndex.search(keywords.slice(0, 5).join(' '), {
      filter: `id NOT IN [${skillIds.map(id => `"${id}"`).join(', ')}]`,
      limit,
    });

    return result.hits.map(hit => ({
      id: hit.id,
      name: hit.name,
      description: hit.description,
      version: hit.version,
      author: hit.author,
      category: hit.category,
      pricingType: hit.pricingType,
      price: hit.price,
      downloadCount: hit.downloadCount,
      avgRating: hit.avgRating,
      reviewCount: hit.reviewCount,
      keywords: hit.keywords,
      publishedAt: new Date(hit.publishedAt).toISOString(),
    }));
  }
}

export const searchService = new SearchService();
