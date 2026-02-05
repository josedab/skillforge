import { Platform } from './types';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('platform-detector');

interface DetectionResult {
  platform: Platform;
  confidence: number; // 0-100
  version?: string;
  indicators: string[];
}

/**
 * Detects the source platform of a skill definition
 */
export class PlatformDetector {
  /**
   * Detect platform from content string
   */
  detect(content: string): DetectionResult | null {
    try {
      const parsed = this.parseContent(content);
      if (!parsed) {
        return null;
      }

      return this.detectFromObject(parsed);
    } catch (error) {
      logger.error({ error }, 'Failed to detect platform');
      return null;
    }
  }

  /**
   * Detect platform from parsed object
   */
  detectFromObject(obj: Record<string, unknown>): DetectionResult | null {
    const detectors: Array<() => DetectionResult | null> = [
      () => this.detectSkillForge(obj),
      () => this.detectOpenAI(obj),
      () => this.detectClaudeMCP(obj),
      () => this.detectGitHubCopilot(obj),
      () => this.detectGemini(obj),
      () => this.detectLangChain(obj),
      () => this.detectSemanticKernel(obj),
    ];

    let bestMatch: DetectionResult | null = null;

    for (const detector of detectors) {
      const result = detector();
      if (result && (!bestMatch || result.confidence > bestMatch.confidence)) {
        bestMatch = result;
      }
    }

    if (bestMatch) {
      logger.info(
        { platform: bestMatch.platform, confidence: bestMatch.confidence },
        'Platform detected'
      );
    }

    return bestMatch;
  }

  private parseContent(content: string): Record<string, unknown> | null {
    // Try JSON first
    try {
      return JSON.parse(content);
    } catch {
      // Not JSON
    }

    // Try YAML
    try {
      const yaml = require('yaml');
      return yaml.parse(content);
    } catch {
      // Not YAML
    }

    return null;
  }

  private detectSkillForge(obj: Record<string, unknown>): DetectionResult | null {
    const indicators: string[] = [];
    let confidence = 0;

    // Check for skillforge.yaml structure
    if (obj.skillforge || obj.manifest) {
      indicators.push('skillforge/manifest key present');
      confidence += 40;
    }

    if (obj.usfVersion) {
      indicators.push('usfVersion field present');
      confidence += 30;
    }

    if (obj.sourcePlatform === 'SKILLFORGE') {
      indicators.push('sourcePlatform is SKILLFORGE');
      confidence += 30;
    }

    // Check for SkillForge-specific tool structure
    const tools = obj.tools as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(tools) && tools.length > 0) {
      const tool = tools[0];
      if (tool.handler || tool.implementation) {
        indicators.push('SkillForge tool structure detected');
        confidence += 20;
      }
    }

    if (obj.runtime && typeof obj.runtime === 'object') {
      const runtime = obj.runtime as Record<string, unknown>;
      if (runtime.handler || runtime.entry) {
        indicators.push('SkillForge runtime config detected');
        confidence += 10;
      }
    }

    if (confidence === 0) return null;

