import {
  USFSkill,
  USFTool,
  USFParameter,
  USFAuthConfig,
  Platform,
} from './types';
import { platformDetector } from './platform-detector';
import { createChildLogger } from '@skillforge/shared/logger';
import { v4 as uuidv4 } from 'uuid';

const logger = createChildLogger('usf-converter');

interface ConversionResult {
  success: boolean;
  skill?: USFSkill;
  errors: string[];
  warnings: string[];
}

/**
 * Converts skills from various platform formats to Universal Skill Format (USF)
 */
export class USFConverter {
  /**
   * Convert a skill from any supported format to USF
   */
  convert(content: string, sourcePlatform?: Platform): ConversionResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    try {
      // Parse content
      const parsed = this.parseContent(content);
      if (!parsed) {
        return { success: false, errors: ['Failed to parse content as JSON or YAML'], warnings };
      }

      // Detect platform if not provided
      let platform = sourcePlatform;
      if (!platform) {
        const detection = platformDetector.detectFromObject(parsed);
        if (!detection) {
          return { success: false, errors: ['Could not detect source platform'], warnings };
        }
        platform = detection.platform;
        warnings.push(`Auto-detected platform: ${platform} (confidence: ${detection.confidence}%)`);
      }

      // Convert based on platform
      const skill = this.convertFromPlatform(parsed, platform, errors, warnings);

      if (!skill) {
        return { success: false, errors, warnings };
      }

      return { success: true, skill, errors, warnings };
    } catch (error) {
      logger.error({ error }, 'Conversion failed');
      return {
        success: false,
        errors: [`Conversion failed: ${error instanceof Error ? error.message : 'Unknown error'}`],
        warnings,
      };
    }
  }

  private parseContent(content: string): Record<string, unknown> | null {
    try {
      return JSON.parse(content);
    } catch {
      // Not JSON
    }

    try {
      const yaml = require('yaml');
      return yaml.parse(content);
    } catch {
      // Not YAML
    }

    return null;
  }

  private convertFromPlatform(
    obj: Record<string, unknown>,
    platform: Platform,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    switch (platform) {
      case 'SKILLFORGE':
        return this.convertFromSkillForge(obj, errors, warnings);
      case 'OPENAI_GPT':
        return this.convertFromOpenAI(obj, errors, warnings);
      case 'CLAUDE_MCP':
        return this.convertFromClaudeMCP(obj, errors, warnings);
      case 'GITHUB_COPILOT':
        return this.convertFromGitHubCopilot(obj, errors, warnings);
      case 'GEMINI':
        return this.convertFromGemini(obj, errors, warnings);
      case 'LANGCHAIN':
        return this.convertFromLangChain(obj, errors, warnings);
      case 'SEMANTIC_KERNEL':
        return this.convertFromSemanticKernel(obj, errors, warnings);
      default:
        errors.push(`Unsupported platform: ${platform}`);
        return null;
    }
  }

  private convertFromSkillForge(
    obj: Record<string, unknown>,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    // If already in USF format
    if (obj.usfVersion) {
      return obj as unknown as USFSkill;
    }

    const manifest = (obj.manifest || obj.skillforge || obj) as Record<string, unknown>;

    const tools: USFTool[] = [];
    const rawTools = (manifest.tools || []) as Array<Record<string, unknown>>;

    for (const rawTool of rawTools) {
      const tool = this.convertSkillForgeTool(rawTool, warnings);
      if (tool) {
        tools.push(tool);
      }
    }

    if (tools.length === 0) {
      errors.push('No tools found in SkillForge manifest');
      return null;
    }

    return {
      usfVersion: '1.0.0',
      id: (manifest.id as string) || uuidv4(),
      name: (manifest.name as string) || 'Unknown Skill',
      version: (manifest.version as string) || '1.0.0',
      description: (manifest.description as string) || '',
      sourcePlatform: 'SKILLFORGE',
      sourceVersion: (manifest.version as string) || '1.0.0',
      tools,
      author: manifest.author as USFSkill['author'],
      keywords: manifest.keywords as string[],
      license: manifest.license as string,
      repository: manifest.repository as string,
      authentication: this.convertAuth(manifest.auth as Record<string, unknown>),
      runtime: manifest.runtime as USFSkill['runtime'],
      envVars: manifest.envVars as USFSkill['envVars'],
      extensions: { skillforge: manifest },
    };
  }

  private convertSkillForgeTool(
    rawTool: Record<string, unknown>,
    warnings: string[]
  ): USFTool | null {
    const name = rawTool.name as string;
    if (!name) {
      warnings.push('Tool without name skipped');
      return null;
    }

    const parameters: USFParameter[] = [];
    const rawParams = (rawTool.parameters || rawTool.inputs || []) as Array<Record<string, unknown>>;

    for (const rawParam of rawParams) {
      const param = this.convertParameter(rawParam);
      if (param) {
        parameters.push(param);
      }
    }

    return {
      name,
      displayName: rawTool.displayName as string,
      description: (rawTool.description as string) || '',
      parameters,
      returns: {
        type: 'any',
        description: (rawTool.returnDescription as string) || 'Tool result',
      },
      tags: rawTool.tags as string[],
      examples: rawTool.examples as USFTool['examples'],
    };
  }

  private convertFromOpenAI(
    obj: Record<string, unknown>,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    const tools: USFTool[] = [];

    // Handle OpenAI function calling format
    const rawTools = (obj.tools || obj.functions || []) as Array<Record<string, unknown>>;

    for (const rawTool of rawTools) {
      const tool = this.convertOpenAITool(rawTool, warnings);
      if (tool) {
        tools.push(tool);
      }
    }

    if (tools.length === 0) {
      errors.push('No tools found in OpenAI format');
      return null;
    }

    return {
      usfVersion: '1.0.0',
      id: uuidv4(),
      name: (obj.name as string) || 'Imported OpenAI Functions',
      version: '1.0.0',
      description: (obj.description as string) || 'Imported from OpenAI format',
      sourcePlatform: 'OPENAI_GPT',
      sourceVersion: (obj.openapi as string) || '1.0.0',
      tools,
      extensions: { openai: obj },
    };
  }

  private convertOpenAITool(
    rawTool: Record<string, unknown>,
    warnings: string[]
  ): USFTool | null {
    // Handle nested function structure
    const fn = (rawTool.function || rawTool) as Record<string, unknown>;
    const name = fn.name as string;

    if (!name) {
      warnings.push('OpenAI tool without name skipped');
      return null;
    }

    const parameters: USFParameter[] = [];
    const params = fn.parameters as Record<string, unknown>;

    if (params && params.properties) {
      const props = params.properties as Record<string, Record<string, unknown>>;
      const required = (params.required || []) as string[];

      for (const [propName, propDef] of Object.entries(props)) {
        parameters.push({
          name: propName,
          type: this.normalizeType(propDef.type as string),
          description: (propDef.description as string) || '',
          required: required.includes(propName),
          default: propDef.default,
          enum: propDef.enum as unknown[],
        });
      }
    }

    return {
      name,
      description: (fn.description as string) || '',
      parameters,
      returns: { type: 'any', description: 'Function result' },
    };
  }

  private convertFromClaudeMCP(
    obj: Record<string, unknown>,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    const tools: USFTool[] = [];

    const rawTools = (obj.tools || []) as Array<Record<string, unknown>>;

    for (const rawTool of rawTools) {
      const tool = this.convertMCPTool(rawTool, warnings);
      if (tool) {
        tools.push(tool);
      }
    }

    if (tools.length === 0) {
      errors.push('No tools found in MCP format');
      return null;
    }

    const serverInfo = obj.serverInfo as Record<string, unknown>;

    return {
      usfVersion: '1.0.0',
      id: uuidv4(),
      name: (serverInfo?.name as string) || 'Imported MCP Server',
      version: (serverInfo?.version as string) || '1.0.0',
      description: (serverInfo?.description as string) || 'Imported from Claude MCP format',
      sourcePlatform: 'CLAUDE_MCP',
      sourceVersion: (obj.mcpVersion as string) || '1.0.0',
      tools,
      author: serverInfo?.author as USFSkill['author'],
      extensions: { mcp: obj },
    };
  }

  private convertMCPTool(
    rawTool: Record<string, unknown>,
    warnings: string[]
  ): USFTool | null {
    const name = rawTool.name as string;

    if (!name) {
      warnings.push('MCP tool without name skipped');
      return null;
    }

    const parameters: USFParameter[] = [];
    const inputSchema = rawTool.input_schema as Record<string, unknown>;

    if (inputSchema && inputSchema.properties) {
      const props = inputSchema.properties as Record<string, Record<string, unknown>>;
      const required = (inputSchema.required || []) as string[];

      for (const [propName, propDef] of Object.entries(props)) {
        parameters.push({
          name: propName,
          type: this.normalizeType(propDef.type as string),
          description: (propDef.description as string) || '',
          required: required.includes(propName),
          default: propDef.default,
          enum: propDef.enum as unknown[],
        });
      }
    }

    return {
      name,
      description: (rawTool.description as string) || '',
      parameters,
      returns: { type: 'any', description: 'Tool result' },
    };
  }

  private convertFromGitHubCopilot(
    obj: Record<string, unknown>,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    // GitHub Copilot uses similar format to OpenAI
    return this.convertFromOpenAI(obj, errors, warnings);
  }

  private convertFromGemini(
    obj: Record<string, unknown>,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    const tools: USFTool[] = [];

    const declarations = (obj.functionDeclarations || obj.function_declarations || []) as Array<Record<string, unknown>>;

    for (const decl of declarations) {
      const tool = this.convertGeminiDeclaration(decl, warnings);
      if (tool) {
        tools.push(tool);
      }
    }

    if (tools.length === 0) {
      errors.push('No function declarations found in Gemini format');
      return null;
    }

    return {
      usfVersion: '1.0.0',
      id: uuidv4(),
      name: (obj.name as string) || 'Imported Gemini Functions',
      version: '1.0.0',
      description: (obj.description as string) || 'Imported from Gemini format',
      sourcePlatform: 'GEMINI',
      sourceVersion: '1.0.0',
      tools,
      extensions: { gemini: obj },
    };
  }

  private convertGeminiDeclaration(
    decl: Record<string, unknown>,
    warnings: string[]
  ): USFTool | null {
    const name = decl.name as string;

    if (!name) {
      warnings.push('Gemini declaration without name skipped');
      return null;
    }

    const parameters: USFParameter[] = [];
    const params = decl.parameters as Record<string, unknown>;

    if (params && params.properties) {
      const props = params.properties as Record<string, Record<string, unknown>>;
      const required = (params.required || []) as string[];

      for (const [propName, propDef] of Object.entries(props)) {
        parameters.push({
          name: propName,
          type: this.normalizeGeminiType(propDef.type as string),
          description: (propDef.description as string) || '',
          required: required.includes(propName),
          enum: propDef.enum as unknown[],
        });
      }
    }

    return {
      name,
      description: (decl.description as string) || '',
      parameters,
      returns: { type: 'any', description: 'Function result' },
    };
  }

  private convertFromLangChain(
    obj: Record<string, unknown>,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    const tools: USFTool[] = [];

    // Handle single tool or array
    const rawTools = Array.isArray(obj.tools) ? obj.tools : [obj];

    for (const rawTool of rawTools) {
      const tool = this.convertLangChainTool(rawTool as Record<string, unknown>, warnings);
      if (tool) {
        tools.push(tool);
      }
    }

    if (tools.length === 0) {
      errors.push('No tools found in LangChain format');
      return null;
    }

    return {
      usfVersion: '1.0.0',
      id: uuidv4(),
      name: 'Imported LangChain Tools',
      version: '1.0.0',
      description: 'Imported from LangChain format',
      sourcePlatform: 'LANGCHAIN',
      sourceVersion: '1.0.0',
      tools,
      extensions: { langchain: obj },
    };
  }

  private convertLangChainTool(
    rawTool: Record<string, unknown>,
    warnings: string[]
  ): USFTool | null {
    const name = rawTool.name as string;

    if (!name) {
      warnings.push('LangChain tool without name skipped');
      return null;
    }

    const parameters: USFParameter[] = [];
    const argsSchema = rawTool.args_schema as Record<string, unknown>;

    if (argsSchema && argsSchema.properties) {
      const props = argsSchema.properties as Record<string, Record<string, unknown>>;
      const required = (argsSchema.required || []) as string[];

      for (const [propName, propDef] of Object.entries(props)) {
        parameters.push({
          name: propName,
          type: this.normalizeType(propDef.type as string),
          description: (propDef.description as string) || '',
          required: required.includes(propName),
          default: propDef.default,
        });
      }
    }

    return {
      name,
      description: (rawTool.description as string) || '',
      parameters,
      returns: { type: 'any', description: 'Tool result' },
    };
  }

  private convertFromSemanticKernel(
    obj: Record<string, unknown>,
    errors: string[],
    warnings: string[]
  ): USFSkill | null {
    const tools: USFTool[] = [];

    const plugin = (obj.plugin || obj) as Record<string, unknown>;
    const functions = (plugin.functions || obj.functions || []) as Array<Record<string, unknown>>;

    for (const fn of functions) {
      const tool = this.convertSemanticKernelFunction(fn, warnings);
      if (tool) {
        tools.push(tool);
      }
    }

    if (tools.length === 0) {
      errors.push('No functions found in Semantic Kernel format');
      return null;
    }

    return {
      usfVersion: '1.0.0',
      id: uuidv4(),
      name: (plugin.name as string) || 'Imported Semantic Kernel Plugin',
      version: '1.0.0',
      description: (plugin.description as string) || 'Imported from Semantic Kernel format',
      sourcePlatform: 'SEMANTIC_KERNEL',
      sourceVersion: '1.0.0',
      tools,
      extensions: { semanticKernel: obj },
    };
  }

  private convertSemanticKernelFunction(
    fn: Record<string, unknown>,
    warnings: string[]
  ): USFTool | null {
    const name = (fn.name || fn.functionName) as string;

    if (!name) {
      warnings.push('Semantic Kernel function without name skipped');
      return null;
    }

    const parameters: USFParameter[] = [];
    const rawParams = (fn.parameters || []) as Array<Record<string, unknown>>;

    for (const rawParam of rawParams) {
      parameters.push({
        name: rawParam.name as string,
        type: this.normalizeSemanticKernelType(rawParam.type as string),
        description: (rawParam.description as string) || '',
        required: rawParam.isRequired as boolean,
        default: rawParam.defaultValue,
      });
    }

    const returnParam = fn.returnParameter as Record<string, unknown>;

    return {
      name: this.toSnakeCase(name),
      displayName: name,
      description: (fn.description as string) || '',
      parameters,
      returns: {
        type: returnParam ? this.normalizeSemanticKernelType(returnParam.type as string) : 'any',
        description: (returnParam?.description as string) || 'Function result',
      },
    };
  }

  private convertParameter(rawParam: Record<string, unknown>): USFParameter | null {
    const name = rawParam.name as string;
    if (!name) return null;

    return {
      name,
      type: this.normalizeType(rawParam.type as string),
      description: (rawParam.description as string) || '',
      required: (rawParam.required as boolean) ?? false,
      default: rawParam.default,
      enum: rawParam.enum as unknown[],
      format: rawParam.format as string,
      pattern: rawParam.pattern as string,
      minimum: rawParam.minimum as number,
      maximum: rawParam.maximum as number,
      minLength: rawParam.minLength as number,
      maxLength: rawParam.maxLength as number,
    };
  }

  private convertAuth(auth: Record<string, unknown> | undefined): USFAuthConfig | undefined {
    if (!auth) return undefined;

    return {
      type: (auth.type as USFAuthConfig['type']) || 'none',
      location: auth.location as USFAuthConfig['location'],
      name: auth.name as string,
      scheme: auth.scheme as string,
      oauth2: auth.oauth2 as USFAuthConfig['oauth2'],
    };
  }

  private normalizeType(type: string): USFParameter['type'] {
    if (!type) return 'any';

    const normalized = type.toLowerCase();
    const mapping: Record<string, USFParameter['type']> = {
      string: 'string',
      str: 'string',
      text: 'string',
      number: 'number',
      float: 'number',
      double: 'number',
      integer: 'integer',
      int: 'integer',
      boolean: 'boolean',
      bool: 'boolean',
      array: 'array',
      list: 'array',
      object: 'object',
      dict: 'object',
      null: 'null',
      none: 'null',
      any: 'any',
    };

    return mapping[normalized] || 'any';
  }

  private normalizeGeminiType(type: string): USFParameter['type'] {
    if (!type) return 'any';

    const mapping: Record<string, USFParameter['type']> = {
      STRING: 'string',
      NUMBER: 'number',
      INTEGER: 'integer',
      BOOLEAN: 'boolean',
      ARRAY: 'array',
      OBJECT: 'object',
    };

    return mapping[type.toUpperCase()] || 'any';
  }

  private normalizeSemanticKernelType(type: string): USFParameter['type'] {
    if (!type) return 'any';

    const mapping: Record<string, USFParameter['type']> = {
      string: 'string',
      int: 'integer',
      double: 'number',
      bool: 'boolean',
      'List<object>': 'array',
      object: 'object',
    };

    return mapping[type] || 'any';
  }

  private toSnakeCase(name: string): string {
    return name
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }
}

export const usfConverter = new USFConverter();
