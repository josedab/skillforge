/**
 * Visual Skill Builder Service
 * Converts visual skill definitions to TypeScript code
 */

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { z } from 'zod';

const logger = createChildLogger('visual-builder-service');

// In-memory store for visual skill definitions (temporary until Prisma schema is regenerated)
const visualSkillStore = new Map<string, {
  id: string;
  userId: string;
  name: string;
  description: string;
  nodes: object[];
  connections: object[];
  config: object;
  publishedSkillId?: string;
  createdAt: Date;
  updatedAt: Date;
}>();

// ============================================================================
// Types & Schemas
// ============================================================================

export const NodeTypeSchema = z.enum([
  'api_call',
  'transform',
  'condition',
  'loop',
  'input',
  'output',
  'database',
  'webhook',
  'ai_prompt',
  'code_block',
]);

export type NodeType = z.infer<typeof NodeTypeSchema>;

export const NodePortSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['input', 'output']),
  dataType: z.string(),
});

export type NodePort = z.infer<typeof NodePortSchema>;

export const NodePositionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

export const NodeDataSchema = z.object({
  label: z.string(),
  description: z.string().optional(),
  config: z.record(z.unknown()),
});

export const BuilderNodeSchema = z.object({
  id: z.string(),
  type: NodeTypeSchema,
  position: NodePositionSchema,
  data: NodeDataSchema,
  ports: z.object({
    inputs: z.array(NodePortSchema),
    outputs: z.array(NodePortSchema),
  }),
});

export type BuilderNode = z.infer<typeof BuilderNodeSchema>;

export const ConnectionSchema = z.object({
  id: z.string(),
  sourceNodeId: z.string(),
  sourcePortId: z.string(),
  targetNodeId: z.string(),
  targetPortId: z.string(),
});

export type Connection = z.infer<typeof ConnectionSchema>;

export const VisualSkillSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  nodes: z.array(BuilderNodeSchema),
  connections: z.array(ConnectionSchema),
  config: z.object({
    inputSchema: z.record(z.unknown()),
    outputSchema: z.record(z.unknown()),
  }),
});

export type VisualSkill = z.infer<typeof VisualSkillSchema>;

export const SaveVisualSkillInputSchema = z.object({
  userId: z.string(),
  skill: VisualSkillSchema,
});

export const GenerateCodeInputSchema = z.object({
  skill: VisualSkillSchema,
  options: z.object({
    format: z.enum(['typescript', 'javascript']).default('typescript'),
    includeTests: z.boolean().default(false),
    includeTypes: z.boolean().default(true),
  }).optional(),
});

// ============================================================================
// Code Generation
// ============================================================================

interface CodeGenerationOptions {
  format: 'typescript' | 'javascript';
  includeTests: boolean;
  includeTypes: boolean;
}

function toValidIdentifier(str: string): string {
  return str.replace(/[^a-zA-Z0-9_]/g, '_').replace(/^[0-9]/, '_$&');
}

function toPascalCase(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9]/g, ' ')
    .split(' ')
    .filter(Boolean)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join('');
}

function toCamelCase(str: string): string {
  const pascal = toPascalCase(str);
  return pascal.charAt(0).toLowerCase() + pascal.slice(1);
}

function generateNodeCode(node: BuilderNode): string {
  const funcName = toCamelCase(toValidIdentifier(node.data.label));
  
  switch (node.type) {
    case 'api_call':
      return generateAPICallCode(node, funcName);
    case 'transform':
      return generateTransformCode(node, funcName);
    case 'condition':
      return generateConditionCode(node, funcName);
    case 'loop':
      return generateLoopCode(node, funcName);
    case 'database':
      return generateDatabaseCode(node, funcName);
    case 'ai_prompt':
      return generateAIPromptCode(node, funcName);
    case 'code_block':
      return generateCodeBlockCode(node, funcName);
    case 'webhook':
      return generateWebhookCode(node, funcName);
    case 'input':
    case 'output':
      return ''; // These are handled specially
    default:
      return `// Unknown node type: ${node.type}`;
  }
}

