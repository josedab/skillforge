import { BaseTranspiler } from './base-transpiler';
import {
  USFSkill,
  USFTool,
  Platform,
  TranspilationOptions,
  OpenAIFunction,
} from '../types';

/**
 * Transpiler for OpenAI GPT Actions / Function Calling format
 */
export class OpenAITranspiler extends BaseTranspiler {
  readonly targetPlatform: Platform = 'OPENAI_GPT';
  readonly outputFormat = 'json' as const;

  protected async doTranspile(
    skill: USFSkill,
    options: TranspilationOptions
  ): Promise<{ tools: Array<{ type: 'function'; function: OpenAIFunction }> }> {
    const tools: Array<{ type: 'function'; function: OpenAIFunction }> = [];

    for (const tool of skill.tools) {
      try {
        const openaiFunction = this.transpileTool(tool, options);
        tools.push({
          type: 'function',
          function: openaiFunction,
        });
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

    return { tools };
  }

  private transpileTool(tool: USFTool, options: TranspilationOptions): OpenAIFunction {
    const { properties, required } = this.toJsonSchemaProperties(tool.parameters);

    // OpenAI has a 1024 character limit for descriptions
    const description = this.truncateDescription(tool.description, 1024);

    // Sanitize name - OpenAI requires ^[a-zA-Z0-9_-]{1,64}$
    const name = this.sanitizeOpenAIName(tool.name);

    if (name !== tool.name) {
      this.addWarning(
        'NAME_MODIFIED',
        `Tool name changed from "${tool.name}" to "${name}" for OpenAI compatibility`,
        'info',
        `tools.${tool.name}`
      );
    }

    // Check for unsupported features
    if (tool.deprecated) {
      this.recordFeatureLost('deprecated marker');
      this.addWarning(
        'FEATURE_LOST',
        'Deprecated marker not supported in OpenAI format',
        'info',
        `tools.${tool.name}`
      );
    }

    if (tool.examples && !options.includeExamples) {
      this.recordFeatureLost('examples');
    }

    return {
      name,
      description,
      parameters: {
        type: 'object',
        properties: this.convertProperties(properties),
        required: required.length > 0 ? required : undefined,
      },
    };
  }

  private sanitizeOpenAIName(name: string): string {
    // OpenAI function names: ^[a-zA-Z0-9_-]{1,64}$
    let sanitized = name
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');

    // Ensure it starts with a letter or number
    if (!/^[a-zA-Z0-9]/.test(sanitized)) {
      sanitized = 'fn_' + sanitized;
    }

    // Truncate to 64 characters
    if (sanitized.length > 64) {
      sanitized = sanitized.substring(0, 64);
    }

    return sanitized;
  }

  private convertProperties(
    properties: Record<string, unknown>
  ): Record<string, { type: string; description: string; enum?: unknown[]; items?: Record<string, unknown>; default?: unknown }> {
    const result: Record<string, { type: string; description: string; enum?: unknown[]; items?: Record<string, unknown>; default?: unknown }> = {};

    for (const [key, value] of Object.entries(properties)) {
      const prop = value as Record<string, unknown>;
      result[key] = {
        type: prop.type as string,
        description: (prop.description as string) || '',
      };

      if (prop.enum) {
        result[key].enum = prop.enum as unknown[];
      }

      if (prop.items) {
        result[key].items = prop.items as Record<string, unknown>;
      }

      if (prop.default !== undefined) {
        result[key].default = prop.default;
      }
    }

    return result;
  }
}

export const openaiTranspiler = new OpenAITranspiler();
