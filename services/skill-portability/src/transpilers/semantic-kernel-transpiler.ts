import { BaseTranspiler } from './base-transpiler';
import {
  USFSkill,
  USFTool,
  USFParameter,
  Platform,
  TranspilationOptions,
} from '../types';

interface SemanticKernelFunction {
  name: string;
  pluginName: string;
  description: string;
  parameters: Array<{
    name: string;
    description: string;
    type: string;
    isRequired: boolean;
    defaultValue?: unknown;
  }>;
  returnParameter?: {
    description: string;
    type: string;
  };
}

interface SemanticKernelPlugin {
  name: string;
  description: string;
  functions: SemanticKernelFunction[];
}

/**
 * Transpiler for Microsoft Semantic Kernel format
 */
export class SemanticKernelTranspiler extends BaseTranspiler {
  readonly targetPlatform: Platform = 'SEMANTIC_KERNEL';
  readonly outputFormat = 'json' as const;

  protected async doTranspile(
    skill: USFSkill,
    options: TranspilationOptions
  ): Promise<{ plugin: SemanticKernelPlugin }> {
    const functions: SemanticKernelFunction[] = [];
    const pluginName = this.sanitizePluginName(skill.name);

    for (const tool of skill.tools) {
      try {
        const skFunction = this.transpileTool(tool, pluginName, options);
        functions.push(skFunction);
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

    return {
      plugin: {
        name: pluginName,
        description: skill.description,
        functions,
      },
    };
  }

  private transpileTool(
    tool: USFTool,
    pluginName: string,
    options: TranspilationOptions
  ): SemanticKernelFunction {
    const parameters = tool.parameters.map(param => this.convertParameter(param));

    // Semantic Kernel uses PascalCase for function names
    const name = this.sanitizeFunctionName(tool.name);

    if (name !== tool.name) {
      this.addWarning(
        'NAME_MODIFIED',
        `Tool name changed from "${tool.name}" to "${name}" for Semantic Kernel compatibility`,
        'info',
        `tools.${tool.name}`
      );
    }

    const result: SemanticKernelFunction = {
      name,
      pluginName,
      description: tool.description,
      parameters,
    };

    // Add return parameter if defined
    if (tool.returns) {
      result.returnParameter = {
        description: tool.returns.description,
        type: this.toSemanticKernelType(tool.returns.type),
      };
    }

    // Check for unsupported features
    if (tool.tags) {
      this.recordFeatureLost('tags');
    }

    if (tool.deprecated) {
      this.recordFeatureLost('deprecated marker');
    }

    if (tool.examples) {
      this.recordFeatureLost('examples');
    }

    return result;
  }

  private sanitizePluginName(name: string): string {
    // Semantic Kernel plugins use PascalCase
    return name
      .split(/[-_\s]+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join('')
      .replace(/[^a-zA-Z0-9]/g, '');
  }

  private sanitizeFunctionName(name: string): string {
    // Semantic Kernel functions use PascalCase
    return name
      .split(/[-_\s]+/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
      .join('')
      .replace(/[^a-zA-Z0-9]/g, '');
  }

  private convertParameter(param: USFParameter): {
    name: string;
    description: string;
    type: string;
    isRequired: boolean;
    defaultValue?: unknown;
  } {
    const result: {
      name: string;
      description: string;
      type: string;
      isRequired: boolean;
      defaultValue?: unknown;
    } = {
      name: param.name,
      description: param.description,
      type: this.toSemanticKernelType(param.type),
      isRequired: param.required,
    };

    if (param.default !== undefined) {
      result.defaultValue = param.default;
    }

    return result;
  }

  private toSemanticKernelType(type: USFParameter['type']): string {
    // Semantic Kernel uses .NET type names
    const mapping: Record<string, string> = {
      string: 'string',
      number: 'double',
      integer: 'int',
      boolean: 'bool',
      array: 'List<object>',
      object: 'object',
      null: 'object',
      any: 'object',
    };
    return mapping[type] || 'string';
  }
}

export const semanticKernelTranspiler = new SemanticKernelTranspiler();