function generateAPICallCode(node: BuilderNode, funcName: string): string {
  const url = (node.data.config.url as string) || 'https://api.example.com';
  const method = (node.data.config.method as string) || 'GET';
  const headers = (node.data.config.headers as Record<string, string>) || {};
  
  return `
async function ${funcName}(input: unknown, context: ToolContext): Promise<unknown> {
  const url = \`${url}\`;
  const options: RequestInit = {
    method: '${method}',
    headers: {
      'Content-Type': 'application/json',
${Object.entries(headers).map(([k, v]) => `      '${k}': '${v}',`).join('\n')}
    },
${method !== 'GET' ? `    body: JSON.stringify(input),` : ''}
  };

  context.logger.info('Making API call', { url, method: '${method}' });
  
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(\`API call failed: \${response.status} \${response.statusText}\`);
  }
  
  return response.json();
}`;
}

function generateTransformCode(node: BuilderNode, funcName: string): string {
  const transformCode = (node.data.config.transform as string) || 'return input;';
  
  return `
async function ${funcName}(input: unknown, context: ToolContext): Promise<unknown> {
  context.logger.debug('Transforming data');
  ${transformCode}
}`;
}

function generateConditionCode(node: BuilderNode, funcName: string): string {
  const expression = (node.data.config.expression as string) || 'true';
  
  return `
async function ${funcName}(input: unknown, context: ToolContext): Promise<{ result: boolean; branch: 'true' | 'false' }> {
  const data = input;
  const condition = ${expression};
  context.logger.debug('Evaluating condition', { result: condition });
  return { result: condition, branch: condition ? 'true' : 'false' };
}`;
}

function generateLoopCode(_node: BuilderNode, funcName: string): string {
  return `
async function ${funcName}(input: unknown[], context: ToolContext): Promise<{ items: unknown[]; complete: boolean }> {
  const items = Array.isArray(input) ? input : [input];
  context.logger.debug('Processing loop', { itemCount: items.length });
  
  const results = [];
  for (const item of items) {
    // Process each item
    results.push(item);
  }
  
  return { items: results, complete: true };
}`;
}

function generateDatabaseCode(node: BuilderNode, funcName: string): string {
  const operation = (node.data.config.operation as string) || 'query';
  
  return `
async function ${funcName}(input: unknown, context: ToolContext): Promise<unknown> {
  context.logger.debug('Database operation', { operation: '${operation}' });
  
  // Database ${operation} implementation
  // In production, use your database client here
  
  return { success: true, data: input };
}`;
}

function generateAIPromptCode(node: BuilderNode, funcName: string): string {
  const model = (node.data.config.model as string) || 'gpt-4';
  const systemPrompt = (node.data.config.systemPrompt as string) || 'You are a helpful assistant.';
  
  return `
async function ${funcName}(input: unknown, context: ToolContext): Promise<{ response: string }> {
  const prompt = typeof input === 'string' ? input : JSON.stringify(input);
  
  context.logger.debug('AI prompt', { model: '${model}' });
  
  // AI model call implementation
  // Model: ${model}
  // System: ${systemPrompt}
  
  // In production, use your AI provider SDK here
  const response = \`AI response for: \${prompt}\`;
  
  return { response };
}`;
}

function generateCodeBlockCode(node: BuilderNode, funcName: string): string {
  const code = (node.data.config.code as string) || 'return input;';
  
  return `
async function ${funcName}(input: unknown, context: ToolContext): Promise<unknown> {
  context.logger.debug('Executing code block');
  ${code}
}`;
}

function generateWebhookCode(_node: BuilderNode, funcName: string): string {
  return `
async function ${funcName}(webhookPayload: unknown, context: ToolContext): Promise<unknown> {
  context.logger.debug('Processing webhook');
  return webhookPayload;
}`;
}

