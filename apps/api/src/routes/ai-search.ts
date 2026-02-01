import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import crypto from 'crypto';

import { prisma } from '@skillforge/database';

// Schema for semantic search
const semanticSearchSchema = z.object({
  query: z.string().min(1).max(500),
  limit: z.number().int().min(1).max(50).default(20),
  category: z.string().optional(),
  minRating: z.number().min(0).max(5).optional(),
});

// Schema for embedding generation
const embeddingSchema = z.object({
  forceRegenerate: z.boolean().default(false),
});

// Simple in-memory vector store for demo (production would use pgvector or Pinecone)
const embeddingCache = new Map<string, number[]>();

export async function aiSearchRoutes(app: FastifyInstance): Promise<void> {
  // Semantic search endpoint
  app.get('/search/semantic', {
    schema: {
      description: 'AI-powered semantic search for skills',
      tags: ['AI Search'],
      querystring: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          limit: { type: 'number' },
          category: { type: 'string' },
          minRating: { type: 'number' },
        },
        required: ['query'],
      },
    },
  }, async (request) => {
    const params = semanticSearchSchema.parse(request.query);
    const { query, limit, category, minRating } = params;

    // Extract intent from query
    const intent = extractSearchIntent(query);

    // Build database filter
    const where: any = {
      isPrivate: false,
      isDeprecated: false,
    };

    if (category) {
      where.category = category;
    }

    if (minRating) {
      where.avgRating = { gte: minRating };
    }

    // Fetch candidate skills
    const skills = await prisma.skill.findMany({
      where,
      include: {
        author: { select: { displayName: true, username: true } },
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
      take: 100, // Get more candidates for semantic ranking
    });

    // Generate query embedding
    const queryEmbedding = await generateEmbedding(query);

    // Score and rank skills by semantic similarity
    const scoredSkills = await Promise.all(
      skills.map(async (skill) => {
        // Get or generate skill embedding
        const skillText = `${skill.name} ${skill.description || ''} ${(skill.keywords as string[])?.join(' ') || ''}`;
        const skillEmbedding = await getSkillEmbedding(skill.id, skillText);
        
        // Calculate cosine similarity
        const similarity = cosineSimilarity(queryEmbedding, skillEmbedding);
        
        // Boost score based on other factors
        const popularityBoost = Math.log10(skill.downloadCount + 1) * 0.1;
        const ratingBoost = skill.avgRating ? Number(skill.avgRating) * 0.05 : 0;
        const intentBoost = matchesIntent(skill, intent) ? 0.2 : 0;

        const finalScore = similarity + popularityBoost + ratingBoost + intentBoost;

        return {
          skill,
          similarity,
          score: finalScore,
          matchedIntent: matchesIntent(skill, intent) ? intent.type : null,
        };
      })
    );

    // Sort by score and take top results
    scoredSkills.sort((a, b) => b.score - a.score);
    const topResults = scoredSkills.slice(0, limit);

    return {
      query,
      intent,
      results: topResults.map(({ skill, similarity, score, matchedIntent }) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        category: skill.category,
        author: skill.author?.displayName || skill.author?.username,
        downloadCount: skill.downloadCount,
        avgRating: skill.avgRating ? Number(skill.avgRating) : null,
        version: skill.versions[0]?.version,
        relevanceScore: Math.round(score * 100) / 100,
        similarity: Math.round(similarity * 100) / 100,
        matchedIntent,
      })),
      metadata: {
        totalCandidates: skills.length,
        processingNote: 'Using local embedding model (demo mode)',
      },
    };
  });

  // Generate/update embeddings for a skill
  app.post('/skills/:name/embeddings', {
    schema: {
      description: 'Generate or update embeddings for a skill',
      tags: ['AI Search'],
      params: {
        type: 'object',
        properties: { name: { type: 'string' } },
        required: ['name'],
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };
    const { forceRegenerate } = embeddingSchema.parse(request.body || {});

    const skill = await prisma.skill.findUnique({
      where: { name },
    });

    if (!skill) {
      return { error: 'Skill not found' };
    }

    const cacheKey = `skill:${skill.id}`;
    
    if (!forceRegenerate && embeddingCache.has(cacheKey)) {
      return {
        skillId: skill.id,
        name: skill.name,
        status: 'cached',
        dimensions: embeddingCache.get(cacheKey)!.length,
      };
    }

    // Generate new embedding
    const text = `${skill.name} ${skill.description || ''} ${(skill.keywords as string[])?.join(' ') || ''}`;
    const embedding = await generateEmbedding(text);
    
    embeddingCache.set(cacheKey, embedding);

    return {
      skillId: skill.id,
      name: skill.name,
      status: 'generated',
      dimensions: embedding.length,
    };
  });

  // Batch update embeddings (admin)
  app.post('/admin/embeddings/batch', {
    schema: {
      description: 'Batch generate embeddings for all skills (admin)',
      tags: ['AI Search'],
    },
  }, async (_request) => {
    const skills = await prisma.skill.findMany({
      where: { isPrivate: false },
      select: {
        id: true,
        name: true,
        description: true,
        keywords: true,
      },
    });

    let processed = 0;
    let errors = 0;

    for (const skill of skills) {
      try {
        const text = `${skill.name} ${skill.description || ''} ${(skill.keywords as string[])?.join(' ') || ''}`;
        const embedding = await generateEmbedding(text);
        embeddingCache.set(`skill:${skill.id}`, embedding);
        processed++;
      } catch (_err) {
        errors++;
      }
    }

    return {
      total: skills.length,
      processed,
      errors,
      status: 'complete',
    };
  });

  // Search suggestions based on partial query
  app.get('/search/suggestions', {
    schema: {
      description: 'Get search suggestions based on partial query',
      tags: ['AI Search'],
      querystring: {
        type: 'object',
        properties: {
          q: { type: 'string' },
          limit: { type: 'number' },
        },
        required: ['q'],
      },
    },
  }, async (request) => {
    const { q, limit = 5 } = request.query as { q: string; limit?: number };

    if (q.length < 2) {
      return { suggestions: [] };
    }

    // Find matching skill names
    const skills = await prisma.skill.findMany({
      where: {
        isPrivate: false,
        OR: [
          { name: { contains: q, mode: 'insensitive' } },
          { description: { contains: q, mode: 'insensitive' } },
        ],
      },
      select: {
        name: true,
        description: true,
        category: true,
        downloadCount: true,
      },
      orderBy: { downloadCount: 'desc' },
      take: limit,
    });

    // Generate natural language suggestions
    const suggestions: Array<{
      type: string;
      text: string;
      description: string | null;
      category: string | null;
    }> = [
      ...skills.map(s => ({
        type: 'skill' as const,
        text: s.name,
        description: s.description?.substring(0, 60) || null,
        category: s.category,
      })),
    ];

    // Add query refinements
    const refinements = generateQueryRefinements(q);
    refinements.slice(0, 3).forEach(r => {
      suggestions.push({
        type: 'refinement',
        text: r,
        description: null,
        category: null,
      });
    });

    return { suggestions: suggestions.slice(0, limit) };
  });
}

