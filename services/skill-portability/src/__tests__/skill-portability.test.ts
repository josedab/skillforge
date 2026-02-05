import { describe, it, expect, beforeEach } from 'vitest';
import { PlatformDetector } from '../platform-detector';
import { USFConverter } from '../usf-converter';
import { OpenAITranspiler } from '../transpilers/openai-transpiler';
import { ClaudeMCPTranspiler } from '../transpilers/claude-mcp-transpiler';
import { GeminiTranspiler } from '../transpilers/gemini-transpiler';
import { GitHubCopilotTranspiler } from '../transpilers/github-copilot-transpiler';
import { LangChainTranspiler } from '../transpilers/langchain-transpiler';
import { SemanticKernelTranspiler } from '../transpilers/semantic-kernel-transpiler';
import { USFSkill, Platform } from '../types';

// Sample USF skill for testing
const sampleUSFSkill: USFSkill = {
  usfVersion: '1.0.0',
  id: '123e4567-e89b-12d3-a456-426614174000',
  name: 'test-skill',
  version: '1.0.0',
  description: 'A test skill for unit testing',
  sourcePlatform: 'SKILLFORGE',
  sourceVersion: '1.0.0',
  tools: [
    {
      name: 'get_user',
      description: 'Get user information by ID',
      parameters: [
        {
          name: 'user_id',
          type: 'string',
          description: 'The unique identifier of the user',
          required: true,
        },
        {
          name: 'include_email',
          type: 'boolean',
          description: 'Whether to include email in response',
          required: false,
          default: false,
        },
      ],
      returns: {
        type: 'object',
        description: 'User information',
      },
    },
    {
      name: 'list_users',
      description: 'List all users with pagination',
      parameters: [
        {
          name: 'page',
          type: 'integer',
          description: 'Page number',
          required: false,
          default: 1,
          minimum: 1,
        },
        {
          name: 'limit',
          type: 'integer',
          description: 'Items per page',
          required: false,
          default: 20,
          minimum: 1,
          maximum: 100,
        },
        {
          name: 'status',
          type: 'string',
          description: 'Filter by status',
          required: false,
          enum: ['active', 'inactive', 'pending'],
        },
      ],
      returns: {
        type: 'array',
        description: 'List of users',
      },
      tags: ['users', 'list'],
    },
  ],
};

describe('PlatformDetector', () => {
  let detector: PlatformDetector;

  beforeEach(() => {
    detector = new PlatformDetector();
  });

  describe('detect', () => {
    it('should detect OpenAI format', () => {
      const content = JSON.stringify({
        tools: [
          {
            type: 'function',
            function: {
              name: 'test_tool',
              description: 'A test tool',
              parameters: {
                type: 'object',
                properties: {
                  query: { type: 'string', description: 'Query string' },
                },
              },
            },
          },
        ],
      });

      const result = detector.detect(content);

      expect(result).not.toBeNull();
      expect(result!.platform).toBe('OPENAI_GPT');
      expect(result!.confidence).toBeGreaterThan(50);
    });

    it('should detect Claude MCP format', () => {
      const content = JSON.stringify({
        tools: [
          {
            name: 'test_tool',
            description: 'A test tool',
            input_schema: {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'Query string' },
              },
            },
          },
        ],
        capabilities: {
          tools: true,
        },
      });

      const result = detector.detect(content);

      expect(result).not.toBeNull();
      expect(result!.platform).toBe('CLAUDE_MCP');
      expect(result!.confidence).toBeGreaterThan(50);
    });

    it('should detect Gemini format', () => {
      const content = JSON.stringify({
        functionDeclarations: [
          {
            name: 'test_function',
            description: 'A test function',
            parameters: {
              type: 'OBJECT',
              properties: {
                query: { type: 'STRING', description: 'Query string' },
              },
            },
          },
        ],
      });

      const result = detector.detect(content);

      expect(result).not.toBeNull();
      expect(result!.platform).toBe('GEMINI');
      expect(result!.confidence).toBeGreaterThan(50);
    });

    it('should detect SkillForge format', () => {
      const content = JSON.stringify({
        usfVersion: '1.0.0',
        sourcePlatform: 'SKILLFORGE',
        tools: [],
      });

      const result = detector.detect(content);

      expect(result).not.toBeNull();
      expect(result!.platform).toBe('SKILLFORGE');
      expect(result!.confidence).toBeGreaterThan(50);
    });

    it('should detect LangChain format', () => {
      const content = JSON.stringify({
        name: 'test_tool',
        description: 'A test tool',
        args_schema: {
          title: 'TestToolInput',
          type: 'object',
          properties: {
            query: { title: 'Query', type: 'string' },
          },
        },
      });

      const result = detector.detect(content);

      expect(result).not.toBeNull();
      expect(result!.platform).toBe('LANGCHAIN');
      expect(result!.confidence).toBeGreaterThan(30);
    });

    it('should return null for unrecognized format', () => {
      const content = JSON.stringify({ random: 'data' });

      const result = detector.detect(content);

      expect(result).toBeNull();
    });

    it('should handle invalid JSON', () => {
      const result = detector.detect('not valid json');

      expect(result).toBeNull();
    });
  });
});

