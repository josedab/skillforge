import { z } from 'zod';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

const logger = createChildLogger('ai-providers');

// Provider configuration schema
export const AIProviderConfigSchema = z.object({
  provider: z.enum(['openai', 'anthropic', 'mock']),
  apiKey: z.string().optional(),
  model: z.string().optional(),
  maxTokens: z.number().optional(),
  temperature: z.number().min(0).max(2).optional(),
});

export type AIProviderConfig = z.infer<typeof AIProviderConfigSchema>;

// Provider response
export interface AIProviderResponse {
  content: string;
  model: string;
  tokensUsed: {
    prompt: number;
    completion: number;
    total: number;
  };
  finishReason: string;
}

// Base provider interface
export interface AIProvider {
  name: string;
  generate(prompt: string, systemPrompt?: string): Promise<AIProviderResponse>;
  isAvailable(): boolean;
}

// =============================================================================
// OpenAI Provider
// =============================================================================

export class OpenAIProvider implements AIProvider {
  name = 'openai';
  private client: any;
  private model: string;
  private maxTokens: number;

  constructor(config: { apiKey?: string; model?: string; maxTokens?: number; temperature?: number }) {
    this.model = config.model || 'gpt-4-turbo-preview';
    this.maxTokens = config.maxTokens || 4096;

    const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
    if (apiKey) {
      // Dynamic import to avoid issues when SDK not installed
      this.initClient(apiKey);
    }
  }

  private async initClient(apiKey: string) {
    try {
      // Dynamic import - will fail gracefully if not installed
      const OpenAI = (await import('openai')).default;
      this.client = new OpenAI({ apiKey });
      logger.info({ model: this.model }, 'OpenAI provider initialized');
    } catch {
      logger.warn('OpenAI SDK not available - install with: npm install openai');
    }
  }

  isAvailable(): boolean {
    return !!this.client;
  }

  async generate(prompt: string, systemPrompt?: string): Promise<AIProviderResponse> {
    if (!this.client) {
      throw Errors.config('OpenAI client not initialized. Set OPENAI_API_KEY environment variable.');
    }

    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
    
    if (systemPrompt) {
      messages.push({ role: 'system', content: systemPrompt });
    }
    messages.push({ role: 'user', content: prompt });

    const startTime = Date.now();
    
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages,
        max_tokens: this.maxTokens,
        temperature: 0.7,
      });

      const choice = response.choices[0];
      const usage = response.usage;

      logger.info({
        model: this.model,
        tokens: usage?.total_tokens,
        durationMs: Date.now() - startTime,
      }, 'OpenAI generation complete');

      return {
        content: choice.message.content || '',
        model: response.model,
        tokensUsed: {
          prompt: usage?.prompt_tokens || 0,
          completion: usage?.completion_tokens || 0,
          total: usage?.total_tokens || 0,
        },
        finishReason: choice.finish_reason || 'unknown',
      };
    } catch (error: any) {
      logger.error({ error: error.message }, 'OpenAI generation failed');
      throw Errors.external(`OpenAI generation failed: ${error.message}`);
    }
  }
}

// =============================================================================
// Anthropic Provider
// =============================================================================

export class AnthropicProvider implements AIProvider {
  name = 'anthropic';
  private client: any;
  private model: string;
  private maxTokens: number;

  constructor(config: { apiKey?: string; model?: string; maxTokens?: number; temperature?: number }) {
    this.model = config.model || 'claude-3-5-sonnet-20241022';
    this.maxTokens = config.maxTokens || 4096;

    const apiKey = config.apiKey || process.env.ANTHROPIC_API_KEY;
    if (apiKey) {
      this.initClient(apiKey);
    }
  }

  private async initClient(apiKey: string) {
    try {
      // Dynamic import - will fail gracefully if not installed
      const Anthropic = (await import('@anthropic-ai/sdk')).default;
      this.client = new Anthropic({ apiKey });
      logger.info({ model: this.model }, 'Anthropic provider initialized');
    } catch {
      logger.warn('Anthropic SDK not available - install with: npm install @anthropic-ai/sdk');
    }
  }

  isAvailable(): boolean {
    return !!this.client;
  }

  async generate(prompt: string, systemPrompt?: string): Promise<AIProviderResponse> {
    if (!this.client) {
      throw Errors.config('Anthropic client not initialized. Set ANTHROPIC_API_KEY environment variable.');
    }

    const startTime = Date.now();

    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: this.maxTokens,
        system: systemPrompt || 'You are an expert software engineer specializing in creating SkillForge skills.',
        messages: [{ role: 'user', content: prompt }],
      });

      const content = response.content
        .filter((block: any) => block.type === 'text')
        .map((block: any) => block.text)
        .join('\n');

      logger.info({
        model: this.model,
        inputTokens: response.usage?.input_tokens,
        outputTokens: response.usage?.output_tokens,
        durationMs: Date.now() - startTime,
      }, 'Anthropic generation complete');

      return {
        content,
        model: response.model,
        tokensUsed: {
          prompt: response.usage?.input_tokens || 0,
          completion: response.usage?.output_tokens || 0,
          total: (response.usage?.input_tokens || 0) + (response.usage?.output_tokens || 0),
        },
        finishReason: response.stop_reason || 'unknown',
      };
    } catch (error: any) {
      logger.error({ error: error.message }, 'Anthropic generation failed');
      throw Errors.external(`Anthropic generation failed: ${error.message}`);
    }
  }
}

