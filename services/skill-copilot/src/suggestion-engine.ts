import {
  Suggestion,
  SuggestionCategory,
  ToolSuggestion,
  Conversation,
  ConversationState,
} from './types';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('suggestion-engine');

export interface SuggestionContext {
  conversation: Conversation;
  recentUserMessage: string;
  currentCode?: string;
  currentManifest?: Record<string, unknown>;
}

export class SuggestionEngine {
  private toolSuggestionTemplates: ToolSuggestion[] = [
    {
      name: 'list_items',
      description: 'Retrieves a list of items from an API',
      parameters: [
        { name: 'limit', type: 'number', description: 'Maximum items to return', required: false, defaultValue: 20 },
        { name: 'offset', type: 'number', description: 'Number of items to skip', required: false, defaultValue: 0 },
        { name: 'filter', type: 'string', description: 'Filter query', required: false },
      ],
      codeTemplate: `
defineTool({
  name: 'list_items',
  description: 'Retrieves a list of items from the API',
  parameters: {
    type: 'object',
    properties: {
      limit: { type: 'number', description: 'Maximum items to return', default: 20 },
      offset: { type: 'number', description: 'Number of items to skip', default: 0 },
      filter: { type: 'string', description: 'Filter query' },
    },
  },
  execute: async (params, context) => {
    const { limit = 20, offset = 0, filter } = params;
    // Implementation here
    return { items: [], total: 0 };
  },
})`,
      useCases: ['Listing resources', 'Pagination', 'Search results'],
    },
    {
      name: 'get_item',
      description: 'Retrieves a single item by ID',
      parameters: [
        { name: 'id', type: 'string', description: 'Item identifier', required: true },
      ],
      codeTemplate: `
defineTool({
  name: 'get_item',
  description: 'Retrieves a single item by its ID',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Item identifier' },
    },
    required: ['id'],
  },
  execute: async (params, context) => {
    const { id } = params;
    // Implementation here
    return { item: null };
  },
})`,
      useCases: ['Fetching single resource', 'Detail view', 'Resource lookup'],
    },
    {
      name: 'create_item',
      description: 'Creates a new item',
      parameters: [
        { name: 'data', type: 'object', description: 'Item data to create', required: true },
      ],
      codeTemplate: `
defineTool({
  name: 'create_item',
  description: 'Creates a new item',
  parameters: {
    type: 'object',
    properties: {
      data: { type: 'object', description: 'Item data to create' },
    },
    required: ['data'],
  },
  execute: async (params, context) => {
    const { data } = params;
    // Implementation here
    return { created: null, success: true };
  },
})`,
      useCases: ['Creating resources', 'Form submissions', 'Data entry'],
    },
    {
      name: 'update_item',
      description: 'Updates an existing item',
      parameters: [
        { name: 'id', type: 'string', description: 'Item identifier', required: true },
        { name: 'data', type: 'object', description: 'Updated item data', required: true },
      ],
      codeTemplate: `
defineTool({
  name: 'update_item',
  description: 'Updates an existing item',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Item identifier' },
      data: { type: 'object', description: 'Updated item data' },
    },
    required: ['id', 'data'],
  },
  execute: async (params, context) => {
    const { id, data } = params;
    // Implementation here
    return { updated: null, success: true };
  },
})`,
      useCases: ['Updating resources', 'Edit operations', 'Patch data'],
    },
    {
      name: 'delete_item',
      description: 'Deletes an item by ID',
      parameters: [
        { name: 'id', type: 'string', description: 'Item identifier', required: true },
      ],
      codeTemplate: `
defineTool({
  name: 'delete_item',
  description: 'Deletes an item by its ID',
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'Item identifier' },
    },
    required: ['id'],
  },
  execute: async (params, context) => {
    const { id } = params;
    // Implementation here
    return { deleted: true };
  },
})`,
      useCases: ['Deleting resources', 'Cleanup operations', 'Remove data'],
    },
    {
      name: 'search',
      description: 'Searches for items matching criteria',
      parameters: [
        { name: 'query', type: 'string', description: 'Search query', required: true },
        { name: 'filters', type: 'object', description: 'Additional filters', required: false },
      ],
      codeTemplate: `
defineTool({
  name: 'search',
  description: 'Searches for items matching the query',
  parameters: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'Search query' },
      filters: { type: 'object', description: 'Additional filters' },
    },
    required: ['query'],
  },
  execute: async (params, context) => {
    const { query, filters } = params;
    // Implementation here
    return { results: [], total: 0 };
  },
})`,
      useCases: ['Full-text search', 'Finding resources', 'Query operations'],
    },
  ];