describe('USFConverter', () => {
  let converter: USFConverter;

  beforeEach(() => {
    converter = new USFConverter();
  });

  describe('convert', () => {
    it('should convert OpenAI format to USF', () => {
      const content = JSON.stringify({
        tools: [
          {
            type: 'function',
            function: {
              name: 'get_weather',
              description: 'Get current weather',
              parameters: {
                type: 'object',
                properties: {
                  location: { type: 'string', description: 'City name' },
                  units: { type: 'string', description: 'Temperature units', enum: ['celsius', 'fahrenheit'] },
                },
                required: ['location'],
              },
            },
          },
        ],
      });

      const result = converter.convert(content, 'OPENAI_GPT');

      expect(result.success).toBe(true);
      expect(result.skill).toBeDefined();
      expect(result.skill!.tools).toHaveLength(1);
      expect(result.skill!.tools[0].name).toBe('get_weather');
      expect(result.skill!.tools[0].parameters).toHaveLength(2);
      expect(result.skill!.tools[0].parameters[0].required).toBe(true);
    });

    it('should convert Claude MCP format to USF', () => {
      const content = JSON.stringify({
        tools: [
          {
            name: 'search_documents',
            description: 'Search through documents',
            input_schema: {
              type: 'object',
              properties: {
                query: { type: 'string', description: 'Search query' },
                limit: { type: 'integer', description: 'Max results' },
              },
              required: ['query'],
            },
          },
        ],
      });

      const result = converter.convert(content, 'CLAUDE_MCP');

      expect(result.success).toBe(true);
      expect(result.skill!.tools).toHaveLength(1);
      expect(result.skill!.tools[0].name).toBe('search_documents');
    });

    it('should convert Gemini format to USF', () => {
      const content = JSON.stringify({
        functionDeclarations: [
          {
            name: 'calculate',
            description: 'Perform calculation',
            parameters: {
              type: 'OBJECT',
              properties: {
                expression: { type: 'STRING', description: 'Math expression' },
              },
              required: ['expression'],
            },
          },
        ],
      });

      const result = converter.convert(content, 'GEMINI');

      expect(result.success).toBe(true);
      expect(result.skill!.tools).toHaveLength(1);
      expect(result.skill!.tools[0].parameters[0].type).toBe('string');
    });

    it('should auto-detect platform when not provided', () => {
      const content = JSON.stringify({
        tools: [
          {
            name: 'test_tool',
            description: 'Test',
            input_schema: {
              type: 'object',
              properties: {},
            },
          },
        ],
        capabilities: { tools: true },
      });

      const result = converter.convert(content);

      expect(result.success).toBe(true);
      expect(result.warnings.some(w => w.includes('Auto-detected'))).toBe(true);
    });

    it('should return error for empty tools', () => {
      const content = JSON.stringify({
        tools: [],
      });

      const result = converter.convert(content, 'OPENAI_GPT');

      expect(result.success).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });
});

describe('OpenAITranspiler', () => {
  let transpiler: OpenAITranspiler;

  beforeEach(() => {
    transpiler = new OpenAITranspiler();
  });

  it('should transpile USF to OpenAI format', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'OPENAI_GPT',
    });

    expect(result.success).toBe(true);
    expect(result.outputFormat).toBe('json');

    const output = result.output as { tools: Array<{ type: string; function: { name: string } }> };
    expect(output.tools).toHaveLength(2);
    expect(output.tools[0].type).toBe('function');
    expect(output.tools[0].function.name).toBe('get_user');
  });

  it('should include required parameters', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'OPENAI_GPT',
    });

    const output = result.output as { tools: Array<{ function: { parameters: { required?: string[] } } }> };
    expect(output.tools[0].function.parameters.required).toContain('user_id');
  });

  it('should handle enum parameters', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'OPENAI_GPT',
    });

    const output = result.output as { tools: Array<{ function: { parameters: { properties: Record<string, { enum?: string[] }> } } }> };
    const listUsersParams = output.tools[1].function.parameters.properties;
    expect(listUsersParams.status.enum).toEqual(['active', 'inactive', 'pending']);
  });
});

