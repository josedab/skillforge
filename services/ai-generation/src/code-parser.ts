import type { GeneratedSkill, SkillManifest, ToolDefinition } from './types';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('code-parser');

interface ParsedOutput {
  manifest?: SkillManifest;
  sourceCode?: string;
  tests?: string;
  documentation?: string;
  errors: string[];
}

export class CodeParser {
  parseGeneratedOutput(output: string): ParsedOutput {
    const errors: string[] = [];
    let manifest: SkillManifest | undefined;
    let sourceCode: string | undefined;
    let tests: string | undefined;
    let documentation: string | undefined;

    try {
      // Extract YAML manifest
      manifest = this.extractManifest(output, errors);

      // Extract TypeScript source code
      sourceCode = this.extractSourceCode(output, errors);

      // Extract tests if present
      tests = this.extractTests(output);

      // Extract documentation if present
      documentation = this.extractDocumentation(output);

    } catch (error) {
      logger.error({ error }, 'Failed to parse generated output');
      errors.push(error instanceof Error ? error.message : 'Unknown parsing error');
    }

    return { manifest, sourceCode, tests, documentation, errors };
  }

  private extractManifest(output: string, errors: string[]): SkillManifest | undefined {
    // Look for YAML block
    const yamlMatch = output.match(/```ya?ml\s*\n([\s\S]*?)```/);
    if (!yamlMatch) {
      // Try to find skillforge.yaml content
      const skillforgeMatch = output.match(/skillforge\.yaml[:\s]*\n```\s*\n?([\s\S]*?)```/i);
      if (!skillforgeMatch) {
        errors.push('Could not find skillforge.yaml manifest in output');
        return undefined;
      }
      return this.parseYaml(skillforgeMatch[1], errors);
    }

    return this.parseYaml(yamlMatch[1], errors);
  }

