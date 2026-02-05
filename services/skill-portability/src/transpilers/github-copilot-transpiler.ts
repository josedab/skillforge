import { BaseTranspiler } from './base-transpiler';
import {
  USFSkill,
  USFTool,
  Platform,
  TranspilationOptions,
  GitHubCopilotTool,
} from '../types';

/**
 * Transpiler for GitHub Copilot Extensions format
 */
export class GitHubCopilotTranspiler extends BaseTranspiler {
  readonly targetPlatform: Platform = 'GITHUB_COPILOT';
  readonly outputFormat = 'json' as const;

  protected async doTranspile(
    skill: USFSkill,
    options: TranspilationOptions
  ): Promise<{ tools: GitHubCopilotTool[]; metadata: Record<string, unknown> }> {
    const tools: GitHubCopilotTool[] = [];

    for (const tool of skill.tools) {
      try {
        const copilotTool = this.transpileTool(tool, options);
        tools.push(copilotTool);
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

    // Add extension metadata
    const metadata: Record<string, unknown> = {
      name: skill.name,
      version: skill.version,
      description: skill.description,
    };

    if (skill.author) {
      metadata.author = skill.author;
    }

    if (skill.keywords) {
      metadata.keywords = skill.keywords;
    }

    return { tools, metadata };
  }

  private transpileTool(tool: USFTool, options: TranspilationOptions): GitHubCopilotTool {
    const { properties, required } = this.toJsonSchemaProperties(tool.parameters);

    // GitHub Copilot uses similar naming to OpenAI
    const name = this.sanitizeCopilotName(tool.name);

    if (name !== tool.name) {
      this.addWarning(
        'NAME_MODIFIED',
        `Tool name changed from "${tool.name}" to "${name}" for GitHub Copilot compatibility`,
        'info',
        `tools.${tool.name}`
      );
    }

    // Check for unsupported features
    if (tool.deprecated) {
      this.recordFeatureLost('deprecated marker');
    }

    if (tool.tags) {
      this.recordFeatureLost('tags');
    }

    return {
      type: 'function',
      function: {
        name,
        description: this.truncateDescription(tool.description, 1024),
        parameters: {
          type: 'object',
          properties: this.convertProperties(properties),
          required: required.length > 0 ? required : undefined,
        },
      },
    };
  }

  private sanitizeCopilotName(name: string): string {
    // GitHub Copilot follows OpenAI conventions: ^[a-zA-Z0-9_-]{1,64}$
    let sanitized = name
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');

    if (!/^[a-zA-Z0-9]/.test(sanitized)) {
      sanitized = 'fn_' + sanitized;
    }

    if (sanitized.length > 64) {
      sanitized = sanitized.substring(0, 64);
    }

    return sanitized;
  }

  private convertProperties(
    properties: Record<string, unknown>
  ): Record<string, { type: string; description: string; enum?: unknown[]; items?: Record<string, unknown> }> {
    const result: Record<string, { type: string; description: string; enum?: unknown[]; items?: Record<string, unknown> }> = {};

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
    }

    return result;
  }
}

export const githubCopilotTranspiler = new GitHubCopilotTranspiler();