describe('ClaudeMCPTranspiler', () => {
  let transpiler: ClaudeMCPTranspiler;

  beforeEach(() => {
    transpiler = new ClaudeMCPTranspiler();
  });

  it('should transpile USF to MCP format', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'CLAUDE_MCP',
    });

    expect(result.success).toBe(true);

    const output = result.output as { tools: Array<{ name: string; input_schema: unknown }> };
    expect(output.tools).toHaveLength(2);
    expect(output.tools[0].name).toBe('get_user');
    expect(output.tools[0].input_schema).toBeDefined();
  });

  it('should include server info', async () => {
    const skillWithAuthor: USFSkill = {
      ...sampleUSFSkill,
      author: { name: 'Test Author', email: 'test@example.com' },
    };

    const result = await transpiler.transpile(skillWithAuthor, {
      targetPlatform: 'CLAUDE_MCP',
    });

    const output = result.output as { serverInfo?: { author?: unknown } };
    expect(output.serverInfo).toBeDefined();
    expect(output.serverInfo!.author).toBeDefined();
  });
});

describe('GeminiTranspiler', () => {
  let transpiler: GeminiTranspiler;

  beforeEach(() => {
    transpiler = new GeminiTranspiler();
  });

  it('should transpile USF to Gemini format', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'GEMINI',
    });

    expect(result.success).toBe(true);

    const output = result.output as { functionDeclarations: Array<{ name: string; parameters: { type: string } }> };
    expect(output.functionDeclarations).toHaveLength(2);
    expect(output.functionDeclarations[0].parameters.type).toBe('OBJECT');
  });

  it('should convert types to uppercase', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'GEMINI',
    });

    const output = result.output as { functionDeclarations: Array<{ parameters: { properties: Record<string, { type: string }> } }> };
    const props = output.functionDeclarations[0].parameters.properties;
    expect(props.user_id.type).toBe('STRING');
    expect(props.include_email.type).toBe('BOOLEAN');
  });
});

describe('GitHubCopilotTranspiler', () => {
  let transpiler: GitHubCopilotTranspiler;

  beforeEach(() => {
    transpiler = new GitHubCopilotTranspiler();
  });

  it('should transpile USF to GitHub Copilot format', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'GITHUB_COPILOT',
    });

    expect(result.success).toBe(true);

    const output = result.output as { tools: Array<{ type: string; function: { name: string } }>; metadata: unknown };
    expect(output.tools).toHaveLength(2);
    expect(output.tools[0].type).toBe('function');
    expect(output.metadata).toBeDefined();
  });
});

describe('LangChainTranspiler', () => {
  let transpiler: LangChainTranspiler;

  beforeEach(() => {
    transpiler = new LangChainTranspiler();
  });

  it('should transpile USF to LangChain format', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'LANGCHAIN',
    });

    expect(result.success).toBe(true);

    const output = result.output as { tools: Array<{ name: string; args_schema: { title: string } }> };
    expect(output.tools).toHaveLength(2);
    expect(output.tools[0].args_schema).toBeDefined();
    expect(output.tools[0].args_schema.title).toBeDefined();
  });

  it('should use snake_case for names', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'LANGCHAIN',
    });

    const output = result.output as { tools: Array<{ name: string }> };
    expect(output.tools[0].name).toBe('get_user');
    expect(output.tools[1].name).toBe('list_users');
  });
});

