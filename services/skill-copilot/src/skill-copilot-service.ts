import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import { conversationManager, ConversationManager } from './conversation-manager';
import { suggestionEngine, SuggestionEngine } from './suggestion-engine';
import {
  Conversation,
  Message,
  Suggestion,
  CopilotSession,
  CodeGenerationResult,
  SkillTemplate,
  StartConversationInput,
  SendMessageInput,
  GetSuggestionsInput,
  GenerateCodeInput,
  RefineCodeInput,
  CreateFromTemplateInput,
} from './types';

const logger = createChildLogger('skill-copilot-service');

export interface CopilotResponse {
  message: Message;
  suggestions: Suggestion[];
  codeGenerated?: CodeGenerationResult[];
  nextPrompt?: string;
}

export class SkillCopilotService {
  private convManager: ConversationManager;
  private suggestionEngine: SuggestionEngine;

  constructor() {
    this.convManager = conversationManager;
    this.suggestionEngine = suggestionEngine;
  }

  // ============================================================================
  // Conversation Management
  // ============================================================================

  async startConversation(input: StartConversationInput): Promise<{ conversation: Conversation; response: CopilotResponse }> {
    const conversation = this.convManager.createConversation(input.userId, input.title);

    // Persist conversation
    await prisma.copilotConversation.create({
      data: {
        id: conversation.id,
        userId: input.userId,
        title: conversation.title,
        state: conversation.state,
        messages: conversation.messages as unknown as Prisma.JsonArray,
        context: conversation.context as Prisma.JsonObject,
        createdAt: new Date(conversation.createdAt),
        updatedAt: new Date(conversation.updatedAt),
      },
    });

    // Generate welcome message
    const welcomeMessage = this.generateWelcomeMessage();
    const assistantMessage = this.convManager.addMessage(conversation, 'assistant', welcomeMessage);

    // If initial message provided, process it
    if (input.initialMessage) {
      this.convManager.addMessage(conversation, 'user', input.initialMessage);
    }

    const suggestions = await this.suggestionEngine.generateSuggestions({
      conversation,
      recentUserMessage: input.initialMessage || '',
    });

    await this.persistConversation(conversation);

    logger.info({ conversationId: conversation.id, userId: input.userId }, 'Copilot conversation started');

    return {
      conversation,
      response: {
        message: assistantMessage,
        suggestions,
        nextPrompt: this.convManager.getStatePrompt(conversation.state),
      },
    };
  }

  async sendMessage(input: SendMessageInput): Promise<CopilotResponse> {
    const conversation = await this.loadConversation(input.conversationId, input.userId);

    // Add user message
    this.convManager.addMessage(conversation, 'user', input.message);

    // Generate AI response based on conversation state and context
    const aiResponse = await this.generateAIResponse(conversation, input.message);

    // Add assistant message
    const assistantMessage = this.convManager.addMessage(conversation, 'assistant', aiResponse.content, aiResponse.metadata);

    // Generate suggestions
    const suggestions = await this.suggestionEngine.generateSuggestions({
      conversation,
      recentUserMessage: input.message,
      currentCode: conversation.context.generatedCode,
      currentManifest: conversation.context.generatedManifest,
    });

    await this.persistConversation(conversation);

    return {
      message: assistantMessage,
      suggestions,
      codeGenerated: aiResponse.codeGenerated,
      nextPrompt: this.convManager.getStatePrompt(conversation.state),
    };
  }

  async getConversation(conversationId: string, userId: string): Promise<Conversation> {
    return this.loadConversation(conversationId, userId);
  }

  async listConversations(userId: string, options: { page?: number; limit?: number } = {}): Promise<{
    conversations: Array<{
      id: string;
      title: string;
      state: string;
      updatedAt: Date;
    }>;
    total: number;
  }> {
    const { page = 1, limit = 20 } = options;

    const [conversations, total] = await Promise.all([
      prisma.copilotConversation.findMany({
        where: { userId },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          title: true,
          state: true,
          updatedAt: true,
        },
      }),
      prisma.copilotConversation.count({ where: { userId } }),
    ]);

