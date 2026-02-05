import { BaseTranspiler } from './base-transpiler';
import {
  USFSkill,
  USFTool,
  USFParameter,
  Platform,
  TranspilationOptions,
} from '../types';

interface LangChainTool {
  name: string;
  description: string;
  args_schema: {
    title: string;
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
  return_direct?: boolean;
  verbose?: boolean;
}

/**
 * Transpiler for LangChain Tools format
 */
export class LangChainTranspiler extends BaseTranspiler {
  readonly targetPlatform: Platform = 'LANGCHAIN';
  readonly outputFormat = 'json' as const;

  protected async doTranspile(
    skill: USFSkill,
    options: TranspilationOptions
  ): Promise<{ tools: LangChainTool[]; metadata: Record<string, unknown> }> {
    const tools: LangChainTool[] = [];

    for (const tool of skill.tools) {
      try {
        const langchainTool = this.transpileTool(tool, options);
        tools.push(langchainTool);
      } catch (error) {
        this.toolsSkipped++;
        this.addWarning(
          'TOOL_SKIPPED',
          `Tool ${tool.name} could not be transpiled: ${error instanceof Error ? error.message : 'Unknown error'}`,
          'warning',
          `tools.${tool.name}`
        );
      }
    }

    const metadata: Record<string, unknown> = {
      source_skill: skill.name,
      source_version: skill.version,
      source_platform: skill.sourcePlatform,
    };

    return { tools, metadata };
  }

  private transpileTool(tool: USFTool, options: TranspilationOptions): LangChainTool {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const param of tool.parameters) {
      properties[param.name] = this.convertParameter(param);
      if (param.required) {
        required.push(param.name);
      }
    }

    // LangChain prefers snake_case for tool names
    const name = this.sanitizeLangChainName(tool.name);

    if (name !== tool.name) {
      this.addWarning(
        'NAME_MODIFIED',
        `Tool name changed from "${tool.name}" to "${name}" for LangChain compatibility`,
        'info',
        `tools.${tool.name}`
      );
    }

    const result: LangChainTool = {
      name,
      description: tool.description,
      args_schema: {
        title: this.toTitleCase(name),
        type: 'object',
        properties,
      },
    };

    if (required.length > 0) {
      result.args_schema.required = required;
    }

    // Check for unsupported features
    if (tool.tags) {
      this.recordFeatureLost('tags');
    }

    if (tool.deprecated) {
      this.recordFeatureLost('deprecated marker');
    }

    return result;
  }

  private sanitizeLangChainName(name: string): string {
    // LangChain prefers snake_case
    return name
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }

  private toTitleCase(name: string): string {
    return name
      .split('_')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join('');
  }

  private convertParameter(param: USFParameter): Record<string, unknown> {
    const result: Record<string, unknown> = {
      title: this.toTitleCase(param.name),
      type: this.toPydanticType(param.type),
      description: param.description,
    };

    if (param.default !== undefined) {
      result.default = param.default;
    }

    if (param.enum) {
      result.enum = param.enum;
    }

    if (param.type === 'array' && param.items) {
      result.items = this.convertParameter(param.items);
    }

    if (param.type === 'object' && param.properties) {
      const nestedProps: Record<string, unknown> = {};
      for (const [key, nestedParam] of Object.entries(param.properties)) {
        nestedProps[key] = this.convertParameter(nestedParam);
      }
      result.properties = nestedProps;
    }

    // Pydantic-specific constraints
    if (param.minLength !== undefined) {
      result.min_length = param.minLength;
    }

    if (param.maxLength !== undefined) {
      result.max_length = param.maxLength;
    }

    if (param.minimum !== undefined) {
      result.ge = param.minimum; // greater than or equal
    }

    if (param.maximum !== undefined) {
      result.le = param.maximum; // less than or equal
    }

    if (param.pattern) {
      result.pattern = param.pattern;
    }

    return result;
  }

  private toPydanticType(type: USFParameter['type']): string {
    // Pydantic uses Python type names
    const mapping: Record<string, string> = {
      string: 'string',
      number: 'number',
      integer: 'integer',
      boolean: 'boolean',
      array: 'array',
      object: 'object',
      null: 'null',
      any: 'object',
    };
    return mapping[type] || 'string';
  }
}

export const langchainTranspiler = new LangChainTranspiler();