describe('SemanticKernelTranspiler', () => {
  let transpiler: SemanticKernelTranspiler;

  beforeEach(() => {
    transpiler = new SemanticKernelTranspiler();
  });

  it('should transpile USF to Semantic Kernel format', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'SEMANTIC_KERNEL',
    });

    expect(result.success).toBe(true);

    const output = result.output as { plugin: { name: string; functions: Array<{ name: string }> } };
    expect(output.plugin).toBeDefined();
    expect(output.plugin.functions).toHaveLength(2);
  });

  it('should use PascalCase for names', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'SEMANTIC_KERNEL',
    });

    const output = result.output as { plugin: { name: string; functions: Array<{ name: string }> } };
    expect(output.plugin.name).toBe('TestSkill');
    expect(output.plugin.functions[0].name).toBe('GetUser');
  });

  it('should convert types to .NET types', async () => {
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'SEMANTIC_KERNEL',
    });

    const output = result.output as { plugin: { functions: Array<{ parameters: Array<{ type: string }> }> } };
    const params = output.plugin.functions[0].parameters;
    expect(params.find(p => p.type === 'string')).toBeDefined();
    expect(params.find(p => p.type === 'bool')).toBeDefined();
  });
});

describe('Transpilation Metadata', () => {
  it('should track transpilation time', async () => {
    const transpiler = new OpenAITranspiler();
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'OPENAI_GPT',
    });

    expect(result.metadata.transpilationTime).toBeGreaterThanOrEqual(0);
  });

  it('should count transpiled tools', async () => {
    const transpiler = new OpenAITranspiler();
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'OPENAI_GPT',
    });

    expect(result.metadata.toolsTranspiled).toBe(2);
    expect(result.metadata.toolsSkipped).toBe(0);
  });

  it('should record features lost', async () => {
    const transpiler = new OpenAITranspiler();
    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: 'OPENAI_GPT',
    });

    // Tags are not supported in OpenAI format
    expect(result.metadata.featuresLost).toContain('tags');
  });
});

describe('Cross-Platform Compatibility', () => {
  const platforms: Platform[] = [
    'OPENAI_GPT',
    'CLAUDE_MCP',
    'GEMINI',
    'GITHUB_COPILOT',
    'LANGCHAIN',
    'SEMANTIC_KERNEL',
  ];

  it.each(platforms)('should successfully transpile to %s', async (platform) => {
    const transpilers: Record<Platform, any> = {
      OPENAI_GPT: new OpenAITranspiler(),
      CLAUDE_MCP: new ClaudeMCPTranspiler(),
      GEMINI: new GeminiTranspiler(),
      GITHUB_COPILOT: new GitHubCopilotTranspiler(),
      LANGCHAIN: new LangChainTranspiler(),
      SEMANTIC_KERNEL: new SemanticKernelTranspiler(),
      SKILLFORGE: null, // Native format, no transpilation needed
    };

    const transpiler = transpilers[platform];
    if (!transpiler) return;

    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: platform,
    });

    expect(result.success).toBe(true);
    expect(result.output).not.toBeNull();
  });

  it.each(platforms)('should preserve tool count when transpiling to %s', async (platform) => {
    const transpilers: Record<Platform, any> = {
      OPENAI_GPT: new OpenAITranspiler(),
      CLAUDE_MCP: new ClaudeMCPTranspiler(),
      GEMINI: new GeminiTranspiler(),
      GITHUB_COPILOT: new GitHubCopilotTranspiler(),
      LANGCHAIN: new LangChainTranspiler(),
      SEMANTIC_KERNEL: new SemanticKernelTranspiler(),
      SKILLFORGE: null,
    };

    const transpiler = transpilers[platform];
    if (!transpiler) return;

    const result = await transpiler.transpile(sampleUSFSkill, {
      targetPlatform: platform,
    });

    expect(result.metadata.toolsTranspiled + result.metadata.toolsSkipped).toBe(
      sampleUSFSkill.tools.length
    );
  });
});
