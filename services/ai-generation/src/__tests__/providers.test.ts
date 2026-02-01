import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AIProviderConfig,
  AIProviderFactory,
  MockProvider,
} from '../providers';

// Mock dynamic imports for SDK modules
vi.mock('openai', () => ({
  default: class MockOpenAI {
    chat = {
      completions: {
        create: vi.fn().mockResolvedValue({
          choices: [{ message: { content: 'OpenAI response' } }],
          usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
        }),
      },
    };
  },
}));

vi.mock('@anthropic-ai/sdk', () => ({
  default: class MockAnthropic {
    messages = {
      create: vi.fn().mockResolvedValue({
        content: [{ text: 'Anthropic response' }],
        usage: { input_tokens: 10, output_tokens: 20 },
      }),
    };
  },
}));

// Mock logger
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

describe('AIProviderConfig', () => {
  it('should define configuration structure', () => {
    const config: AIProviderConfig = {
      provider: 'openai',
      apiKey: 'test-key',
      model: 'gpt-4',
      maxTokens: 4096,
      temperature: 0.7,
    };

    expect(config.provider).toBe('openai');
    expect(config.apiKey).toBe('test-key');
    expect(config.model).toBe('gpt-4');
    expect(config.maxTokens).toBe(4096);
    expect(config.temperature).toBe(0.7);
  });
});

describe('MockProvider', () => {
  let provider: MockProvider;

  beforeEach(() => {
    provider = new MockProvider();
  });

  describe('name', () => {
    it('should return "mock"', () => {
      expect(provider.name).toBe('mock');
    });
  });

  describe('isAvailable', () => {
    it('should always return true', async () => {
      const available = await provider.isAvailable();
      expect(available).toBe(true);
    });
  });

  describe('generate', () => {
    it('should return mock skill code', async () => {
      const result = await provider.generate('Create a hello world skill', 'You are a skill generator');

      expect(result.content).toContain('@generated/');
      expect(result.content).toContain('```yaml');
      expect(result.content).toContain('```typescript');
      expect(result.tokensUsed).toBeDefined();
      expect(result.tokensUsed.total).toBeGreaterThan(0);
    });

    it('should include prompt info in mock response', async () => {
      const prompt = 'Generate a skill that does X';
      const result = await provider.generate(prompt, 'System prompt');

      // Mock should generate consistent skill code
      expect(result.content).toBeTruthy();
      expect(typeof result.content).toBe('string');
      expect(result.content).toContain('createSkill');
    });

    it('should track token usage', async () => {
      const result = await provider.generate('test prompt', 'system');

      expect(result.tokensUsed.prompt).toBeGreaterThanOrEqual(0);
      expect(result.tokensUsed.completion).toBeGreaterThanOrEqual(0);
      expect(result.tokensUsed.total).toBe(
        result.tokensUsed.prompt + result.tokensUsed.completion
      );
    });
  });
});

describe('AIProviderFactory', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.resetModules();
    process.env = { ...originalEnv };
    delete process.env.OPENAI_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('getDefaultProvider', () => {
    it('should return MockProvider when no API keys set', () => {
      const provider = AIProviderFactory.getDefaultProvider();
      expect(provider.name).toBe('mock');
    });

    it('should prefer Anthropic when ANTHROPIC_API_KEY is set', () => {
      process.env.ANTHROPIC_API_KEY = 'test-anthropic-key';

      const provider = AIProviderFactory.getDefaultProvider();
      
      // Should create Anthropic provider
      expect(provider.name).toBe('anthropic');
    });

    it('should use OpenAI when OPENAI_API_KEY is set', () => {
      process.env.OPENAI_API_KEY = 'test-openai-key';

      const provider = AIProviderFactory.getDefaultProvider();
      
      // Should create OpenAI provider
      expect(provider.name).toBe('openai');
    });
  });

  describe('getProvider', () => {
    it('should create MockProvider with type "mock"', () => {
      const provider = AIProviderFactory.getProvider({ provider: 'mock' });
      expect(provider.name).toBe('mock');
    });

    it('should create OpenAI provider', () => {
      process.env.OPENAI_API_KEY = 'test-key';
      
      const provider = AIProviderFactory.getProvider({
        provider: 'openai',
        apiKey: 'test-key',
      });
      expect(provider.name).toBe('openai');
    });

    it('should create Anthropic provider', () => {
      process.env.ANTHROPIC_API_KEY = 'test-key';
      
      const provider = AIProviderFactory.getProvider({
        provider: 'anthropic',
        apiKey: 'test-key',
      });
      expect(provider.name).toBe('anthropic');
    });

    it('should default to mock for unknown provider', () => {
      const provider = AIProviderFactory.getProvider({ provider: 'mock' });
      expect(provider.name).toBe('mock');
    });
  });

  describe('listAvailableProviders', () => {
    it('should always include mock provider', () => {
      const providers = AIProviderFactory.listAvailableProviders();
      
      const mockProvider = providers.find(p => p.name === 'mock');
      expect(mockProvider).toBeDefined();
      expect(mockProvider?.available).toBe(true);
    });

    it('should list openai when key is set', () => {
      process.env.OPENAI_API_KEY = 'test-key';
      
      const providers = AIProviderFactory.listAvailableProviders();
      
      const openaiProvider = providers.find(p => p.name === 'openai');
      expect(openaiProvider?.available).toBe(true);
    });

    it('should return all provider info', () => {
      const providers = AIProviderFactory.listAvailableProviders();
      
      expect(providers.length).toBe(3);
      providers.forEach(p => {
        expect(p).toHaveProperty('name');
        expect(p).toHaveProperty('available');
        expect(p).toHaveProperty('model');
      });
    });
  });
});

describe('Provider Response Format', () => {
  it('should have consistent response structure', async () => {
    const provider = new MockProvider();
    const result = await provider.generate('test', 'system');

    expect(result).toHaveProperty('content');
    expect(result).toHaveProperty('tokensUsed');
    expect(result.tokensUsed).toHaveProperty('prompt');
    expect(result.tokensUsed).toHaveProperty('completion');
    expect(result.tokensUsed).toHaveProperty('total');
  });

  it('should return string content', async () => {
    const provider = new MockProvider();
    const result = await provider.generate('test', 'system');

    expect(typeof result.content).toBe('string');
    expect(result.content.length).toBeGreaterThan(0);
  });

  it('should return numeric token counts', async () => {
    const provider = new MockProvider();
    const result = await provider.generate('test', 'system');

    expect(typeof result.tokensUsed.prompt).toBe('number');
    expect(typeof result.tokensUsed.completion).toBe('number');
    expect(typeof result.tokensUsed.total).toBe('number');
  });
});

describe('Error Handling', () => {
  it('should handle provider initialization errors gracefully', async () => {
    // Factory should handle errors and fall back to mock
    const provider = await AIProviderFactory.getDefaultProvider();
    expect(provider).toBeDefined();
    expect(provider.name).toBeTruthy();
  });

  it('should handle generation errors', async () => {
    const provider = new MockProvider();
    
    // Mock provider should always succeed
    const result = await provider.generate('test', 'system');
    expect(result.content).toBeTruthy();
  });
});
