import { BaseTranspiler } from './base-transpiler';
import {
  USFSkill,
  USFTool,
  Platform,
  TranspilationOptions,
  ClaudeMCPTool,
} from '../types';

/**
 * Transpiler for Claude Model Context Protocol (MCP) format
 */
export class ClaudeMCPTranspiler extends BaseTranspiler {
  readonly targetPlatform: Platform = 'CLAUDE_MCP';
  readonly outputFormat = 'json' as const;

  protected async doTranspile(
    skill: USFSkill,
    options: TranspilationOptions
  ): Promise<{ tools: ClaudeMCPTool[]; serverInfo?: Record<string, unknown> }> {
    const tools: ClaudeMCPTool[] = [];

    for (const tool of skill.tools) {
      try {
        const mcpTool = this.transpileTool(tool, options);
        tools.push(mcpTool);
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

    const result: { tools: ClaudeMCPTool[]; serverInfo?: Record<string, unknown> } = { tools };

    // Add MCP server info if available
    if (skill.author || skill.description) {
      result.serverInfo = {
        name: skill.name,
        version: skill.version,
        description: skill.description,
        ...(skill.author && {
          author: skill.author,
        }),
      };
    }

    return result;
  }

  private transpileTool(tool: USFTool, options: TranspilationOptions): ClaudeMCPTool {
    const { properties, required } = this.toJsonSchemaProperties(tool.parameters);

    // MCP uses snake_case names
    const name = this.sanitizeMCPName(tool.name);

    if (name !== tool.name) {
      this.addWarning(
        'NAME_MODIFIED',
        `Tool name changed from "${tool.name}" to "${name}" for MCP compatibility`,
        'info',
        `tools.${tool.name}`
      );
    }

    // Check for unsupported features
    if (tool.tags && tool.tags.length > 0) {
      this.recordFeatureLost('tags');
      this.addWarning(
        'FEATURE_LOST',
        'Tags are not supported in MCP format',
        'info',
        `tools.${tool.name}.tags`
      );
    }

    return {
      name,
      description: tool.description,
      input_schema: {
        type: 'object',
        properties: this.convertProperties(properties),
        required: required.length > 0 ? required : undefined,
      },
    };
  }

  private sanitizeMCPName(name: string): string {
    // MCP prefers snake_case
    return name
      .toLowerCase()
      .replace(/([a-z])([A-Z])/g, '$1_$2')
      .replace(/[^a-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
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

export const claudeMCPTranspiler = new ClaudeMCPTranspiler();