    return {
      platform: 'SKILLFORGE',
      confidence: Math.min(confidence, 100),
      version: typeof obj.version === 'string' ? obj.version : undefined,
      indicators,
    };
  }

  private detectOpenAI(obj: Record<string, unknown>): DetectionResult | null {
    const indicators: string[] = [];
    let confidence = 0;

    // OpenAPI spec for GPT Actions
    if (obj.openapi) {
      indicators.push('OpenAPI specification detected');
      confidence += 50;

      if (typeof obj.openapi === 'string' && obj.openapi.startsWith('3.')) {
        indicators.push('OpenAPI 3.x version');
        confidence += 10;
      }
    }

    // GPT function calling format
    if (Array.isArray(obj.functions) || Array.isArray(obj.tools)) {
      const items = (obj.functions || obj.tools) as Array<Record<string, unknown>>;
      if (items.length > 0) {
        const item = items[0];

        // Check for OpenAI function structure
        if (item.type === 'function' && item.function) {
          indicators.push('OpenAI function calling format');
          confidence += 60;
        }

        // Check parameters structure
        if (item.parameters && typeof item.parameters === 'object') {
          const params = item.parameters as Record<string, unknown>;
          if (params.type === 'object' && params.properties) {
            indicators.push('JSON Schema parameters format');
            confidence += 20;
          }
        }
      }
    }

    // GPT configuration
    if (obj.model && typeof obj.model === 'string') {
      if (obj.model.includes('gpt')) {
        indicators.push('GPT model specified');
        confidence += 20;
      }
    }

    if (confidence === 0) return null;

    return {
      platform: 'OPENAI_GPT',
      confidence: Math.min(confidence, 100),
      version: typeof obj.openapi === 'string' ? obj.openapi : undefined,
      indicators,
    };
  }

  private detectClaudeMCP(obj: Record<string, unknown>): DetectionResult | null {
    const indicators: string[] = [];
    let confidence = 0;

    // MCP-specific keys
    if (obj.mcpVersion || obj.mcp_version) {
      indicators.push('MCP version field present');
      confidence += 50;
    }

    // Check for MCP tool structure
    const tools = (obj.tools || obj.resources) as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(tools) && tools.length > 0) {
      const tool = tools[0];

      // MCP uses input_schema instead of parameters
      if (tool.input_schema) {
        indicators.push('MCP input_schema format detected');
        confidence += 40;
      }

      // MCP tool names often use specific patterns
      if (typeof tool.name === 'string' && tool.name.includes('_')) {
        indicators.push('MCP naming convention detected');
        confidence += 10;
      }
    }

    // Server configuration
    if (obj.server || obj.serverInfo) {
      indicators.push('MCP server configuration present');
      confidence += 20;
    }

    // Protocol capabilities
    if (obj.capabilities && typeof obj.capabilities === 'object') {
      const caps = obj.capabilities as Record<string, unknown>;
      if (caps.tools || caps.resources || caps.prompts) {
        indicators.push('MCP capabilities detected');
        confidence += 30;
      }
    }

    if (confidence === 0) return null;

    return {
      platform: 'CLAUDE_MCP',
      confidence: Math.min(confidence, 100),
      version: typeof obj.mcpVersion === 'string' ? obj.mcpVersion : undefined,
      indicators,
    };
  }

  private detectGitHubCopilot(obj: Record<string, unknown>): DetectionResult | null {
    const indicators: string[] = [];
    let confidence = 0;

    // GitHub Copilot extension manifest
    if (obj.copilot || obj.copilotExtension) {
      indicators.push('Copilot extension manifest detected');
      confidence += 50;
    }

    // Check for GitHub-specific tool structure
    const tools = obj.tools as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(tools) && tools.length > 0) {
      const tool = tools[0];

      // GitHub uses type: 'function' with nested function object
      if (tool.type === 'function' && tool.function) {
        const fn = tool.function as Record<string, unknown>;
        if (fn.name && fn.description && fn.parameters) {
          indicators.push('GitHub Copilot tool structure');
          confidence += 40;
        }
      }
    }

    // GitHub-specific auth
    if (obj.auth && typeof obj.auth === 'object') {
      const auth = obj.auth as Record<string, unknown>;
      if (auth.type === 'github_app' || auth.type === 'github_oauth') {
        indicators.push('GitHub authentication configured');
        confidence += 30;
      }
    }

    // Extension configuration
    if (obj.permissions || obj.scopes) {
      indicators.push('GitHub permissions/scopes present');
      confidence += 10;
    }

    if (confidence === 0) return null;

    return {
      platform: 'GITHUB_COPILOT',
      confidence: Math.min(confidence, 100),
      indicators,
    };
  }

  private detectGemini(obj: Record<string, unknown>): DetectionResult | null {
    const indicators: string[] = [];
    let confidence = 0;

    // Gemini function declarations
    if (obj.functionDeclarations || obj.function_declarations) {
      indicators.push('Gemini functionDeclarations present');
      confidence += 50;
    }

    // Check for Gemini-style parameters
    const declarations = (obj.functionDeclarations || obj.function_declarations || obj.tools) as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(declarations) && declarations.length > 0) {
      const decl = declarations[0];

      if (decl.parameters && typeof decl.parameters === 'object') {
        const params = decl.parameters as Record<string, unknown>;

        // Gemini uses uppercase type names
        if (params.type === 'OBJECT' || params.type === 'STRING') {
          indicators.push('Gemini uppercase type convention');
          confidence += 40;
        }
      }
    }

    // Gemini-specific model config
    if (obj.model && typeof obj.model === 'string') {
      if (obj.model.includes('gemini')) {
        indicators.push('Gemini model specified');
        confidence += 30;
      }
    }

    // Generation config
    if (obj.generationConfig || obj.generation_config) {
      indicators.push('Gemini generation config present');
      confidence += 10;
    }

    if (confidence === 0) return null;

    return {
      platform: 'GEMINI',
      confidence: Math.min(confidence, 100),
      indicators,
    };
  }

  private detectLangChain(obj: Record<string, unknown>): DetectionResult | null {
    const indicators: string[] = [];
    let confidence = 0;

    // LangChain tool class structure
    if (obj._type === 'tool' || obj.lc_serializable) {
      indicators.push('LangChain serialization format');
      confidence += 50;
    }

    // LangChain-specific keys
    if (obj.name && obj.description && obj.args_schema) {
      indicators.push('LangChain tool structure detected');
      confidence += 40;
    }

    // Check for Pydantic-style schema
    if (obj.args_schema && typeof obj.args_schema === 'object') {
      const schema = obj.args_schema as Record<string, unknown>;
      if (schema.title && schema.type === 'object' && schema.properties) {
        indicators.push('Pydantic args schema detected');
        confidence += 20;
      }
    }

    // LangChain chain configuration
    if (obj.chain || obj.agent || obj.llm_chain) {
      indicators.push('LangChain chain configuration');
      confidence += 20;
    }

    if (confidence === 0) return null;

    return {
      platform: 'LANGCHAIN',
      confidence: Math.min(confidence, 100),
      indicators,
    };
  }

  private detectSemanticKernel(obj: Record<string, unknown>): DetectionResult | null {
    const indicators: string[] = [];
    let confidence = 0;

    // Semantic Kernel plugin structure
    if (obj.skill || obj.plugin || obj.kernelFunction) {
      indicators.push('Semantic Kernel structure detected');
      confidence += 40;
    }

    // SK-specific metadata
    if (obj.skillName || obj.pluginName) {
      indicators.push('Semantic Kernel naming convention');
      confidence += 30;
    }

    // Check for SK function configuration
    const functions = (obj.functions || obj.nativeFunctions) as Array<Record<string, unknown>> | undefined;
    if (Array.isArray(functions) && functions.length > 0) {
      const fn = functions[0];

      if (fn.skillName || fn.pluginName || fn.functionName) {
        indicators.push('Semantic Kernel function structure');
        confidence += 30;
      }

      // SK parameter annotations
      if (fn.parameters && Array.isArray(fn.parameters)) {
        const params = fn.parameters as Array<Record<string, unknown>>;
        if (params.length > 0 && params[0].SKParameter) {
          indicators.push('SK parameter annotations');
          confidence += 20;
        }
      }
    }

    // Semantic memory configuration
    if (obj.memory || obj.semanticMemory) {
      indicators.push('Semantic memory configuration');
      confidence += 10;
    }

    if (confidence === 0) return null;

    return {
      platform: 'SEMANTIC_KERNEL',
      confidence: Math.min(confidence, 100),
      indicators,
    };
  }
}

export const platformDetector = new PlatformDetector();
