import { BaseTranspiler } from './base-transpiler';
import {
  USFSkill,
  USFTool,
  USFParameter,
  Platform,
  TranspilationOptions,
  GeminiFunctionDeclaration,
} from '../types';

/**
 * Transpiler for Google Gemini Function Declarations format
 */
export class GeminiTranspiler extends BaseTranspiler {
  readonly targetPlatform: Platform = 'GEMINI';
  readonly outputFormat = 'json' as const;

  protected async doTranspile(
    skill: USFSkill,
    options: TranspilationOptions
  ): Promise<{ functionDeclarations: GeminiFunctionDeclaration[] }> {
    const functionDeclarations: GeminiFunctionDeclaration[] = [];

    for (const tool of skill.tools) {
      try {
        const declaration = this.transpileTool(tool, options);
        functionDeclarations.push(declaration);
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

    return { functionDeclarations };
  }

  private transpileTool(tool: USFTool, options: TranspilationOptions): GeminiFunctionDeclaration {
    const properties: Record<string, { type: string; description: string; enum?: string[]; items?: Record<string, unknown> }> = {};
    const required: string[] = [];

    for (const param of tool.parameters) {
      properties[param.name] = this.convertParameter(param);
      if (param.required) {
        required.push(param.name);
      }
    }

    // Sanitize name for Gemini (camelCase or snake_case)
    const name = this.sanitizeGeminiName(tool.name);

    if (name !== tool.name) {
      this.addWarning(
        'NAME_MODIFIED',
        `Tool name changed from "${tool.name}" to "${name}" for Gemini compatibility`,
        'info',
        `tools.${tool.name}`
      );
    }

    // Check for unsupported features
    if (tool.examples) {
      this.recordFeatureLost('examples');
      this.addWarning(
        'FEATURE_LOST',
        'Examples are not supported in Gemini format',
        'info',
        `tools.${tool.name}.examples`
      );
    }

    if (tool.deprecated) {
      this.recordFeatureLost('deprecated marker');
    }

    return {
      name,
      description: tool.description,
      parameters: {
        type: 'OBJECT',
        properties,
        required: required.length > 0 ? required : undefined,
      },
    };
  }

  private sanitizeGeminiName(name: string): string {
    // Gemini accepts camelCase or snake_case
    // Preserve original style if valid, otherwise convert to snake_case
    if (/^[a-zA-Z][a-zA-Z0-9_]*$/.test(name)) {
      return name;
    }

    return name
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }

  private convertParameter(
    param: USFParameter
  ): { type: string; description: string; enum?: string[]; items?: Record<string, unknown> } {
    const result: { type: string; description: string; enum?: string[]; items?: Record<string, unknown> } = {
      type: this.toGeminiType(param.type),
      description: param.description,
    };

    // Gemini only supports string enums
    if (param.enum) {
      const stringEnums = param.enum.filter((e): e is string => typeof e === 'string');
      if (stringEnums.length !== param.enum.length) {
        this.addWarning(
          'ENUM_CONVERTED',
          `Non-string enum values converted to strings for parameter ${param.name}`,
          'warning',
          `parameters.${param.name}.enum`
        );
      }
      result.enum = param.enum.map(e => String(e));
    }

    if (param.type === 'array' && param.items) {
      result.items = {
        type: this.toGeminiType(param.items.type),
      };
    }

    return result;
  }

  private toGeminiType(type: USFParameter['type']): string {
    // Gemini uses uppercase type names
    const mapping: Record<string, string> = {
      string: 'STRING',
      number: 'NUMBER',
      integer: 'INTEGER',
      boolean: 'BOOLEAN',
      array: 'ARRAY',
      object: 'OBJECT',
      null: 'STRING', // Gemini doesn't have null type
      any: 'OBJECT',
    };

    const geminiType = mapping[type];

    if (type === 'null') {
      this.recordFeatureLost('null type');
      this.addWarning(
        'TYPE_CONVERTED',
        'Null type converted to STRING for Gemini compatibility',
        'info'
      );
    }

    return geminiType || 'STRING';
  }
}

export const geminiTranspiler = new GeminiTranspiler();