// =============================================================================
// Mock Provider (for development/testing)
// =============================================================================

export class MockProvider implements AIProvider {
  name = 'mock';
  private delay: number;

  constructor(config?: { delay?: number }) {
    this.delay = config?.delay || 100;
  }

  isAvailable(): boolean {
    return true;
  }

  async generate(prompt: string, _systemPrompt?: string): Promise<AIProviderResponse> {
    // Simulate API delay
    await new Promise(resolve => setTimeout(resolve, this.delay));

    const mockCode = this.generateMockSkillCode(prompt);

    return {
      content: mockCode,
      model: 'mock-model',
      tokensUsed: {
        prompt: prompt.length / 4,
        completion: mockCode.length / 4,
        total: (prompt.length + mockCode.length) / 4,
      },
      finishReason: 'stop',
    };
  }

  private generateMockSkillCode(prompt: string): string {
    const skillName = this.extractSkillName(prompt);
    
    return `\`\`\`yaml
name: "@generated/${skillName}"
version: "1.0.0"
description: "AI-generated skill based on: ${prompt.substring(0, 100)}..."
author:
  name: "AI Generator"
license: MIT
copilot:
  sdkVersion: ">=1.0.0"
tools:
  - name: ${skillName}_action
    description: "Primary action for ${skillName}"
capabilities:
  - name: core
    tools:
      - ${skillName}_action
\`\`\`

\`\`\`typescript
// src/index.ts
import { z } from 'zod';
import { createSkill, defineTool } from '@skillforge/sdk';

const InputSchema = z.object({
  input: z.string().describe('The input parameter'),
});

const ${this.toCamelCase(skillName)}Tool = defineTool({
  name: '${skillName}_action',
  description: 'Primary action for ${skillName}',
  inputSchema: InputSchema,
  handler: async ({ input }) => {
    // TODO: Implement your logic here
    return {
      success: true,
      result: \`Processed: \${input}\`,
    };
  },
});

export default createSkill({
  name: '@generated/${skillName}',
  version: '1.0.0',
  tools: [${this.toCamelCase(skillName)}Tool],
});
\`\`\``;
  }

  private extractSkillName(prompt: string): string {
    const words = prompt.toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .split(/\s+/)
      .filter(w => w.length > 2 && !['the', 'and', 'for', 'that', 'this', 'with'].includes(w))
      .slice(0, 2);
    return words.join('_') || 'generated_skill';
  }

  private toCamelCase(str: string): string {
    return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
  }
}

// =============================================================================
// Provider Factory
// =============================================================================

export class AIProviderFactory {
  private static providers = new Map<string, AIProvider>();

  static getProvider(config: AIProviderConfig): AIProvider {
    const key = `${config.provider}-${config.model || 'default'}`;
    
    if (this.providers.has(key)) {
      return this.providers.get(key)!;
    }

    let provider: AIProvider;
    
    switch (config.provider) {
      case 'openai':
        provider = new OpenAIProvider({
          apiKey: config.apiKey,
          model: config.model,
          maxTokens: config.maxTokens,
          temperature: config.temperature,
        });
        break;
        
      case 'anthropic':
        provider = new AnthropicProvider({
          apiKey: config.apiKey,
          model: config.model,
          maxTokens: config.maxTokens,
          temperature: config.temperature,
        });
        break;
        
      case 'mock':
      default:
        provider = new MockProvider();
        break;
    }

    this.providers.set(key, provider);
    return provider;
  }

  static getDefaultProvider(): AIProvider {
    // Try providers in order of preference
    if (process.env.ANTHROPIC_API_KEY) {
      return this.getProvider({ provider: 'anthropic' });
    }
    if (process.env.OPENAI_API_KEY) {
      return this.getProvider({ provider: 'openai' });
    }
    
    logger.warn('No AI provider API keys found, using mock provider');
    return this.getProvider({ provider: 'mock' });
  }

  static listAvailableProviders(): Array<{ name: string; available: boolean; model: string }> {
    return [
      {
        name: 'openai',
        available: !!process.env.OPENAI_API_KEY,
        model: 'gpt-4-turbo-preview',
      },
      {
        name: 'anthropic',
        available: !!process.env.ANTHROPIC_API_KEY,
        model: 'claude-3-5-sonnet-20241022',
      },
      {
        name: 'mock',
        available: true,
        model: 'mock-model',
      },
    ];
  }
}
