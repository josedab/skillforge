# AI Providers

SkillForge integrates with multiple AI providers to generate skills from natural language prompts.

## Supported Providers

### OpenAI

The default provider for skill generation, using GPT-4 Turbo.

```typescript
import { AIProviderFactory } from '@skillforge/ai-generation-service';

const provider = AIProviderFactory.getProvider({
  provider: 'openai',
  model: 'gpt-4-turbo-preview', // optional, defaults to gpt-4-turbo-preview
  maxTokens: 4096, // optional
  temperature: 0.7, // optional
});

const result = await provider.generate(prompt, systemPrompt);
```

**Environment Variables:**
- `OPENAI_API_KEY` - Required for OpenAI provider

### Anthropic (Claude)

Alternative provider using Claude 3 Sonnet.

```typescript
const provider = AIProviderFactory.getProvider({
  provider: 'anthropic',
  model: 'claude-3-sonnet-20240229', // optional
  maxTokens: 4096,
});
```

**Environment Variables:**
- `ANTHROPIC_API_KEY` - Required for Anthropic provider

### Mock Provider

For testing and development without API keys.

```typescript
const provider = AIProviderFactory.getProvider({
  provider: 'mock',
});

// Returns a template skill code for any prompt
const result = await provider.generate('Create a weather skill');
```

## Provider Factory

The `AIProviderFactory` manages provider instantiation:

```typescript
import { AIProviderFactory } from '@skillforge/ai-generation-service';

// Get a specific provider
const provider = AIProviderFactory.getProvider({ provider: 'openai' });

// Get the default provider (auto-selects based on available API keys)
const defaultProvider = AIProviderFactory.getDefaultProvider();

// List available providers
const providers = AIProviderFactory.listAvailableProviders();
// Returns: [{ name: 'openai', available: true, model: 'gpt-4-turbo-preview' }, ...]
```

## Provider Response

All providers return a consistent response format:

```typescript
interface AIProviderResponse {
  content: string;     // Generated skill code
  model: string;       // Model used
  tokensUsed: {
    prompt: number;
    completion: number;
    total: number;
  };
  finishReason: string; // 'stop', 'length', etc.
}
```

## Prompt Building

Use the `PromptBuilder` to create optimized prompts:

```typescript
import { PromptBuilder } from '@skillforge/ai-generation-service';

const builder = new PromptBuilder();

// Build a prompt with complexity level
const prompt = builder.buildPrompt(
  'Create a weather API skill',
  'STANDARD', // 'SIMPLE' | 'STANDARD' | 'ADVANCED'
  {
    apiDocumentation: '...API docs...',
    additionalNotes: 'Must support rate limiting',
    codeExamples: ['...example code...'],
    targetApis: [
      { method: 'GET', endpoint: '/weather', description: 'Get current weather' }
    ],
  }
);
```

### Complexity Levels

| Level | Tools | Features |
|-------|-------|----------|
| SIMPLE | 1-2 | Basic functionality, minimal error handling |
| STANDARD | 3-5 | Proper error handling, validation, documentation |
| ADVANCED | 5+ | Production-ready, caching, rate limiting, full tests |

## Best Practices

1. **Use the default provider** for automatic fallback:
   ```typescript
   const provider = AIProviderFactory.getDefaultProvider();
   ```

2. **Provide context** for better results:
   ```typescript
   const prompt = builder.buildPrompt(userRequest, 'STANDARD', {
     apiDocumentation: apiDocs,
     additionalNotes: 'Follow REST best practices',
   });
   ```

3. **Handle errors gracefully**:
   ```typescript
   try {
     const result = await provider.generate(prompt);
   } catch (error) {
     // Fall back to mock provider for development
     const mockProvider = AIProviderFactory.getProvider({ provider: 'mock' });
     return mockProvider.generate(prompt);
   }
   ```

## Configuration

Set provider preferences in your environment:

```env
# Primary provider
OPENAI_API_KEY=sk-...

# Fallback provider
ANTHROPIC_API_KEY=sk-ant-...

# Force a specific provider (optional)
AI_PROVIDER=openai
```