  private bestPractices: Array<{ category: SuggestionCategory; title: string; description: string; codeExample?: string }> = [
    {
      category: 'ERROR_HANDLING',
      title: 'Use try-catch with specific error types',
      description: 'Wrap API calls in try-catch blocks and handle specific error types differently for better error messages.',
      codeExample: `
try {
  const response = await fetch(url);
  if (!response.ok) {
    throw new HttpError(response.status, \`Request failed: \${response.statusText}\`);
  }
  return await response.json();
} catch (error) {
  if (error instanceof HttpError) {
    if (error.status === 404) {
      return { error: 'Resource not found' };
    }
    throw error;
  }
  throw new Error(\`Network error: \${error.message}\`);
}`,
    },
    {
      category: 'BEST_PRACTICE',
      title: 'Validate input parameters with Zod',
      description: 'Use Zod schemas to validate and parse input parameters before processing them.',
      codeExample: `
const ParamsSchema = z.object({
  id: z.string().min(1, 'ID is required'),
  limit: z.number().min(1).max(100).default(20),
});

const validated = ParamsSchema.parse(params);`,
    },
    {
      category: 'SECURITY_TIP',
      title: 'Never log sensitive data',
      description: 'Avoid logging API keys, tokens, passwords, or other sensitive information. Sanitize log output.',
      codeExample: `
// Bad
logger.info({ apiKey, userToken }, 'Making request');

// Good
logger.info({ userId, operation: 'fetch' }, 'Making request');`,
    },
    {
      category: 'PERFORMANCE_TIP',
      title: 'Implement caching for frequent requests',
      description: 'Cache responses for frequently accessed, slowly-changing data to reduce API calls.',
      codeExample: `
const cache = new Map<string, { data: unknown; expiresAt: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

async function getCached<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as T;
  }
  const data = await fetcher();
  cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL });
  return data;
}`,
    },
    {
      category: 'DOCUMENTATION_TIP',
      title: 'Add JSDoc comments to tools',
      description: 'Document your tools with JSDoc comments explaining parameters, return values, and usage.',
      codeExample: `
/**
 * Fetches user information by ID
 * @param userId - The unique identifier of the user
 * @returns User object or null if not found
 * @throws {HttpError} When the API request fails
 * @example
 * const user = await getUser('user-123');
 */`,
    },
    {
      category: 'INTEGRATION_TIP',
      title: 'Use environment variables for configuration',
      description: 'Store API endpoints, keys, and other configuration in environment variables.',
      codeExample: `
interface SkillConfig {
  apiUrl: string;
  apiKey: string;
  timeout?: number;
}

export const mySkill = defineSkill<SkillConfig>({
  name: '@myorg/my-skill',
  // Config is provided at runtime
});`,
    },
  ];

  async generateSuggestions(context: SuggestionContext): Promise<Suggestion[]> {
    const suggestions: Suggestion[] = [];

    logger.debug({ conversationId: context.conversation.id }, 'Generating suggestions');

    // Generate suggestions based on conversation state
    switch (context.conversation.state) {
      case 'GATHERING_REQUIREMENTS':
        suggestions.push(...this.getRequirementsSuggestions(context));
        break;
      case 'SUGGESTING_TOOLS':
        suggestions.push(...this.getToolSuggestions(context));
        break;
      case 'GENERATING_CODE':
      case 'REVIEWING_CODE':
        suggestions.push(...this.getCodeSuggestions(context));
        break;
      case 'REFINING':
        suggestions.push(...this.getRefinementSuggestions(context));
        break;
    }

    // Always include relevant best practices
    suggestions.push(...this.getBestPracticesSuggestions(context));

    return suggestions.slice(0, 5); // Return top 5 suggestions
  }

  suggestTools(description: string): ToolSuggestion[] {
    const descLower = description.toLowerCase();
    const suggested: ToolSuggestion[] = [];

    // Match tools based on keywords
    const keywords: Record<string, string[]> = {
      list_items: ['list', 'fetch all', 'get all', 'retrieve', 'browse', 'paginate'],
      get_item: ['get', 'fetch', 'retrieve', 'find', 'lookup', 'detail'],
      create_item: ['create', 'add', 'new', 'insert', 'post', 'submit'],
      update_item: ['update', 'edit', 'modify', 'patch', 'change'],
      delete_item: ['delete', 'remove', 'destroy', 'trash'],
      search: ['search', 'find', 'query', 'lookup', 'filter'],
    };

    for (const template of this.toolSuggestionTemplates) {
      const matchKeywords = keywords[template.name] || [];
      if (matchKeywords.some(kw => descLower.includes(kw))) {
        suggested.push(template);
      }
    }

    // If no matches, suggest the most common tools
    if (suggested.length === 0) {
      suggested.push(
        this.toolSuggestionTemplates.find(t => t.name === 'list_items')!,
        this.toolSuggestionTemplates.find(t => t.name === 'get_item')!
      );
    }

    return suggested;
  }