  private parseYaml(yamlContent: string, errors: string[]): SkillManifest | undefined {
    try {
      // Simple YAML parser for manifest structure
      const lines = yamlContent.split('\n');
      const manifest: Partial<SkillManifest> = {
        tools: [],
        capabilities: [],
        keywords: [],
      };

      let currentSection = '';
      let currentTool: Partial<ToolDefinition> | null = null;

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;

        const currentIndent = line.search(/\S/);

        // Top-level keys
        if (currentIndent === 0 && trimmed.includes(':')) {
          const [key, ...valueParts] = trimmed.split(':');
          const value = valueParts.join(':').trim();
          
          switch (key) {
            case 'name':
              manifest.name = value.replace(/['"]/g, '');
              break;
            case 'version':
              manifest.version = value.replace(/['"]/g, '');
              break;
            case 'description':
              manifest.description = value.replace(/['"]/g, '');
              break;
            case 'license':
              manifest.license = value.replace(/['"]/g, '');
              break;
            case 'author':
            case 'copilot':
            case 'tools':
            case 'capabilities':
            case 'keywords':
            case 'dependencies':
              currentSection = key;
              break;
          }
        } else if (currentSection === 'author' && currentIndent > 0) {
          const [key, ...valueParts] = trimmed.split(':');
          const value = valueParts.join(':').trim().replace(/['"]/g, '');
          if (!manifest.author) manifest.author = { name: '' };
          if (key === 'name') manifest.author.name = value;
          if (key === 'email') manifest.author.email = value;
        } else if (currentSection === 'copilot' && currentIndent > 0) {
          const [key, ...valueParts] = trimmed.split(':');
          const value = valueParts.join(':').trim().replace(/['"]/g, '');
          if (!manifest.copilot) manifest.copilot = { sdkVersion: '>=1.0.0' };
          if (key === 'sdkVersion' || key === 'sdk_version') manifest.copilot.sdkVersion = value;
          if (key === 'mcpVersion' || key === 'mcp_version') manifest.copilot.mcpVersion = value;
        } else if (currentSection === 'tools') {
          if (trimmed.startsWith('- name:')) {
            if (currentTool && currentTool.name) {
              manifest.tools!.push(currentTool as ToolDefinition);
            }
            currentTool = {
              name: trimmed.replace('- name:', '').trim().replace(/['"]/g, ''),
              description: '',
              parameters: { type: 'object', properties: {} },
            };
          } else if (currentTool && trimmed.startsWith('description:')) {
            currentTool.description = trimmed.replace('description:', '').trim().replace(/['"]/g, '');
          }
        } else if (currentSection === 'capabilities' && trimmed.startsWith('-')) {
          manifest.capabilities!.push(trimmed.replace('-', '').trim().replace(/['"]/g, ''));
        } else if (currentSection === 'keywords' && trimmed.startsWith('-')) {
          manifest.keywords!.push(trimmed.replace('-', '').trim().replace(/['"]/g, ''));
        }
      }

      // Add last tool if exists
      if (currentTool && currentTool.name) {
        manifest.tools!.push(currentTool as ToolDefinition);
      }

      // Validate required fields
      if (!manifest.name) {
        errors.push('Manifest missing required field: name');
        return undefined;
      }
      if (!manifest.version) {
        manifest.version = '1.0.0';
      }
      if (!manifest.description) {
        manifest.description = 'Generated skill';
      }
      if (!manifest.author) {
        manifest.author = { name: 'Generated' };
      }
      if (!manifest.license) {
        manifest.license = 'MIT';
      }
      if (!manifest.copilot) {
        manifest.copilot = { sdkVersion: '>=1.0.0' };
      }

      return manifest as SkillManifest;
    } catch (error) {
      errors.push(`Failed to parse YAML: ${error instanceof Error ? error.message : 'Unknown error'}`);
      return undefined;
    }
  }

  private extractSourceCode(output: string, errors: string[]): string | undefined {
    // Look for TypeScript/JavaScript code blocks
    const tsMatches = output.matchAll(/```(?:typescript|ts|javascript|js)\s*\n([\s\S]*?)```/g);
    const codeBlocks: string[] = [];

    for (const match of tsMatches) {
      codeBlocks.push(match[1]);
    }

    if (codeBlocks.length === 0) {
      // Try to find index.ts content
      const indexMatch = output.match(/(?:index\.ts|src\/index\.ts)[:\s]*\n```\s*\n?([\s\S]*?)```/i);
      if (indexMatch) {
        return indexMatch[1].trim();
      }
      errors.push('Could not find TypeScript source code in output');
      return undefined;
    }

    // Find the main implementation (usually the longest or one with defineSkill)
    const mainCode = codeBlocks.find(code => 
      code.includes('defineSkill') || code.includes('export const')
    ) || codeBlocks[0];

    return mainCode.trim();
  }

  private extractTests(output: string): string | undefined {
    // Look for test files
    const testMatch = output.match(/(?:__tests__|\.test\.ts|\.spec\.ts)[:\s]*\n```(?:typescript|ts)?\s*\n?([\s\S]*?)```/i);
    if (testMatch) {
      return testMatch[1].trim();
    }

    // Look for vitest/jest patterns
    const vitestMatch = output.match(/```(?:typescript|ts)\s*\n([\s\S]*?(?:describe|test|it)\s*\([\s\S]*?)```/);
    if (vitestMatch) {
      return vitestMatch[1].trim();
    }

    return undefined;
  }

  private extractDocumentation(output: string): string | undefined {
    // Look for README content
    const readmeMatch = output.match(/(?:README\.md|documentation)[:\s]*\n```(?:markdown|md)?\s*\n?([\s\S]*?)```/i);
    if (readmeMatch) {
      return readmeMatch[1].trim();
    }

    return undefined;
  }

  validateGeneratedSkill(skill: GeneratedSkill): { valid: boolean; errors: string[] } {
    const errors: string[] = [];

    // Validate manifest
    if (!skill.manifest.name || !skill.manifest.name.match(/^@[\w-]+\/[\w-]+$/)) {
      errors.push('Invalid skill name format. Expected @namespace/package-name');
    }

    if (!skill.manifest.tools || skill.manifest.tools.length === 0) {
      errors.push('Skill must have at least one tool defined');
    }

    // Validate source code
    if (!skill.sourceCode) {
      errors.push('Missing source code');
    } else {
      if (!skill.sourceCode.includes('defineSkill')) {
        errors.push('Source code should use defineSkill from @skillforge/sdk');
      }
      if (!skill.sourceCode.includes('export')) {
        errors.push('Source code should export the skill');
      }
    }

    return {
      valid: errors.length === 0,
      errors,
    };
  }
}

export const codeParser = new CodeParser();