// Generate embedding using simple TF-IDF-like approach (demo)
// In production, this would call OpenAI's embedding API or a local model
async function generateEmbedding(text: string): Promise<number[]> {
  // Normalize and tokenize
  const tokens = text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(t => t.length > 2);

  // Create a deterministic 128-dimension embedding based on token hashes
  const dimensions = 128;
  const embedding = new Array(dimensions).fill(0);

  tokens.forEach((token, idx) => {
    const hash = crypto.createHash('md5').update(token).digest();
    for (let i = 0; i < dimensions; i++) {
      // Use hash bytes to influence embedding dimensions
      const influence = (hash[i % hash.length] / 255 - 0.5) * 2;
      const weight = 1 / (1 + idx * 0.1); // Earlier tokens have more weight
      embedding[i] += influence * weight;
    }
  });

  // Normalize to unit vector
  const magnitude = Math.sqrt(embedding.reduce((sum, v) => sum + v * v, 0));
  if (magnitude > 0) {
    for (let i = 0; i < dimensions; i++) {
      embedding[i] /= magnitude;
    }
  }

  return embedding;
}

// Get cached embedding or generate new one
async function getSkillEmbedding(skillId: string, text: string): Promise<number[]> {
  const cacheKey = `skill:${skillId}`;
  
  if (embeddingCache.has(cacheKey)) {
    return embeddingCache.get(cacheKey)!;
  }

  const embedding = await generateEmbedding(text);
  embeddingCache.set(cacheKey, embedding);
  return embedding;
}

