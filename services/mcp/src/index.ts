/**
 * MCP Service - Main Entry Point
 * Provides both server (expose skills) and client (consume external MCP) capabilities
 */

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { z } from 'zod';
import { MCPServer } from './server';
import { MCPClientRegistry, mcpClientRegistry } from './client';
import type {
  MCPServerConfig,
  MCPServerInstance,
  MCPClientConfig,
  ExternalMCPServer,
  MCPTool,
  MCPResource,
  MCPPrompt,
  CallToolResponse,
  ReadResourceResponse,
  GetPromptResponse,
} from './types';

const logger = createChildLogger('mcp-service');

// ============================================================================
// Input Validation Schemas
// ============================================================================

export const CreateMCPServerSchema = z.object({
  name: z.string().min(1).max(100),
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  transport: z.enum(['stdio', 'http', 'websocket']),
  skillIds: z.array(z.string().uuid()).optional(),
  instructions: z.string().max(5000).optional(),
});

export const RegisterExternalServerSchema = z.object({
  serverUrl: z.string().url(),
  transport: z.enum(['stdio', 'http', 'websocket']),
  capabilities: z.object({
    tools: z.boolean().optional(),
    resources: z.boolean().optional(),
    prompts: z.boolean().optional(),
  }).optional(),
});

export const CallToolSchema = z.object({
  serverId: z.string().uuid(),
  toolName: z.string().min(1),
  arguments: z.record(z.unknown()).optional(),
});

export const ReadResourceSchema = z.object({
  serverId: z.string().uuid(),
  uri: z.string().min(1),
});

export const GetPromptSchema = z.object({
  serverId: z.string().uuid(),
  promptName: z.string().min(1),
  arguments: z.record(z.string()).optional(),
});

// ============================================================================
// MCP Service
// ============================================================================

export class MCPService {
  private servers: Map<string, MCPServer> = new Map();
  private clientRegistry: MCPClientRegistry;

  constructor() {
    this.clientRegistry = mcpClientRegistry;
  }

  // ============================================================================
  // Server Management
  // ============================================================================

  async createServer(input: z.infer<typeof CreateMCPServerSchema>): Promise<MCPServerInstance> {
    const validated = CreateMCPServerSchema.parse(input);

    const config: MCPServerConfig = {
      name: validated.name,
      version: validated.version,
      transport: validated.transport,
      instructions: validated.instructions,
    };

    const server = new MCPServer(config);
    await server.start();

    // Add skills if specified
    if (validated.skillIds) {
      for (const skillId of validated.skillIds) {
        await server.addSkill(skillId);
      }
    }

    const status = server.getStatus();
    this.servers.set(status.id, server);

    // Persist to database
    const transportMap = { stdio: 'STDIO', http: 'HTTP', websocket: 'WEBSOCKET' } as const;
    await prisma.mCPServerInstance.create({
      data: {
        id: status.id,
        name: config.name,
        version: config.version,
        transport: transportMap[config.transport as keyof typeof transportMap],
        status: 'RUNNING',
        skillIds: validated.skillIds || [],
        instructions: config.instructions,
        startedAt: new Date(),
      },
    });

    logger.info({ serverId: status.id, name: config.name }, 'Created MCP server');
    return status;
  }

  async stopServer(serverId: string): Promise<void> {
    const server = this.servers.get(serverId);
    if (!server) {
      throw Errors.notFound('MCP server not found');
    }

    await server.stop();
    this.servers.delete(serverId);

    // Update database
    await prisma.mCPServerInstance.update({
      where: { id: serverId },
      data: {
        status: 'STOPPED',
        stoppedAt: new Date(),
      },
    });

    logger.info({ serverId }, 'Stopped MCP server');
  }

  async getServerStatus(serverId: string): Promise<MCPServerInstance> {
    const server = this.servers.get(serverId);
    if (!server) {
      throw Errors.notFound('MCP server not found');
    }

    return server.getStatus();
  }

  async listServers(): Promise<MCPServerInstance[]> {
    return Array.from(this.servers.values()).map(s => s.getStatus());
  }

  async addSkillToServer(serverId: string, skillId: string): Promise<void> {
    const server = this.servers.get(serverId);
    if (!server) {
      throw Errors.notFound('MCP server not found');
    }

    await server.addSkill(skillId);

    // Update database - get current skillIds and append
    const current = await prisma.mCPServerInstance.findUnique({
      where: { id: serverId },
      select: { skillIds: true },
    });
    
    await prisma.mCPServerInstance.update({
      where: { id: serverId },
      data: {
        skillIds: [...(current?.skillIds || []), skillId],
      },
    });

    logger.info({ serverId, skillId }, 'Added skill to MCP server');
  }