  generateToolCode(toolSuggestion: ToolSuggestion, customName?: string): string {
    let code = toolSuggestion.codeTemplate;

    if (customName) {
      code = code.replace(new RegExp(toolSuggestion.name, 'g'), customName);
    }

    return code.trim();
  }

  private getRequirementsSuggestions(context: SuggestionContext): Suggestion[] {
    const suggestions: Suggestion[] = [];

    if (!context.conversation.context.skillName) {
      suggestions.push({
        id: 'suggest-name',
        category: 'TOOL_SUGGESTION',
        title: 'Define your skill name',
        description: 'Start by choosing a descriptive name for your skill. Use the format @org/skill-name.',
        confidence: 0.95,
      });
    }

    if (!context.conversation.context.skillDescription) {
      suggestions.push({
        id: 'suggest-description',
        category: 'TOOL_SUGGESTION',
        title: 'Describe your skill',
        description: 'What does your skill do? Describe its main purpose and capabilities.',
        confidence: 0.9,
      });
    }

    if (!context.conversation.context.targetApis || context.conversation.context.targetApis.length === 0) {
      suggestions.push({
        id: 'suggest-apis',
        category: 'INTEGRATION_TIP',
        title: 'Specify target APIs',
        description: 'What APIs or services will your skill integrate with? This helps generate appropriate tools.',
        confidence: 0.85,
      });
    }

    return suggestions;
  }

  private getToolSuggestions(context: SuggestionContext): Suggestion[] {
    const suggestions: Suggestion[] = [];
    const description = context.conversation.context.skillDescription || context.recentUserMessage;
    const toolSuggestions = this.suggestTools(description);

    for (const tool of toolSuggestions.slice(0, 3)) {
      suggestions.push({
        id: `tool-${tool.name}`,
        category: 'TOOL_SUGGESTION',
        title: `Add "${tool.name}" tool`,
        description: tool.description,
        codeExample: tool.codeTemplate,
        confidence: 0.8,
      });
    }

    return suggestions;
  }

  private getCodeSuggestions(context: SuggestionContext): Suggestion[] {
    const suggestions: Suggestion[] = [];

    if (context.currentCode) {
      // Analyze current code and suggest improvements
      if (!context.currentCode.includes('try') || !context.currentCode.includes('catch')) {
        const errorHandling = this.bestPractices.find(bp => bp.category === 'ERROR_HANDLING');
        if (errorHandling) {
          suggestions.push({
            id: 'add-error-handling',
            category: 'ERROR_HANDLING',
            title: errorHandling.title,
            description: errorHandling.description,
            codeExample: errorHandling.codeExample,
            confidence: 0.9,
          });
        }
      }

      if (!context.currentCode.includes('z.object') && !context.currentCode.includes('zod')) {
        const validation = this.bestPractices.find(bp => bp.title.includes('Zod'));
        if (validation) {
          suggestions.push({
            id: 'add-validation',
            category: 'BEST_PRACTICE',
            title: validation.title,
            description: validation.description,
            codeExample: validation.codeExample,
            confidence: 0.85,
          });
        }
      }
    }

    return suggestions;
  }

  private getRefinementSuggestions(context: SuggestionContext): Suggestion[] {
    const suggestions: Suggestion[] = [];

    suggestions.push({
      id: 'add-tests',
      category: 'BEST_PRACTICE',
      title: 'Generate unit tests',
      description: 'Would you like me to generate unit tests for your skill?',
      confidence: 0.75,
    });

    suggestions.push({
      id: 'add-docs',
      category: 'DOCUMENTATION_TIP',
      title: 'Generate documentation',
      description: 'I can generate README documentation explaining how to use your skill.',
      confidence: 0.7,
    });

    return suggestions;
  }

  private getBestPracticesSuggestions(context: SuggestionContext): Suggestion[] {
    const suggestions: Suggestion[] = [];

    // Pick 1-2 random best practices that are relevant
    const relevantPractices = this.bestPractices.filter(bp => {
      if (context.conversation.state === 'GENERATING_CODE' || context.conversation.state === 'REVIEWING_CODE') {
        return ['ERROR_HANDLING', 'BEST_PRACTICE', 'SECURITY_TIP'].includes(bp.category);
      }
      return true;
    });

    const selected = relevantPractices.slice(0, 2);

    for (const practice of selected) {
      suggestions.push({
        id: `bp-${practice.title.toLowerCase().replace(/\s+/g, '-')}`,
        category: practice.category,
        title: practice.title,
        description: practice.description,
        codeExample: practice.codeExample,
        confidence: 0.6,
      });
    }

    return suggestions;
  }
}

export const suggestionEngine = new SuggestionEngine();
