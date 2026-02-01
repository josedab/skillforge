import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { z } from 'zod';
import * as crypto from 'crypto';

const logger = createChildLogger('adapters-service');

export const AdapterFrameworkSchema = z.enum([
  'LANGCHAIN', 'CREWAI', 'SEMANTIC_KERNEL', 'AUTOGEN', 'OPENAI_FUNCTIONS', 'MCP'
]);

export type AdapterFramework = z.infer<typeof AdapterFrameworkSchema>;

interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: string;
    properties: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
}

interface SkillManifest {
  name: string;
  version: string;
  description: string;
  tools: ToolDefinition[];
}

export class AdaptersService {
  async generateAdapter(
    skillId: string,
    framework: AdapterFramework
  ): Promise<{ id: string; adapterCode: string }> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        versions: { orderBy: { publishedAt: 'desc' }, take: 1 },
      },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.notFound('Skill not found');
    }

    const manifest = skill.versions[0].manifest as unknown as SkillManifest;
    const adapterCode = this.generateAdapterCode(manifest, framework);
    const adapterHash = crypto.createHash('sha256').update(adapterCode).digest('hex');

    const adapter = await prisma.frameworkAdapter.upsert({
      where: {
        skillId_framework: { skillId, framework },
      },
      create: {
        skillId,
        framework,
        adapterCode,
        adapterHash,
        generatedFrom: skill.versions[0].version,
        isValid: true,
      },
      update: {
        adapterCode,
        adapterHash,
        generatedFrom: skill.versions[0].version,
        generatedAt: new Date(),
        isValid: true,
      },
    });

    logger.info({ skillId, framework }, 'Adapter generated');
    return { id: adapter.id, adapterCode };
  }

  async getAdapter(skillId: string, framework: AdapterFramework): Promise<{
    id: string;
    adapterCode: string;
    framework: string;
    generatedAt: Date;
  } | null> {
    const adapter = await prisma.frameworkAdapter.findUnique({
      where: { skillId_framework: { skillId, framework } },
    });

    if (!adapter) return null;

    return {
      id: adapter.id,
      adapterCode: adapter.adapterCode,
      framework: adapter.framework,
      generatedAt: adapter.generatedAt,
    };
  }

  async listAvailableAdapters(skillId: string): Promise<Array<{
    framework: string;
    isAvailable: boolean;
    generatedAt?: Date;
  }>> {
    const adapters = await prisma.frameworkAdapter.findMany({
      where: { skillId },
      select: { framework: true, generatedAt: true },
    });

    const adapterMap = new Map(adapters.map(a => [a.framework, a.generatedAt]));

    return Object.values(AdapterFrameworkSchema.options).map(framework => ({
      framework,
      isAvailable: adapterMap.has(framework),
      generatedAt: adapterMap.get(framework) || undefined,
    }));
  }

  private generateAdapterCode(manifest: SkillManifest, framework: AdapterFramework): string {
    switch (framework) {
      case 'LANGCHAIN':
        return this.generateLangChainAdapter(manifest);
      case 'CREWAI':
        return this.generateCrewAIAdapter(manifest);
      case 'SEMANTIC_KERNEL':
        return this.generateSemanticKernelAdapter(manifest);
      case 'AUTOGEN':
        return this.generateAutoGenAdapter(manifest);
      case 'OPENAI_FUNCTIONS':
        return this.generateOpenAIFunctionsAdapter(manifest);
      case 'MCP':
        return this.generateMCPAdapter(manifest);
      default:
        throw Errors.validation(`Unsupported framework: ${framework}`);
    }
  }

  private generateLangChainAdapter(manifest: SkillManifest): string {
    const toolCode = manifest.tools.map(tool => `
  new DynamicTool({
    name: "${tool.name}",
    description: "${tool.description}",
    func: async (input: string) => {
      const params = JSON.parse(input);
      return JSON.stringify(await skillInstance.tools.${tool.name}.execute(params));
    },
  })`).join(',\n');

    return `
// Auto-generated LangChain adapter for ${manifest.name}
import { DynamicTool } from "langchain/tools";
import { ${this.toPascalCase(manifest.name.split('/')[1])}Skill } from "${manifest.name}";

export function create${this.toPascalCase(manifest.name.split('/')[1])}Tools(config: any) {
  const skillInstance = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config);
  
  return [${toolCode}
  ];
}
`.trim();
  }

  private generateCrewAIAdapter(manifest: SkillManifest): string {
    const toolCode = manifest.tools.map(tool => `
class ${this.toPascalCase(tool.name)}Tool(BaseTool):
    name = "${tool.name}"
    description = "${tool.description}"
    
    def _run(self, **kwargs):
        return skill_instance.tools["${tool.name}"].execute(kwargs)`).join('\n\n');

    return `
# Auto-generated CrewAI adapter for ${manifest.name}
from crewai import BaseTool
from ${manifest.name.replace('@', '').replace('/', '_')} import ${this.toPascalCase(manifest.name.split('/')[1])}Skill

skill_instance = None

def init_skill(config):
    global skill_instance
    skill_instance = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config)

${toolCode}

def get_tools():
    return [${manifest.tools.map(t => `${this.toPascalCase(t.name)}Tool()`).join(', ')}]
`.trim();
  }

  private generateSemanticKernelAdapter(manifest: SkillManifest): string {
    const functionCode = manifest.tools.map(tool => {
      const params = Object.entries(tool.parameters.properties || {})
        .map(([name, prop]) => `[SKParameter("${prop.description || name}")] ${this.toCSharpType((prop as any).type)} ${name}`)
        .join(', ');

      return `
    [SKFunction("${tool.description}")]
    public async Task<string> ${this.toPascalCase(tool.name)}(${params})
    {
        var result = await _skill.Tools["${tool.name}"].ExecuteAsync(new { ${Object.keys(tool.parameters.properties || {}).join(', ')} });
        return JsonSerializer.Serialize(result);
    }`;
    }).join('\n');

    return `
// Auto-generated Semantic Kernel adapter for ${manifest.name}
using Microsoft.SemanticKernel;
using System.Text.Json;

public class ${this.toPascalCase(manifest.name.split('/')[1])}Plugin
{
    private readonly dynamic _skill;

    public ${this.toPascalCase(manifest.name.split('/')[1])}Plugin(object config)
    {
        _skill = ${this.toPascalCase(manifest.name.split('/')[1])}Skill.Create(config);
    }
${functionCode}
}
`.trim();
  }

  private generateAutoGenAdapter(manifest: SkillManifest): string {
    const toolsJson = JSON.stringify(manifest.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    })), null, 2);

    return `
# Auto-generated AutoGen adapter for ${manifest.name}
from autogen import AssistantAgent, UserProxyAgent

SKILL_TOOLS = ${toolsJson}

def register_skill_functions(agent, skill_instance):
    """Register skill tools with AutoGen agent"""
    for tool in SKILL_TOOLS:
        @agent.register_for_execution()
        @agent.register_for_llm(description=tool["description"])
        def skill_function(**kwargs):
            return skill_instance.tools[tool["name"]].execute(kwargs)
        skill_function.__name__ = tool["name"]
`.trim();
  }

  private generateOpenAIFunctionsAdapter(manifest: SkillManifest): string {
    const functions = manifest.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    }));

    return `
// Auto-generated OpenAI Functions adapter for ${manifest.name}
import { ${this.toPascalCase(manifest.name.split('/')[1])}Skill } from "${manifest.name}";

export const functions = ${JSON.stringify(functions, null, 2)};

export function createFunctionHandler(config: any) {
  const skill = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config);
  
  return async (name: string, args: any) => {
    const tool = skill.tools[name];
    if (!tool) throw new Error(\`Unknown function: \${name}\`);
    return await tool.execute(args);
  };
}
`.trim();
  }

  private generateMCPAdapter(manifest: SkillManifest): string {
    return `
// Auto-generated MCP (Model Context Protocol) adapter for ${manifest.name}
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { ${this.toPascalCase(manifest.name.split('/')[1])}Skill } from "${manifest.name}";

export function createMCPServer(config: any) {
  const skill = ${this.toPascalCase(manifest.name.split('/')[1])}Skill(config);
  const server = new Server({ name: "${manifest.name}", version: "${manifest.version}" });
  
  server.setRequestHandler("tools/list", async () => ({
    tools: ${JSON.stringify(manifest.tools.map(t => ({
      name: t.name,
      description: t.description,
      inputSchema: t.parameters,
    })), null, 4)}
  }));
  
  server.setRequestHandler("tools/call", async (request) => {
    const { name, arguments: args } = request.params;
    const tool = skill.tools[name];
    if (!tool) throw new Error(\`Unknown tool: \${name}\`);
    const result = await tool.execute(args);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  });
  
  return server;
}
`.trim();
  }

  private toPascalCase(str: string): string {
    return str
      .replace(/[-_](.)/g, (_, c) => c.toUpperCase())
      .replace(/^(.)/, (_, c) => c.toUpperCase());
  }

  private toCSharpType(tsType: string): string {
    const typeMap: Record<string, string> = {
      string: 'string',
      number: 'double',
      boolean: 'bool',
      object: 'object',
      array: 'object[]',
    };
    return typeMap[tsType] || 'object';
  }

  // Platform Abstraction Layer - Using database storage
  async createPlatformAdapter(input: CreatePlatformAdapterInput): Promise<{ id: string }> {
    const authTypeMap = {
      NONE: 'NONE',
      API_KEY: 'API_KEY',
      OAUTH2: 'OAUTH2',
      BASIC: 'BASIC',
      CUSTOM: 'CUSTOM',
    } as const;

    const adapter = await prisma.customPlatformAdapter.create({
      data: {
        name: input.name,
        platform: input.platform,
        description: input.description,
        version: input.version || '1.0.0',
        adapterCode: input.adapterCode,
        configSchema: input.configSchema as Prisma.JsonObject | undefined,
        authType: authTypeMap[(input.authType || 'NONE') as keyof typeof authTypeMap],
        authConfigSchema: input.authConfigSchema as Prisma.JsonObject | undefined,
        isPublic: input.isPublic ?? false,
        authorId: input.authorId,
      },
    });

    logger.info({ adapterId: adapter.id, platform: input.platform }, 'Custom platform adapter created');
    return { id: adapter.id };
  }

  async listPlatformAdapters(options: {
    platform?: string;
    includePrivate?: boolean;
    authorId?: string;
  } = {}): Promise<Array<{
    id: string;
    name: string;
    platform: string;
    description?: string;
    version: string;
    authType: string;
    isPublic: boolean;
  }>> {
    const where: Prisma.CustomPlatformAdapterWhereInput = {};

    if (options.platform) {
      where.platform = options.platform;
    }

    if (!options.includePrivate) {
      where.OR = [
        { isPublic: true },
        ...(options.authorId ? [{ authorId: options.authorId }] : []),
      ];
    }

    const adapters = await prisma.customPlatformAdapter.findMany({
      where,
      select: {
        id: true,
        name: true,
        platform: true,
        description: true,
        version: true,
        authType: true,
        isPublic: true,
      },
    });

    return adapters.map(a => ({
      id: a.id,
      name: a.name,
      platform: a.platform,
      description: a.description || undefined,
      version: a.version,
      authType: a.authType,
      isPublic: a.isPublic,
    }));
  }

  async getPlatformAdapter(adapterId: string): Promise<PlatformAdapterDetail | null> {
    const adapter = await prisma.customPlatformAdapter.findUnique({
      where: { id: adapterId },
    });

    if (!adapter) return null;

    return {
      id: adapter.id,
      name: adapter.name,
      platform: adapter.platform,
      description: adapter.description || undefined,
      version: adapter.version,
      adapterCode: adapter.adapterCode,
      configSchema: adapter.configSchema as Record<string, unknown> | undefined,
      authType: adapter.authType as AdapterAuthType,
      authConfigSchema: adapter.authConfigSchema as Record<string, unknown> | undefined,
      isPublic: adapter.isPublic,
      author: {
        username: 'unknown', // TODO: Join with user table when authorId is linked
        displayName: 'Unknown',
      },
      createdAt: adapter.createdAt,
      updatedAt: adapter.updatedAt,
    };
  }

  // Pre-built adapters for common platforms
  async generateSlackAdapter(skillId: string): Promise<{ code: string; setupInstructions: string }> {
    const skill = await this.getSkillManifest(skillId);

    const code = `
// Slack Adapter for ${skill.name}
import { App, SlackCommandMiddlewareArgs } from '@slack/bolt';
import { ${this.toPascalCase(skill.name.split('/')[1])}Skill } from "${skill.name}";

export function createSlackApp(config: {
  signingSecret: string;
  token: string;
  skillConfig: any;
}) {
  const app = new App({
    signingSecret: config.signingSecret,
    token: config.token,
  });
  
  const skill = ${this.toPascalCase(skill.name.split('/')[1])}Skill(config.skillConfig);

${skill.tools.map(tool => `
  app.command('/${tool.name.replace(/_/g, '-')}', async ({ command, ack, respond }: SlackCommandMiddlewareArgs) => {
    await ack();
    try {
      const result = await skill.tools["${tool.name}"].execute({ text: command.text });
      await respond({ text: JSON.stringify(result, null, 2) });
    } catch (error) {
      await respond({ text: \`Error: \${error.message}\` });
    }
  });
`).join('')}

  return app;
}
`.trim();

    const setupInstructions = `
## Slack Setup Instructions

1. Create a Slack App at https://api.slack.com/apps
2. Enable Slash Commands and add these commands:
${skill.tools.map(t => `   - /${t.name.replace(/_/g, '-')}: ${t.description}`).join('\n')}
3. Install the app to your workspace
4. Copy Bot Token and Signing Secret
5. Deploy this adapter with the tokens configured
`.trim();

    return { code, setupInstructions };
  }

  async generateTeamsAdapter(skillId: string): Promise<{ code: string; setupInstructions: string }> {
    const skill = await this.getSkillManifest(skillId);

    const code = `
// Microsoft Teams Adapter for ${skill.name}
import { BotFrameworkAdapter, TurnContext, ActivityTypes } from 'botbuilder';
import { ${this.toPascalCase(skill.name.split('/')[1])}Skill } from "${skill.name}";

export function createTeamsBot(config: {
  appId: string;
  appPassword: string;
  skillConfig: any;
}) {
  const adapter = new BotFrameworkAdapter({
    appId: config.appId,
    appPassword: config.appPassword,
  });
  
  const skill = ${this.toPascalCase(skill.name.split('/')[1])}Skill(config.skillConfig);
  
  const toolHandlers: Record<string, (text: string) => Promise<any>> = {
${skill.tools.map(tool => `    "${tool.name}": (text) => skill.tools["${tool.name}"].execute({ input: text }),`).join('\n')}
  };

  return async (context: TurnContext) => {
    if (context.activity.type === ActivityTypes.Message) {
      const text = context.activity.text?.trim() || '';
      const [command, ...args] = text.split(' ');
      
      const handler = toolHandlers[command];
      if (handler) {
        try {
          const result = await handler(args.join(' '));
          await context.sendActivity(JSON.stringify(result, null, 2));
        } catch (error) {
          await context.sendActivity(\`Error: \${error.message}\`);
        }
      } else {
        await context.sendActivity('Available commands: ${skill.tools.map(t => t.name).join(', ')}');
      }
    }
  };
}
`.trim();

    const setupInstructions = `
## Microsoft Teams Setup Instructions

1. Register a Bot at https://dev.botframework.com/bots/new
2. Configure the messaging endpoint
3. Add the bot to Teams via App Studio
4. Available commands: ${skill.tools.map(t => t.name).join(', ')}
`.trim();

    return { code, setupInstructions };
  }

  async generateDiscordAdapter(skillId: string): Promise<{ code: string; setupInstructions: string }> {
    const skill = await this.getSkillManifest(skillId);

    const code = `
// Discord Adapter for ${skill.name}
import { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder } from 'discord.js';
import { ${this.toPascalCase(skill.name.split('/')[1])}Skill } from "${skill.name}";

export async function createDiscordBot(config: {
  token: string;
  clientId: string;
  skillConfig: any;
}) {
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });
  const skill = ${this.toPascalCase(skill.name.split('/')[1])}Skill(config.skillConfig);
  
  // Register slash commands
  const commands = [
${skill.tools.map(tool => `    new SlashCommandBuilder()
      .setName('${tool.name.replace(/_/g, '-').toLowerCase()}')
      .setDescription('${tool.description.substring(0, 100)}')
      .addStringOption(option => 
        option.setName('input').setDescription('Input for the command').setRequired(true)
      ),`).join('\n')}
  ].map(cmd => cmd.toJSON());
  
  const rest = new REST({ version: '10' }).setToken(config.token);
  await rest.put(Routes.applicationCommands(config.clientId), { body: commands });
  
  client.on('interactionCreate', async (interaction) => {
    if (!interaction.isChatInputCommand()) return;
    
    const toolName = interaction.commandName.replace(/-/g, '_');
    const input = interaction.options.getString('input', true);
    
    await interaction.deferReply();
    
    try {
      const result = await skill.tools[toolName].execute({ input });
      await interaction.editReply({ content: \`\\\`\\\`\\\`json\\n\${JSON.stringify(result, null, 2)}\\n\\\`\\\`\\\`\` });
    } catch (error) {
      await interaction.editReply({ content: \`Error: \${error.message}\` });
    }
  });
  
  await client.login(config.token);
  return client;
}
`.trim();

    const setupInstructions = `
## Discord Setup Instructions

1. Create a Discord Application at https://discord.com/developers/applications
2. Add a Bot to the application
3. Copy the Bot Token and Client ID
4. Enable required intents (if needed)
5. Invite the bot to your server with slash command permissions
6. Available commands: ${skill.tools.map(t => '/' + t.name.replace(/_/g, '-').toLowerCase()).join(', ')}
`.trim();

    return { code, setupInstructions };
  }

  // Custom Adapter SDK Template
  generateCustomAdapterSDK(): string {
    return `
// SkillForge Custom Adapter SDK
// Use this template to create adapters for custom platforms

import { z } from 'zod';

/**
 * Base interface for SkillForge tool
 */
export interface SkillForgeTool {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description?: string }>;
    required?: string[];
  };
  execute: (params: Record<string, unknown>) => Promise<unknown>;
}

/**
 * Base interface for SkillForge skill
 */
export interface SkillForgeSkill {
  name: string;
  version: string;
  description: string;
  tools: Record<string, SkillForgeTool>;
}

/**
 * Configuration schema for your adapter
 */
export const AdapterConfigSchema = z.object({
  // Add your platform-specific configuration here
  apiKey: z.string().optional(),
  endpoint: z.string().url().optional(),
  // ... other config fields
});

export type AdapterConfig = z.infer<typeof AdapterConfigSchema>;

/**
 * Base class for creating custom adapters
 */
export abstract class SkillForgeAdapter<TPlatformConfig = unknown> {
  protected skill: SkillForgeSkill;
  protected config: AdapterConfig;
  protected platformConfig: TPlatformConfig;

  constructor(skill: SkillForgeSkill, config: AdapterConfig, platformConfig: TPlatformConfig) {
    this.skill = skill;
    this.config = AdapterConfigSchema.parse(config);
    this.platformConfig = platformConfig;
  }

  /**
   * Initialize the adapter (connect to platform, register commands, etc.)
   */
  abstract initialize(): Promise<void>;

  /**
   * Handle incoming requests from the platform
   */
  abstract handleRequest(request: unknown): Promise<unknown>;

  /**
   * Transform skill tool calls into platform-specific format
   */
  protected async invokeTool(toolName: string, params: Record<string, unknown>): Promise<unknown> {
    const tool = this.skill.tools[toolName];
    if (!tool) {
      throw new Error(\`Tool not found: \${toolName}\`);
    }
    return await tool.execute(params);
  }

  /**
   * List available tools
   */
  listTools(): Array<{ name: string; description: string }> {
    return Object.values(this.skill.tools).map(t => ({
      name: t.name,
      description: t.description,
    }));
  }

  /**
   * Cleanup resources
   */
  abstract cleanup(): Promise<void>;
}

/**
 * Example: Custom webhook adapter
 */
export class WebhookAdapter extends SkillForgeAdapter<{ webhookUrl: string }> {
  async initialize(): Promise<void> {
    // Register webhook endpoints
    console.log(\`Webhook adapter initialized for \${this.skill.name}\`);
  }

  async handleRequest(request: { tool: string; params: Record<string, unknown> }): Promise<unknown> {
    return await this.invokeTool(request.tool, request.params);
  }

  async cleanup(): Promise<void> {
    // Cleanup webhook registrations
  }
}
`.trim();
  }

  async validateAdapter(adapterId: string): Promise<{
    valid: boolean;
    errors: string[];
    warnings: string[];
  }> {
    const adapter = await prisma.customPlatformAdapter.findUnique({
      where: { id: adapterId },
    });

    if (!adapter) {
      throw Errors.notFound('Adapter not found');
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    // Basic code validation
    try {
      new Function(adapter.adapterCode);
    } catch (e) {
      errors.push(`Syntax error in adapter code: ${(e as Error).message}`);
    }

    // Check for required exports
    if (!adapter.adapterCode.includes('export')) {
      warnings.push('Adapter code should export functions or classes');
    }

    // Check config schema
    if (adapter.configSchema) {
      try {
        JSON.parse(JSON.stringify(adapter.configSchema));
      } catch {
        errors.push('Invalid config schema JSON');
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  private async getSkillManifest(skillId: string): Promise<SkillManifest> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        versions: { orderBy: { publishedAt: 'desc' }, take: 1 },
      },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.notFound('Skill not found');
    }

    return skill.versions[0].manifest as unknown as SkillManifest;
  }
}

// Types
export interface CreatePlatformAdapterInput {
  name: string;
  platform: string;
  description?: string;
  version?: string;
  adapterCode: string;
  configSchema?: Record<string, unknown>;
  authType?: AdapterAuthType;
  authConfigSchema?: Record<string, unknown>;
  isPublic?: boolean;
  authorId?: string;
}

export type AdapterAuthType = 'NONE' | 'API_KEY' | 'OAUTH2' | 'BASIC' | 'CUSTOM';

export interface PlatformAdapterDetail {
  id: string;
  name: string;
  platform: string;
  description?: string;
  version: string;
  adapterCode: string;
  configSchema?: Record<string, unknown>;
  authType: AdapterAuthType;
  authConfigSchema?: Record<string, unknown>;
  isPublic: boolean;
  author: {
    username: string;
    displayName: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

export const adaptersService = new AdaptersService();

// Export focused services for new code
export { frameworkAdapterService, FrameworkAdapterService } from './framework-adapter-service';
export { platformAdapterService, PlatformAdapterService } from './platform-adapter-service';
export { customAdapterService, CustomAdapterService } from './custom-adapter-service';