function generateSkillCode(skill: VisualSkill, options: CodeGenerationOptions): string {
  const skillName = toCamelCase(toValidIdentifier(skill.name));
  const pascalName = toPascalCase(toValidIdentifier(skill.name));
  const packageName = skill.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  
  const toolNodes = skill.nodes.filter(n => n.type !== 'input' && n.type !== 'output');
  const nodeFunctions = toolNodes.map(node => generateNodeCode(node)).filter(Boolean);
  
  const typeDefinitions = options.includeTypes ? `
interface ToolContext {
  config: ${pascalName}Config;
  logger: {
    debug: (message: string, meta?: Record<string, unknown>) => void;
    info: (message: string, meta?: Record<string, unknown>) => void;
    warn: (message: string, meta?: Record<string, unknown>) => void;
    error: (message: string, meta?: Record<string, unknown>) => void;
  };
}

export interface ${pascalName}Config {
  // Add your configuration options here
  apiKey?: string;
  baseUrl?: string;
}
` : '';

  const toolDefinitions = toolNodes.map(node => {
    const toolName = toValidIdentifier(node.data.label).toLowerCase();
    const funcName = toCamelCase(toValidIdentifier(node.data.label));
    
    return `    defineTool({
      name: '${toolName}',
      description: '${node.data.description || node.data.label}',
      parameters: {
        type: 'object',
        properties: {
          input: { type: 'string', description: 'Input data' },
        },
        required: ['input'],
      },
      execute: async (params, context) => {
        const result = await ${funcName}(params.input, context);
        return result;
      },
    })`;
  }).join(',\n');

  const code = `/**
 * ${skill.name}
 * ${skill.description || 'Auto-generated by SkillForge Visual Builder'}
 * 
 * Generated on: ${new Date().toISOString()}
 */

import { defineSkill, defineTool } from '@skillforge/sdk';
${typeDefinitions}
// ============================================================================
// Tool Implementations
// ============================================================================
${nodeFunctions.join('\n')}

// ============================================================================
// Skill Definition
// ============================================================================

export const ${skillName}Skill = defineSkill<${pascalName}Config>({
  name: '@skillforge/${packageName}',
  version: '1.0.0',

  tools: [
${toolDefinitions}
  ],
});

export default ${skillName}Skill;
`;

  // If JavaScript format is requested, strip type annotations
  if (options.format === 'javascript') {
    return code
      .replace(/: \w+(\[\])?/g, '')
      .replace(/<\w+>/g, '')
      .replace(/interface \w+ \{[\s\S]*?\}/g, '')
      .replace(/export interface [\s\S]*?\}/g, '');
  }

  return code;
}

function generateTestCode(skill: VisualSkill): string {
  const skillName = toCamelCase(toValidIdentifier(skill.name));
  const toolNodes = skill.nodes.filter(n => n.type !== 'input' && n.type !== 'output');
  
  const tests = toolNodes.map(node => {
    const toolName = toValidIdentifier(node.data.label).toLowerCase();
    
    return `
  describe('${toolName}', () => {
    it('should execute successfully', async () => {
      const result = await skillInstance.executeTool('${toolName}', { input: 'test' });
      expect(result).toBeDefined();
    });
  });`;
  }).join('\n');

  return `/**
 * Tests for ${skill.name}
 * Auto-generated by SkillForge Visual Builder
 */

import { describe, it, expect, beforeAll } from 'vitest';
import { ${skillName}Skill } from './index';

describe('${skill.name}', () => {
  let skillInstance: ReturnType<typeof ${skillName}Skill>;

  beforeAll(() => {
    skillInstance = ${skillName}Skill({});
  });

  it('should create skill instance', () => {
    expect(skillInstance).toBeDefined();
    expect(skillInstance.name).toBe('@skillforge/${skill.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}');
  });

  it('should list all tools', () => {
    const tools = skillInstance.getTools();
    expect(tools.length).toBe(${toolNodes.length});
  });
${tests}
});
`;
}

// ============================================================================
// Service Class
// ============================================================================