    return { conversations, total };
  }

  async deleteConversation(conversationId: string, userId: string): Promise<void> {
    const existing = await prisma.copilotConversation.findUnique({
      where: { id: conversationId },
    });

    if (!existing) {
      throw Errors.notFound('Conversation not found');
    }

    if (existing.userId !== userId) {
      throw Errors.forbidden('You do not have access to this conversation');
    }

    await prisma.copilotConversation.delete({ where: { id: conversationId } });

    logger.info({ conversationId }, 'Copilot conversation deleted');
  }

  // ============================================================================
  // Suggestions
  // ============================================================================

  async getSuggestions(input: GetSuggestionsInput): Promise<Suggestion[]> {
    const conversation = await this.loadConversation(input.conversationId, input.userId);

    return this.suggestionEngine.generateSuggestions({
      conversation,
      recentUserMessage: input.context || '',
      currentCode: conversation.context.generatedCode,
      currentManifest: conversation.context.generatedManifest,
    });
  }

  async applySuggestion(conversationId: string, userId: string, suggestionId: string): Promise<CopilotResponse> {
    const conversation = await this.loadConversation(conversationId, userId);

    // Generate response for applying the suggestion
    const response = await this.sendMessage({
      conversationId,
      userId,
      message: `Apply suggestion: ${suggestionId}`,
    });

    return response;
  }

  // ============================================================================
  // Code Generation
  // ============================================================================

  async generateCode(input: GenerateCodeInput): Promise<{ results: CodeGenerationResult[]; message: Message }> {
    const conversation = await this.loadConversation(input.conversationId, input.userId);

    const results: CodeGenerationResult[] = [];

    switch (input.type) {
      case 'FULL_SKILL':
        results.push(...await this.generateFullSkill(conversation, input.instructions));
        break;
      case 'TOOL':
        results.push(await this.generateTool(conversation, input.instructions));
        break;
      case 'MANIFEST':
        results.push(await this.generateManifest(conversation));
        break;
      case 'TESTS':
        results.push(await this.generateTests(conversation));
        break;
      case 'DOCUMENTATION':
        results.push(await this.generateDocumentation(conversation));
        break;
    }

    // Update conversation context with generated code
    if (results.length > 0) {
      const codeResult = results.find(r => r.language === 'typescript');
      const manifestResult = results.find(r => r.language === 'yaml');

      if (codeResult) {
        this.convManager.updateContext(conversation, { generatedCode: codeResult.code });
      }
      if (manifestResult) {
        try {
          // Parse YAML manifest (simplified)
          this.convManager.updateContext(conversation, { generatedManifest: { raw: manifestResult.code } });
        } catch {
          // Ignore parse errors
        }
      }
    }

    const message = this.convManager.addMessage(conversation, 'assistant',
      `I've generated ${results.length} file(s) for you. Please review the code below.`,
      { codeSnippets: results.map(r => ({ language: r.language, code: r.code, filename: r.filename })) }
    );

    await this.persistConversation(conversation);

    return { results, message };
  }

  async refineCode(input: RefineCodeInput): Promise<CopilotResponse> {
    const conversation = await this.loadConversation(input.conversationId, input.userId);

    // Update context with current code
    this.convManager.updateContext(conversation, { generatedCode: input.currentCode });

    // Send the refinement request
    return this.sendMessage({
      conversationId: input.conversationId,
      userId: input.userId,
      message: `Please refine the code with the following changes: ${input.feedback}`,
    });
  }

  // ============================================================================
  // Templates
  // ============================================================================

  async listTemplates(options: { page?: number; limit?: number; category?: string } = {}): Promise<{
    templates: SkillTemplate[];
    total: number;
  }> {
    // Return built-in templates
    const templates: SkillTemplate[] = [
      {
        id: 'rest-api-integration',
        name: 'REST API Integration',
        description: 'Basic template for integrating with REST APIs',
        category: 'integrations',
        manifest: {
          name: '@myorg/api-integration',
          version: '1.0.0',
          description: 'REST API integration skill',
        },
        sourceCode: this.getRestApiTemplate(),
        tags: ['api', 'rest', 'integration'],
        complexity: 'beginner',
        usageCount: 150,
      },
      {
        id: 'crud-operations',
        name: 'CRUD Operations',
        description: 'Template with create, read, update, delete operations',
        category: 'data',
        manifest: {
          name: '@myorg/crud-skill',
          version: '1.0.0',
          description: 'CRUD operations skill',
        },
        sourceCode: this.getCrudTemplate(),
        tags: ['crud', 'data', 'operations'],
        complexity: 'intermediate',
        usageCount: 120,
      },
      {
        id: 'webhook-handler',
        name: 'Webhook Handler',
        description: 'Template for receiving and processing webhooks',
        category: 'integrations',
        manifest: {
          name: '@myorg/webhook-handler',
          version: '1.0.0',
          description: 'Webhook handling skill',
        },
        sourceCode: this.getWebhookTemplate(),
        tags: ['webhook', 'event', 'handler'],
        complexity: 'intermediate',
        usageCount: 80,
      },
    ];

    const { page = 1, limit = 20, category } = options;
    let filtered = templates;

    if (category) {
      filtered = templates.filter(t => t.category === category);
    }

    const start = (page - 1) * limit;
    const paged = filtered.slice(start, start + limit);

    return { templates: paged, total: filtered.length };
  }

  async createFromTemplate(input: CreateFromTemplateInput): Promise<{ conversation: Conversation; code: CodeGenerationResult[] }> {
    const { templates } = await this.listTemplates();
    const template = templates.find(t => t.id === input.templateId);

    if (!template) {
      throw Errors.notFound('Template not found');
    }

    // Start a new conversation with the template
    const { conversation } = await this.startConversation({
      userId: input.userId,
      title: input.customizations?.name || template.name,
      initialMessage: `Create a skill based on the "${template.name}" template`,
    });

    // Update context with template info
    this.convManager.updateContext(conversation, {
      skillName: input.customizations?.name || template.manifest.name as string,
      skillDescription: input.customizations?.description || template.description,
    });

    // Apply customizations to template code
    let code = template.sourceCode;
    if (input.customizations?.name) {
      code = code.replace(/@myorg\/\w+-\w+/g, input.customizations.name);
    }

    const results: CodeGenerationResult[] = [
      {
        type: 'FULL_SKILL',
        code,
        filename: 'src/index.ts',
        language: 'typescript',
        explanation: `Created from "${template.name}" template`,
      },
    ];

    this.convManager.updateContext(conversation, { generatedCode: code });
    await this.persistConversation(conversation);

    return { conversation, code: results };
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  private async loadConversation(conversationId: string, userId: string): Promise<Conversation> {
    const record = await prisma.copilotConversation.findUnique({
      where: { id: conversationId },
    });

    if (!record) {
      throw Errors.notFound('Conversation not found');
    }

    if (record.userId !== userId) {
      throw Errors.forbidden('You do not have access to this conversation');
    }

    return {
      id: record.id,
      userId: record.userId,
      title: record.title,
      state: record.state as Conversation['state'],
      messages: record.messages as unknown as Message[],
      context: record.context as Conversation['context'],
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private async persistConversation(conversation: Conversation): Promise<void> {
    await prisma.copilotConversation.update({
      where: { id: conversation.id },
      data: {
        title: conversation.title,
        state: conversation.state,
        messages: conversation.messages as unknown as Prisma.JsonArray,
        context: conversation.context as Prisma.JsonObject,
        updatedAt: new Date(),
      },
    });
  }

  private generateWelcomeMessage(): string {
    return `Welcome to the SkillForge Copilot! I'll help you build a skill for GitHub Copilot agents.

Let's start by understanding what you want to create. Could you tell me:
1. What should your skill do?
2. What APIs or services will it integrate with?

Feel free to describe your idea in your own words, and I'll guide you through the process.`;
  }

  private async generateAIResponse(conversation: Conversation, userMessage: string): Promise<{
    content: string;
    metadata?: Message['metadata'];
    codeGenerated?: CodeGenerationResult[];
  }> {
    // In a real implementation, this would call the AI provider
    // For now, we'll generate contextual responses based on state

    const state = conversation.state;
    let content: string;
    let metadata: Message['metadata'] | undefined;
    let codeGenerated: CodeGenerationResult[] | undefined;

    switch (state) {
      case 'GATHERING_REQUIREMENTS':
        content = this.generateRequirementsResponse(conversation, userMessage);
        break;

      case 'SUGGESTING_TOOLS':
        const tools = this.suggestionEngine.suggestTools(userMessage);
        content = this.generateToolSuggestionsResponse(tools);
        metadata = {
          suggestionType: 'TOOL',
          suggestedTools: tools.map(t => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters.reduce((acc, p) => ({ ...acc, [p.name]: p }), {}),
          })),
        };
        break;

      case 'GENERATING_CODE':
        const generated = await this.generateFullSkill(conversation);
        codeGenerated = generated;
        content = "I've generated the initial code for your skill. Here it is:";
        metadata = {
          suggestionType: 'CODE',
          codeSnippets: generated.map(r => ({ language: r.language, code: r.code, filename: r.filename })),
        };
        break;

      case 'REVIEWING_CODE':
        content = "Please review the generated code. Let me know if you'd like any changes.";
        break;

      case 'REFINING':
        content = "I'll make those changes for you. One moment...";
        break;

      case 'COMPLETED':
        content = this.generateCompletionMessage(conversation);
        break;

      default:
        content = "I'm here to help! What would you like to do next?";
    }

    return { content, metadata, codeGenerated };
  }

  private generateRequirementsResponse(conversation: Conversation, userMessage: string): string {
    const ctx = conversation.context;

    if (!ctx.skillName && !ctx.skillDescription) {
      return `Thanks for sharing that! To get started, what would you like to name your skill?
It's common to use a format like @yourorg/skill-name.`;
    }

    if (ctx.skillName && !ctx.skillDescription) {
      return `Great name! Now, can you describe what ${ctx.skillName} should do?
What problem does it solve?`;
    }

    if (!ctx.targetApis || ctx.targetApis.length === 0) {
      return `Excellent! To create the right tools, I need to know what APIs or services your skill will connect to.
For example: GitHub API, Jira REST API, a custom REST endpoint, etc.`;
    }

    return `Perfect! I now have enough information to suggest some tools for your skill.
Based on what you've told me:
- Name: ${ctx.skillName}
- Description: ${ctx.skillDescription?.substring(0, 100)}...
- APIs: ${ctx.targetApis.join(', ')}

Ready to see the suggested tools?`;
  }

  private generateToolSuggestionsResponse(tools: ReturnType<SuggestionEngine['suggestTools']>): string {
    if (tools.length === 0) {
      return "I couldn't determine specific tools from your description. Could you tell me more about what operations your skill should perform?";
    }

    const toolList = tools.map((t, i) => `${i + 1}. **${t.name}** - ${t.description}`).join('\n');

    return `Based on your requirements, I suggest the following tools:

${toolList}

Would you like to:
- Add any of these tools?
- Modify a tool?
- Add a custom tool?

Just let me know, and then we can generate the code!`;
  }

  private generateCompletionMessage(conversation: Conversation): string {
    const ctx = conversation.context;

    return `Congratulations! Your skill "${ctx.skillName}" is ready!

Here's what we created:
- A complete SkillForge manifest (skillforge.yaml)
- TypeScript implementation with tools
- Proper error handling and validation

**Next Steps:**
1. Review the generated code
2. Test locally with \`skillforge dev\`
3. Publish with \`skillforge publish\`

Would you like me to generate tests or documentation for your skill?`;
  }

  private async generateFullSkill(conversation: Conversation, instructions?: string): Promise<CodeGenerationResult[]> {
    const ctx = conversation.context;
    const skillName = ctx.skillName || '@myorg/my-skill';
    const description = ctx.skillDescription || 'A SkillForge skill';

    const manifest = `name: "${skillName}"
version: "1.0.0"
description: "${description}"

author:
  name: "Your Name"
  email: "you@example.com"

license: MIT

copilot:
  sdkVersion: ">=1.0.0"

capabilities:
  - ${skillName}:read
  - ${skillName}:write

tools:
  - name: list_items
    description: "List items"
    parameters:
      type: object
      properties:
        limit:
          type: number
          description: "Maximum items to return"

keywords:
  - skillforge
`;

    const sourceCode = `import { defineSkill, defineTool } from '@skillforge/sdk';

export interface ${this.toClassName(skillName)}Config {
  apiKey: string;
  baseUrl?: string;
}

export const ${this.toCamelCase(skillName)} = defineSkill<${this.toClassName(skillName)}Config>({
  name: '${skillName}',
  version: '1.0.0',

  tools: [
    defineTool({
      name: 'list_items',
      description: 'List items from the API',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'Maximum items to return', default: 20 },
        },
      },
      execute: async (params, context) => {
        const { limit = 20 } = params as { limit?: number };
        const { config } = context;

        try {
          // Implementation here
          return { items: [], total: 0 };
        } catch (error) {
          throw new Error(\`Failed to list items: \${error.message}\`);
        }
      },
    }),
  ],
});
`;

    return [
      {
        type: 'MANIFEST',
        code: manifest,
        filename: 'skillforge.yaml',
        language: 'yaml',
        explanation: 'Skill manifest defining metadata and tools',
      },
      {
        type: 'SOURCE',
        code: sourceCode,
        filename: 'src/index.ts',
        language: 'typescript',
        explanation: 'Main skill implementation with tools',
      },
    ];
  }

  private async generateTool(conversation: Conversation, instructions?: string): Promise<CodeGenerationResult> {
    return {
      type: 'TOOL',
      code: `defineTool({
  name: 'new_tool',
  description: 'A new tool',
  parameters: {
    type: 'object',
    properties: {
      input: { type: 'string', description: 'Input value' },
    },
    required: ['input'],
  },
  execute: async (params, context) => {
    const { input } = params as { input: string };
    // Implementation here
    return { result: input };
  },
})`,
      filename: 'src/tools/new-tool.ts',
      language: 'typescript',
    };
  }

  private async generateManifest(conversation: Conversation): Promise<CodeGenerationResult> {
    const ctx = conversation.context;

    return {
      type: 'MANIFEST',
      code: `name: "${ctx.skillName || '@myorg/my-skill'}"
version: "1.0.0"
description: "${ctx.skillDescription || 'A SkillForge skill'}"

author:
  name: "Your Name"

license: MIT

copilot:
  sdkVersion: ">=1.0.0"
`,
      filename: 'skillforge.yaml',
      language: 'yaml',
    };
  }

  private async generateTests(conversation: Conversation): Promise<CodeGenerationResult> {
    const ctx = conversation.context;
    const skillName = ctx.skillName || 'mySkill';

    return {
      type: 'TESTS',
      code: `import { describe, it, expect } from 'vitest';
import { ${this.toCamelCase(skillName)} } from './index';

describe('${skillName}', () => {
  it('should be defined', () => {
    expect(${this.toCamelCase(skillName)}).toBeDefined();
  });

  it('should have list_items tool', () => {
    const tools = ${this.toCamelCase(skillName)}.tools;
    const listTool = tools.find(t => t.name === 'list_items');
    expect(listTool).toBeDefined();
  });
});
`,
      filename: 'src/index.test.ts',
      language: 'typescript',
    };
  }

  private async generateDocumentation(conversation: Conversation): Promise<CodeGenerationResult> {
    const ctx = conversation.context;

    return {
      type: 'DOCUMENTATION',
      code: `# ${ctx.skillName || 'My Skill'}

${ctx.skillDescription || 'A SkillForge skill for GitHub Copilot agents.'}

## Installation

\`\`\`bash
skillforge install ${ctx.skillName || '@myorg/my-skill'}
\`\`\`

## Usage

\`\`\`typescript
import { ${this.toCamelCase(ctx.skillName || 'mySkill')} } from '${ctx.skillName || '@myorg/my-skill'}';

const session = await createCopilotSession({
  skills: [${this.toCamelCase(ctx.skillName || 'mySkill')}({ apiKey: 'your-key' })],
});
\`\`\`

## Tools

### list_items
List items from the API.

**Parameters:**
- \`limit\` (number, optional): Maximum items to return. Default: 20

## License

MIT
`,
      filename: 'README.md',
      language: 'markdown',
    };
  }

  private toCamelCase(name: string): string {
    return name
      .replace(/^@[\w-]+\//, '')
      .replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
      .replace(/^([A-Z])/, (_, letter) => letter.toLowerCase());
  }

  private toClassName(name: string): string {
    const camel = this.toCamelCase(name);
    return camel.charAt(0).toUpperCase() + camel.slice(1);
  }

  private getRestApiTemplate(): string {
    return `import { defineSkill, defineTool } from '@skillforge/sdk';

export interface ApiConfig {
  apiKey: string;
  baseUrl: string;
}

export const apiIntegration = defineSkill<ApiConfig>({
  name: '@myorg/api-integration',
  version: '1.0.0',

  tools: [
    defineTool({
      name: 'fetch_data',
      description: 'Fetches data from the API',
      parameters: {
        type: 'object',
        properties: {
          endpoint: { type: 'string', description: 'API endpoint' },
          params: { type: 'object', description: 'Query parameters' },
        },
        required: ['endpoint'],
      },
      execute: async (params, context) => {
        const { endpoint, params: queryParams } = params as { endpoint: string; params?: Record<string, string> };
        const { config } = context;

        const url = new URL(endpoint, config.baseUrl);
        if (queryParams) {
          Object.entries(queryParams).forEach(([k, v]) => url.searchParams.set(k, v));
        }

        const response = await fetch(url.toString(), {
          headers: { 'Authorization': \`Bearer \${config.apiKey}\` },
        });

        if (!response.ok) {
          throw new Error(\`API error: \${response.statusText}\`);
        }

        return response.json();
      },
    }),
  ],
});
`;
  }

  private getCrudTemplate(): string {
    return `import { defineSkill, defineTool } from '@skillforge/sdk';

export interface CrudConfig {
  apiUrl: string;
  apiKey: string;
}

export const crudSkill = defineSkill<CrudConfig>({
  name: '@myorg/crud-skill',
  version: '1.0.0',

  tools: [
    defineTool({
      name: 'create',
      description: 'Creates a new resource',
      parameters: {
        type: 'object',
        properties: {
          data: { type: 'object', description: 'Resource data' },
        },
        required: ['data'],
      },
      execute: async (params, context) => {
        // Implementation
        return { created: true };
      },
    }),
    defineTool({
      name: 'read',
      description: 'Reads a resource by ID',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Resource ID' },
        },
        required: ['id'],
      },
      execute: async (params, context) => {
        // Implementation
        return { data: null };
      },
    }),
    defineTool({
      name: 'update',
      description: 'Updates a resource',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Resource ID' },
          data: { type: 'object', description: 'Updated data' },
        },
        required: ['id', 'data'],
      },
      execute: async (params, context) => {
        // Implementation
        return { updated: true };
      },
    }),
    defineTool({
      name: 'delete',
      description: 'Deletes a resource',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Resource ID' },
        },
        required: ['id'],
      },
      execute: async (params, context) => {
        // Implementation
        return { deleted: true };
      },
    }),
  ],
});
`;
  }

  private getWebhookTemplate(): string {
    return `import { defineSkill, defineTool } from '@skillforge/sdk';

export interface WebhookConfig {
  secretKey: string;
}

export const webhookHandler = defineSkill<WebhookConfig>({
  name: '@myorg/webhook-handler',
  version: '1.0.0',

  tools: [
    defineTool({
      name: 'process_webhook',
      description: 'Processes an incoming webhook payload',
      parameters: {
        type: 'object',
        properties: {
          event: { type: 'string', description: 'Event type' },
          payload: { type: 'object', description: 'Webhook payload' },
          signature: { type: 'string', description: 'Webhook signature' },
        },
        required: ['event', 'payload'],
      },
      execute: async (params, context) => {
        const { event, payload, signature } = params as {
          event: string;
          payload: Record<string, unknown>;
          signature?: string;
        };

        // Verify signature if provided
        if (signature && context.config.secretKey) {
          // Implement signature verification
        }

        // Process based on event type
        switch (event) {
          case 'created':
            return { action: 'handle_created', data: payload };
          case 'updated':
            return { action: 'handle_updated', data: payload };
          case 'deleted':
            return { action: 'handle_deleted', data: payload };
          default:
            return { action: 'unknown', data: payload };
        }
      },
    }),
  ],
});
`;
  }
}

export const skillCopilotService = new SkillCopilotService();