// Cosine similarity between two vectors
function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;
  
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  const denominator = Math.sqrt(normA) * Math.sqrt(normB);
  return denominator === 0 ? 0 : dotProduct / denominator;
}

// Extract search intent from natural language query
interface SearchIntent {
  type: 'feature' | 'category' | 'action' | 'comparison' | 'general';
  keywords: string[];
  category?: string;
  action?: string;
}

function extractSearchIntent(query: string): SearchIntent {
  const lowerQuery = query.toLowerCase();
  
  // Category detection
  const categories = ['devops', 'security', 'testing', 'documentation', 'productivity', 'ai', 'data'];
  for (const cat of categories) {
    if (lowerQuery.includes(cat)) {
      return {
        type: 'category',
        keywords: [cat],
        category: cat,
      };
    }
  }

  // Action detection
  const actions: Record<string, string> = {
    'test': 'testing',
    'debug': 'debugging',
    'deploy': 'deployment',
    'build': 'building',
    'format': 'formatting',
    'lint': 'linting',
    'document': 'documentation',
    'analyze': 'analysis',
  };

  for (const [keyword, action] of Object.entries(actions)) {
    if (lowerQuery.includes(keyword)) {
      return {
        type: 'action',
        keywords: [keyword],
        action,
      };
    }
  }

  // Comparison queries
  if (lowerQuery.includes('like') || lowerQuery.includes('similar') || lowerQuery.includes('alternative')) {
    return {
      type: 'comparison',
      keywords: query.split(/\s+/).filter(w => w.length > 3),
    };
  }

  // Feature request
  if (lowerQuery.includes('that can') || lowerQuery.includes('which can') || lowerQuery.includes('for')) {
    return {
      type: 'feature',
      keywords: query.split(/\s+/).filter(w => w.length > 3),
    };
  }

  return {
    type: 'general',
    keywords: query.split(/\s+/).filter(w => w.length > 2),
  };
}

// Check if skill matches detected intent
function matchesIntent(skill: any, intent: SearchIntent): boolean {
  const skillText = `${skill.name} ${skill.description || ''} ${skill.category || ''}`.toLowerCase();
  
  if (intent.category && skillText.includes(intent.category)) {
    return true;
  }

  if (intent.action && skillText.includes(intent.action)) {
    return true;
  }

  // Check keyword overlap
  const matchedKeywords = intent.keywords.filter(kw => skillText.includes(kw.toLowerCase()));
  return matchedKeywords.length >= Math.ceil(intent.keywords.length / 2);
}

// Generate query refinement suggestions
function generateQueryRefinements(query: string): string[] {
  const refinements: string[] = [];
  const lowerQuery = query.toLowerCase();

  // Add category refinements
  if (!lowerQuery.includes('for')) {
    refinements.push(`${query} for testing`);
    refinements.push(`${query} for devops`);
  }

  // Add specificity
  if (query.split(' ').length < 3) {
    refinements.push(`best ${query} skills`);
    refinements.push(`${query} automation`);
  }

  return refinements;
}