export class VisualBuilderService {
  /**
   * Save a visual skill definition
   */
  async saveVisualSkill(input: z.infer<typeof SaveVisualSkillInputSchema>): Promise<{
    id: string;
    skillId: string;
  }> {
    const validated = SaveVisualSkillInputSchema.parse(input);
    const now = new Date();
    
    // Store in memory (replace with Prisma once schema is regenerated)
    const existing = visualSkillStore.get(validated.skill.id);
    const visualSkill = {
      id: validated.skill.id,
      userId: validated.userId,
      name: validated.skill.name,
      description: validated.skill.description,
      nodes: validated.skill.nodes as object[],
      connections: validated.skill.connections as object[],
      config: validated.skill.config as object,
      publishedSkillId: existing?.publishedSkillId,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    
    visualSkillStore.set(validated.skill.id, visualSkill);

    logger.info({ visualSkillId: visualSkill.id }, 'Visual skill saved');

    return {
      id: visualSkill.id,
      skillId: visualSkill.id,
    };
  }

  /**
   * Get a visual skill definition
   */
  async getVisualSkill(id: string): Promise<VisualSkill | null> {
    const visualSkill = visualSkillStore.get(id);

    if (!visualSkill) return null;

    return {
      id: visualSkill.id,
      name: visualSkill.name,
      description: visualSkill.description || '',
      nodes: visualSkill.nodes as unknown as BuilderNode[],
      connections: visualSkill.connections as unknown as Connection[],
      config: visualSkill.config as { inputSchema: Record<string, unknown>; outputSchema: Record<string, unknown> },
    };
  }

  /**
   * List visual skills for a user
   */
  async listVisualSkills(userId: string): Promise<Array<{
    id: string;
    name: string;
    description: string;
    nodeCount: number;
    updatedAt: Date;
  }>> {
    const skills = Array.from(visualSkillStore.values())
      .filter(s => s.userId === userId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

    return skills.map(s => ({
      id: s.id,
      name: s.name,
      description: s.description || '',
      nodeCount: (s.nodes as unknown[]).length,
      updatedAt: s.updatedAt,
    }));
  }

  /**
   * Delete a visual skill definition
   */
  async deleteVisualSkill(id: string, userId: string): Promise<void> {
    const skill = visualSkillStore.get(id);

    if (!skill) {
      throw Errors.notFound('Visual skill not found');
    }

    if (skill.userId !== userId) {
      throw Errors.forbidden('Not authorized to delete this skill');
    }

    visualSkillStore.delete(id);

    logger.info({ visualSkillId: id }, 'Visual skill deleted');
  }

  /**
   * Generate TypeScript code from a visual skill
   */
  async generateCode(input: z.infer<typeof GenerateCodeInputSchema>): Promise<{
    code: string;
    testCode?: string;
    manifest: object;
  }> {
    const validated = GenerateCodeInputSchema.parse(input);
    
    const options: CodeGenerationOptions = {
      format: validated.options?.format || 'typescript',
      includeTests: validated.options?.includeTests || false,
      includeTypes: validated.options?.includeTypes || true,
    };

    const code = generateSkillCode(validated.skill, options);
    const testCode = options.includeTests ? generateTestCode(validated.skill) : undefined;

    // Generate manifest
    const toolNodes = validated.skill.nodes.filter(n => n.type !== 'input' && n.type !== 'output');
    const manifest = {
      name: `@skillforge/${validated.skill.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      version: '1.0.0',
      description: validated.skill.description,
      tools: toolNodes.map(node => ({
        name: toValidIdentifier(node.data.label).toLowerCase(),
        description: node.data.description || node.data.label,
        parameters: {
          type: 'object',
          properties: {
            input: { type: 'string', description: 'Input data' },
          },
          required: ['input'],
        },
      })),
    };

    logger.info(
      { skillName: validated.skill.name, toolCount: toolNodes.length },
      'Code generated from visual skill'
    );

    return { code, testCode, manifest };
  }

  /**
   * Publish a visual skill as a full skill package
   */
  async publishVisualSkill(id: string, userId: string): Promise<{ skillId: string }> {
    const visualSkill = await this.getVisualSkill(id);
    if (!visualSkill) {
      throw Errors.notFound('Visual skill not found');
    }

    // Verify ownership
    const stored = visualSkillStore.get(id);
    if (stored?.userId !== userId) {
      throw Errors.forbidden('Not authorized to publish this skill');
    }

    // Generate code
    const { manifest } = await this.generateCode({
      skill: visualSkill,
      options: { format: 'typescript', includeTests: false, includeTypes: true },
    });

    const skillName = (manifest as { name: string }).name;
    const namespace = skillName.split('/')[0].replace('@', '');
    const packageName = skillName.split('/')[1] || skillName;

    // Check if skill exists
    const existingSkill = await prisma.skill.findFirst({
      where: { name: skillName },
    });

    let skill;
    if (existingSkill) {
      // Update existing skill
      skill = await prisma.skill.update({
        where: { id: existingSkill.id },
        data: {
          description: visualSkill.description,
        },
      });
    } else {
      // Create new skill
      skill = await prisma.skill.create({
        data: {
          name: skillName,
          namespace,
          packageName,
          description: visualSkill.description,
          authorId: userId,
          category: 'OTHER',
        },
      });
    }

    // Update visual skill store with published skill ID
    if (stored) {
      stored.publishedSkillId = skill.id;
      visualSkillStore.set(id, stored);
    }

    logger.info({ visualSkillId: id, skillId: skill.id }, 'Visual skill published');

    return { skillId: skill.id };
  }
}

export const visualBuilderService = new VisualBuilderService();