  async removeSkillFromServer(serverId: string, skillId: string): Promise<void> {
    const server = this.servers.get(serverId);
    if (!server) {
      throw Errors.notFound('MCP server not found');
    }

    await server.removeSkill(skillId);

    // Update database - get current skillIds and remove
    const current = await prisma.mCPServerInstance.findUnique({
      where: { id: serverId },
      select: { skillIds: true },
    });
    
    await prisma.mCPServerInstance.update({
      where: { id: serverId },
      data: {
        skillIds: (current?.skillIds || []).filter(id => id !== skillId),
      },
    });

    logger.info({ serverId, skillId }, 'Removed skill from MCP server');
  }

  // ============================================================================
  // External Server Registration (Client Mode)
  // ============================================================================

  async registerExternalServer(
    input: z.infer<typeof RegisterExternalServerSchema>
  ): Promise<ExternalMCPServer> {
    const validated = RegisterExternalServerSchema.parse(input);

    const config: MCPClientConfig = {
      serverUrl: validated.serverUrl,
      transport: validated.transport,
      capabilities: validated.capabilities,
    };

    const serverInfo = await this.clientRegistry.registerServer(config);
    logger.info({ serverId: serverInfo.id, url: validated.serverUrl }, 'Registered external MCP server');
    
    return serverInfo;
  }

  async unregisterExternalServer(serverId: string): Promise<void> {
    await this.clientRegistry.unregisterServer(serverId);
    logger.info({ serverId }, 'Unregistered external MCP server');
  }

  async listExternalServers(): Promise<ExternalMCPServer[]> {
    return this.clientRegistry.getAllServers();
  }

  async syncExternalServers(): Promise<void> {
    await this.clientRegistry.syncAllServers();
    logger.info('Synced all external MCP servers');
  }

  // ============================================================================
  // Tool Operations
  // ============================================================================

  async listAllTools(): Promise<{ internal: MCPTool[]; external: MCPTool[] }> {
    const internal: MCPTool[] = [];
    const external: MCPTool[] = [];

    // Get tools from internal servers
    for (const server of this.servers.values()) {
      const status = server.getStatus();
      // Tools are exposed via the server's skill mappings
      for (const skillId of status.skills) {
        const skill = await prisma.skill.findUnique({
          where: { id: skillId },
          include: { versions: { orderBy: { publishedAt: 'desc' }, take: 1 } },
        });

        if (skill?.versions[0]?.manifest) {
          const manifest = skill.versions[0].manifest as { tools?: MCPTool[] };
          if (manifest.tools) {
            internal.push(...manifest.tools);
          }
        }
      }
    }

    // Get tools from external servers
    for (const serverInfo of this.clientRegistry.getAllServers()) {
      external.push(...serverInfo.tools);
    }

    return { internal, external };
  }

