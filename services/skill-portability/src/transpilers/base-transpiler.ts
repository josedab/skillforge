import {
  USFSkill,
  USFTool,
  USFParameter,
  Platform,
  TranspilationOptions,
  TranspilationResult,
  TranspilationWarning,
} from '../types';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('base-transpiler');

/**
 * Base class for platform-specific transpilers
 */
export abstract class BaseTranspiler {
  abstract readonly targetPlatform: Platform;
  abstract readonly outputFormat: 'json' | 'yaml' | 'typescript' | 'python' | 'openapi';

  protected warnings: TranspilationWarning[] = [];
  protected toolsSkipped: number = 0;
  protected featuresLost: string[] = [];

  /**
   * Transpile a USF skill to the target platform format
   */
  async transpile(skill: USFSkill, options: TranspilationOptions): Promise<TranspilationResult> {
    const startTime = Date.now();
    this.warnings = [];
    this.toolsSkipped = 0;
    this.featuresLost = [];

    try {
      const output = await this.doTranspile(skill, options);

      return {
        success: true,
        output,
        outputFormat: this.outputFormat,
        warnings: this.warnings,
        metadata: {
          sourcePlatform: skill.sourcePlatform,
          targetPlatform: this.targetPlatform,
          transpilationTime: Date.now() - startTime,
          toolsTranspiled: skill.tools.length - this.toolsSkipped,
          toolsSkipped: this.toolsSkipped,
          featuresLost: this.featuresLost,
        },
      };
    } catch (error) {
      logger.error({ error, platform: this.targetPlatform }, 'Transpilation failed');

      return {
        success: false,
        output: null,
        outputFormat: this.outputFormat,
        warnings: [
          ...this.warnings,
          {
            code: 'TRANSPILATION_ERROR',
            message: error instanceof Error ? error.message : 'Unknown error',
            severity: 'error',
          },
        ],
        metadata: {
          sourcePlatform: skill.sourcePlatform,
          targetPlatform: this.targetPlatform,
          transpilationTime: Date.now() - startTime,
          toolsTranspiled: 0,
          toolsSkipped: skill.tools.length,
          featuresLost: this.featuresLost,
        },
      };
    }
  }

  /**
   * Platform-specific transpilation logic
   */
  protected abstract doTranspile(skill: USFSkill, options: TranspilationOptions): Promise<unknown>;

  /**
   * Add a warning
   */
  protected addWarning(
    code: string,
    message: string,
    severity: 'info' | 'warning' | 'error' = 'warning',
    path?: string,
    suggestion?: string
  ): void {
    this.warnings.push({ code, message, severity, path, suggestion });
  }

  /**
   * Record a lost feature
   */
  protected recordFeatureLost(feature: string): void {
    if (!this.featuresLost.includes(feature)) {
      this.featuresLost.push(feature);
    }
  }

  /**
   * Convert USF parameter type to JSON Schema type
   */
  protected toJsonSchemaType(type: USFParameter['type']): string {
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

  /**
   * Convert USF parameters to JSON Schema properties
   */
  protected toJsonSchemaProperties(
    parameters: USFParameter[]
  ): { properties: Record<string, unknown>; required: string[] } {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const param of parameters) {
      properties[param.name] = this.parameterToJsonSchema(param);
      if (param.required) {
        required.push(param.name);
      }
    }

    return { properties, required };
  }

  /**
   * Convert a single parameter to JSON Schema
   */
  protected parameterToJsonSchema(param: USFParameter): Record<string, unknown> {
    const schema: Record<string, unknown> = {
      type: this.toJsonSchemaType(param.type),
      description: param.description,
    };

    if (param.enum) {
      schema.enum = param.enum;
    }

    if (param.default !== undefined) {
      schema.default = param.default;
    }

    if (param.format) {
      schema.format = param.format;
    }

    if (param.pattern) {
      schema.pattern = param.pattern;
    }

    if (param.minimum !== undefined) {
      schema.minimum = param.minimum;
    }

    if (param.maximum !== undefined) {
      schema.maximum = param.maximum;
    }

    if (param.minLength !== undefined) {
      schema.minLength = param.minLength;
    }

    if (param.maxLength !== undefined) {
      schema.maxLength = param.maxLength;
    }

    // Handle array items
    if (param.type === 'array' && param.items) {
      schema.items = this.parameterToJsonSchema(param.items);
    }

    // Handle object properties
    if (param.type === 'object' && param.properties) {
      const nestedProps: Record<string, unknown> = {};
      const nestedRequired: string[] = [];

      for (const [key, nestedParam] of Object.entries(param.properties)) {
        nestedProps[key] = this.parameterToJsonSchema(nestedParam);
        if (nestedParam.required) {
          nestedRequired.push(key);
        }
      }

      schema.properties = nestedProps;
      if (nestedRequired.length > 0) {
        schema.required = nestedRequired;
      }
    }

    return schema;
  }

  /**
   * Sanitize tool name for target platform
   */
  protected sanitizeToolName(name: string): string {
    // Default: snake_case, alphanumeric only
    return name
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }

  /**
   * Truncate description to max length
   */
  protected truncateDescription(description: string, maxLength: number = 1024): string {
    if (description.length <= maxLength) {
      return description;
    }

    this.addWarning(
      'DESCRIPTION_TRUNCATED',
      `Description truncated from ${description.length} to ${maxLength} characters`,
      'info'
    );

    return description.substring(0, maxLength - 3) + '...';
  }
}