  async callTool(input: z.infer<typeof CallToolSchema>): Promise<CallToolResponse> {
    const { serverId, toolName, arguments: args } = CallToolSchema.parse(input);

    // Try internal server first
    const internalServer = this.servers.get(serverId);
    if (internalServer) {
      const response = await internalServer.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name: toolName, arguments: args },
      });

      if (response.error) {
        throw Errors.internal(`Tool execution failed: ${response.error.message}`);
      }

      return response.result as CallToolResponse;
    }

    // Try external server
    const client = this.clientRegistry.getClient(serverId);
    if (client) {
      return await client.callTool(toolName, args);
    }

    throw Errors.notFound('Server not found');
  }

  // ============================================================================
  // Resource Operations
  // ============================================================================

  async listAllResources(): Promise<{ internal: MCPResource[]; external: MCPResource[] }> {
    const internal: MCPResource[] = [];
    const external: MCPResource[] = [];

    // Get resources from internal servers (skill metadata, docs, etc.)
    for (const server of this.servers.values()) {
      const status = server.getStatus();
      for (const skillId of status.skills) {
        internal.push(
          {
            uri: `skillforge://skills/${skillId}/manifest`,
            name: `Skill ${skillId} Manifest`,
            mimeType: 'application/json',
          },
          {
            uri: `skillforge://skills/${skillId}/documentation`,
            name: `Skill ${skillId} Documentation`,
            mimeType: 'text/markdown',
          }
        );
      }
    }

    // Get resources from external servers
    for (const serverInfo of this.clientRegistry.getAllServers()) {
      external.push(...serverInfo.resources);
    }

    return { internal, external };
  }

  async readResource(input: z.infer<typeof ReadResourceSchema>): Promise<ReadResourceResponse> {
    const { serverId, uri } = ReadResourceSchema.parse(input);

    // Try internal server first
    const internalServer = this.servers.get(serverId);
    if (internalServer) {
      const response = await internalServer.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'resources/read',
        params: { uri },
      });

      if (response.error) {
        throw Errors.internal(`Resource read failed: ${response.error.message}`);
      }

      return response.result as ReadResourceResponse;
    }

    // Try external server
    const client = this.clientRegistry.getClient(serverId);
    if (client) {
      return await client.readResource(uri);
    }

    throw Errors.notFound('Server not found');
  }

  // ============================================================================
  // Prompt Operations
  // ============================================================================

  async listAllPrompts(): Promise<{ internal: MCPPrompt[]; external: MCPPrompt[] }> {
    const internal: MCPPrompt[] = [
      {
        name: 'skill_discovery',
        description: 'Find skills that match specific requirements',
        arguments: [
          { name: 'query', description: 'What capabilities are you looking for?', required: true },
        ],
      },
      {
        name: 'skill_comparison',
        description: 'Compare multiple skills',
        arguments: [
          { name: 'skills', description: 'Comma-separated list of skill names', required: true },
        ],
      },
      {
        name: 'skill_usage_guide',
        description: 'Get a usage guide for a skill',
        arguments: [
          { name: 'skill', description: 'The skill name', required: true },
        ],
      },
    ];

    const external: MCPPrompt[] = [];

    // Get prompts from external servers
    for (const serverInfo of this.clientRegistry.getAllServers()) {
      external.push(...serverInfo.prompts);
    }

    return { internal, external };
  }

  async getPrompt(input: z.infer<typeof GetPromptSchema>): Promise<GetPromptResponse> {
    const { serverId, promptName, arguments: args } = GetPromptSchema.parse(input);

    // Try internal server first
    const internalServer = this.servers.get(serverId);
    if (internalServer) {
      const response = await internalServer.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'prompts/get',
        params: { name: promptName, arguments: args },
      });

      if (response.error) {
        throw Errors.internal(`Prompt get failed: ${response.error.message}`);
      }

      return response.result as GetPromptResponse;
    }

    // Try external server
    const client = this.clientRegistry.getClient(serverId);
    if (client) {
      return await client.getPrompt(promptName, args);
    }

    throw Errors.notFound('Server not found');
  }

  // ============================================================================
  // Skill-to-MCP Conversion
  // ============================================================================

  async convertSkillToMCPServer(skillId: string): Promise<MCPServerInstance> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: { versions: { orderBy: { publishedAt: 'desc' }, take: 1 } },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.notFound('Skill not found');
    }

    const manifest = skill.versions[0].manifest as { name?: string; version?: string; description?: string };

    return this.createServer({
      name: manifest.name || skill.name,
      version: manifest.version || '1.0.0',
      transport: 'http',
      skillIds: [skillId],
      instructions: skill.description || undefined,
    });
  }

  async importMCPToolsAsSkill(
    serverId: string,
    skillName: string,
    authorId: string
  ): Promise<string> {
    const client = this.clientRegistry.getClient(serverId);
    if (!client) {
      throw Errors.notFound('External MCP server not found');
    }

    const serverInfo = client.getServerInfo();
    if (!serverInfo) {
      throw Errors.validation('Server not connected');
    }

    // Extract namespace and package name from skill name
    const namespace = skillName.split('/')[0].replace('@', '') || 'mcp';
    const packageName = skillName.split('/')[1] || skillName.replace(/[^a-z0-9-]/gi, '-').toLowerCase();

    // Create a new skill from MCP tools
    const skill = await prisma.skill.create({
      data: {
        name: skillName,
        namespace,
        packageName,
        description: `Imported from MCP server: ${serverInfo.name}`,
        authorId,
        category: 'INTEGRATIONS',
      },
    });

    // Create version separately (with required fields)
    await prisma.skillVersion.create({
      data: {
        skillId: skill.id,
        version: '1.0.0',
        manifest: {
          name: skillName,
          version: '1.0.0',
          description: `MCP tools from ${serverInfo.name}`,
          tools: serverInfo.tools.map(t => ({
            name: t.name,
            description: t.description,
            parameters: t.inputSchema,
          })),
        } as object,
        packageUrl: 'placeholder://mcp-import',
        packageSize: 0,
        checksum: 'mcp-import',
        sdkVersion: '1.0.0',
        changelog: `Initial import from MCP server ${serverInfo.name}`,
        publishedAt: new Date(),
      },
    });

    logger.info(
      { skillId: skill.id, serverId, toolCount: serverInfo.tools.length },
      'Imported MCP tools as skill'
    );

    return skill.id;
  }
}

export const mcpService = new MCPService();

// Re-export types and classes
export * from './types';
export { MCPServer } from './server';
export { MCPClient, MCPClientRegistry, mcpClientRegistry } from './client';
export { createTransport, HTTPTransport, WebSocketTransport } from './transport';
