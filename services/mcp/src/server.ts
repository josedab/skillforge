/**
 * MCP Server Implementation
 * Exposes SkillForge skills as MCP-compliant tools, resources, and prompts
 */

import { v4 as uuidv4 } from 'uuid';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import type {
  MCPServerConfig,
  MCPConnectionInfo,
  MCPServerInstance,
  MCPTool,
  MCPResource,
  MCPPrompt,
  JsonRpcRequest,
  JsonRpcResponse,
  InitializeRequest,
  InitializeResponse,
  ListToolsResponse,
  CallToolRequest,
  CallToolResponse,
  ListResourcesResponse,
  ReadResourceRequest,
  ReadResourceResponse,
  ListPromptsResponse,
  GetPromptRequest,
  GetPromptResponse,
  ServerCapabilities,
  SkillMCPMapping,
} from './types';
import {
  JsonRpcRequestSchema,
  InitializeRequestSchema,
  CallToolRequestSchema,
  ReadResourceRequestSchema,
  GetPromptRequestSchema,
  ErrorCodes,
} from './types';

const logger = createChildLogger('mcp-server');

const MCP_PROTOCOL_VERSION = '2024-11-05';

interface SkillManifest {
  name: string;
  version: string;
  description: string;
  tools: Array<{
    name: string;
    description: string;
    parameters: {
      type: string;
      properties?: Record<string, { type: string; description?: string; enum?: string[] }>;
      required?: string[];
    };
  }>;
}

export class MCPServer {
  private id: string;
  private config: MCPServerConfig;
  private connections: Map<string, MCPConnectionInfo> = new Map();
  private skillMappings: Map<string, SkillMCPMapping> = new Map();
  private status: MCPServerInstance['status'] = 'stopped';
  private startedAt?: Date;

  constructor(config: MCPServerConfig) {
    this.id = uuidv4();
    this.config = {
      ...config,
      capabilities: config.capabilities || {
        tools: { listChanged: true },
        resources: { subscribe: true, listChanged: true },
        prompts: { listChanged: true },
        logging: {},
      },
    };
  }

  async start(): Promise<void> {
    if (this.status === 'running') {
      logger.warn({ serverId: this.id }, 'Server already running');
      return;
    }

    this.status = 'starting';
    logger.info({ serverId: this.id, config: this.config }, 'Starting MCP server');

    try {
      await this.loadSkillMappings();
      this.status = 'running';
      this.startedAt = new Date();
      logger.info({ serverId: this.id }, 'MCP server started successfully');
    } catch (error) {
      this.status = 'error';
      logger.error({ serverId: this.id, error }, 'Failed to start MCP server');
      throw error;
    }
  }

  async stop(): Promise<void> {
    if (this.status === 'stopped') {
      return;
    }

    this.status = 'stopping';
    logger.info({ serverId: this.id }, 'Stopping MCP server');

    // Close all connections
    for (const [sessionId] of this.connections) {
      await this.closeConnection(sessionId);
    }

    this.status = 'stopped';
    this.startedAt = undefined;
    logger.info({ serverId: this.id }, 'MCP server stopped');
  }

  getStatus(): MCPServerInstance {
    return {
      id: this.id,
      config: this.config,
      skills: Array.from(this.skillMappings.keys()),
      connections: Array.from(this.connections.values()),
      status: this.status,
      startedAt: this.startedAt,
    };
  }

  async handleRequest(request: unknown, sessionId?: string): Promise<JsonRpcResponse> {
    const parseResult = JsonRpcRequestSchema.safeParse(request);
    
    if (!parseResult.success) {
      return this.createErrorResponse(undefined, ErrorCodes.INVALID_REQUEST, 'Invalid JSON-RPC request');
    }

    const rpcRequest = parseResult.data;

    try {
      const result = await this.routeRequest(rpcRequest, sessionId);
      return {
        jsonrpc: '2.0',
        id: rpcRequest.id,
        result,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorCode = this.getErrorCode(error);
      return this.createErrorResponse(rpcRequest.id, errorCode, errorMessage);
    }
  }

  private async routeRequest(request: JsonRpcRequest, sessionId?: string): Promise<unknown> {
    const { method, params } = request;

    switch (method) {
      // Lifecycle
      case 'initialize':
        return this.handleInitialize(params as InitializeRequest, sessionId);
      case 'initialized':
        return this.handleInitialized(sessionId);
      case 'ping':
        return {};

      // Tools
      case 'tools/list':
        return this.handleListTools(params as { cursor?: string });
      case 'tools/call':
        return this.handleCallTool(params as CallToolRequest, sessionId);

      // Resources
      case 'resources/list':
        return this.handleListResources(params as { cursor?: string });
      case 'resources/read':
        return this.handleReadResource(params as ReadResourceRequest);
      case 'resources/templates/list':
        return this.handleListResourceTemplates(params as { cursor?: string });
      case 'resources/subscribe':
        return this.handleSubscribeResource(params as { uri: string }, sessionId);
      case 'resources/unsubscribe':
        return this.handleUnsubscribeResource(params as { uri: string }, sessionId);

      // Prompts
      case 'prompts/list':
        return this.handleListPrompts(params as { cursor?: string });
      case 'prompts/get':
        return this.handleGetPrompt(params as GetPromptRequest);

      // Logging
      case 'logging/setLevel':
        return this.handleSetLogLevel(params as { level: string });

      default:
        throw Errors.notFound(`Unknown method: ${method}`);
    }
  }

  // ============================================================================
  // Lifecycle Handlers
  // ============================================================================

  private async handleInitialize(params: InitializeRequest, sessionId?: string): Promise<InitializeResponse> {
    const parseResult = InitializeRequestSchema.safeParse(params);
    if (!parseResult.success) {
      throw Errors.validation('Invalid initialize params');
    }

    const { clientInfo, capabilities: clientCapabilities } = parseResult.data;
    const newSessionId = sessionId || uuidv4();

    const connectionInfo: MCPConnectionInfo = {
      sessionId: newSessionId,
      clientInfo,
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: this.negotiateCapabilities(clientCapabilities),
      connectedAt: new Date(),
    };

    this.connections.set(newSessionId, connectionInfo);

    logger.info({ sessionId: newSessionId, clientInfo }, 'MCP client connected');

    return {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: this.config.capabilities!,
      serverInfo: {
        name: this.config.name,
        version: this.config.version,
      },
      instructions: this.config.instructions,
    };
  }

  private async handleInitialized(sessionId?: string): Promise<Record<string, never>> {
    if (sessionId) {
      logger.debug({ sessionId }, 'Client initialization complete');
    }
    return {};
  }

  // ============================================================================
  // Tools Handlers
  // ============================================================================

  private async handleListTools(params?: { cursor?: string }): Promise<ListToolsResponse> {
    const tools: MCPTool[] = [];

    for (const mapping of this.skillMappings.values()) {
      tools.push(...mapping.tools);
    }

    // Simple pagination
    const pageSize = 100;
    const startIndex = params?.cursor ? parseInt(params.cursor, 10) : 0;
    const pagedTools = tools.slice(startIndex, startIndex + pageSize);
    const nextCursor = startIndex + pageSize < tools.length 
      ? String(startIndex + pageSize) 
      : undefined;

    return { tools: pagedTools, nextCursor };
  }

  private async handleCallTool(params: CallToolRequest, sessionId?: string): Promise<CallToolResponse> {
    const parseResult = CallToolRequestSchema.safeParse(params);
    if (!parseResult.success) {
      throw Errors.validation('Invalid tool call params');
    }

    const { name, arguments: args } = parseResult.data;
    
    // Find the skill that provides this tool
    let skillMapping: SkillMCPMapping | undefined;
    let tool: MCPTool | undefined;

    for (const mapping of this.skillMappings.values()) {
      tool = mapping.tools.find(t => t.name === name);
      if (tool) {
        skillMapping = mapping;
        break;
      }
    }

    if (!skillMapping || !tool) {
      throw Errors.notFound(`Tool not found: ${name}`);
    }

    logger.info({ sessionId, tool: name, skillId: skillMapping.skillId }, 'Executing MCP tool');

    try {
      // Execute the tool via the skill
      const result = await this.executeSkillTool(skillMapping.skillId, name, args || {});
      
      // Log the execution
      await this.logToolExecution(skillMapping.skillId, name, sessionId, true);

      return {
        content: [{
          type: 'text',
          text: typeof result === 'string' ? result : JSON.stringify(result, null, 2),
        }],
      };
    } catch (error) {
      await this.logToolExecution(skillMapping.skillId, name, sessionId, false, error);
      
      return {
        content: [{
          type: 'text',
          text: `Error executing tool: ${error instanceof Error ? error.message : 'Unknown error'}`,
        }],
        isError: true,
      };
    }
  }

  // ============================================================================
  // Resources Handlers
  // ============================================================================

  private async handleListResources(params?: { cursor?: string }): Promise<ListResourcesResponse> {
    const resources: MCPResource[] = [];

    for (const mapping of this.skillMappings.values()) {
      resources.push(...mapping.resources);
    }

    // Add dynamic resources for skill metadata
    for (const mapping of this.skillMappings.values()) {
      resources.push({
        uri: `skillforge://skills/${mapping.skillId}/manifest`,
        name: `${mapping.skillName} Manifest`,
        description: `Skill manifest and configuration for ${mapping.skillName}`,
        mimeType: 'application/json',
      });

      resources.push({
        uri: `skillforge://skills/${mapping.skillId}/documentation`,
        name: `${mapping.skillName} Documentation`,
        description: `API documentation for ${mapping.skillName}`,
        mimeType: 'text/markdown',
      });
    }

    const pageSize = 100;
    const startIndex = params?.cursor ? parseInt(params.cursor, 10) : 0;
    const pagedResources = resources.slice(startIndex, startIndex + pageSize);
    const nextCursor = startIndex + pageSize < resources.length 
      ? String(startIndex + pageSize) 
      : undefined;

    return { resources: pagedResources, nextCursor };
  }

  private async handleReadResource(params: ReadResourceRequest): Promise<ReadResourceResponse> {
    const parseResult = ReadResourceRequestSchema.safeParse(params);
    if (!parseResult.success) {
      throw Errors.validation('Invalid resource read params');
    }

    const { uri } = parseResult.data;

    // Handle skillforge:// URIs
    if (uri.startsWith('skillforge://skills/')) {
      return this.readSkillResource(uri);
    }

    // Look for custom resources in skill mappings
    for (const mapping of this.skillMappings.values()) {
      const resource = mapping.resources.find(r => r.uri === uri);
      if (resource) {
        const content = await this.fetchResourceContent(mapping.skillId, uri);
        return {
          contents: [{
            uri,
            mimeType: resource.mimeType,
            text: content,
          }],
        };
      }
    }

    throw Errors.notFound(`Resource not found: ${uri}`);
  }

  private async readSkillResource(uri: string): Promise<ReadResourceResponse> {
    const match = uri.match(/^skillforge:\/\/skills\/([^/]+)\/(.+)$/);
    if (!match) {
      throw Errors.validation(`Invalid skillforge URI: ${uri}`);
    }

    const [, skillId, resourceType] = match;
    const mapping = this.skillMappings.get(skillId);
    
    if (!mapping) {
      throw Errors.notFound(`Skill not found: ${skillId}`);
    }

    let content: string;
    let mimeType: string;

    switch (resourceType) {
      case 'manifest':
        const skill = await prisma.skill.findUnique({
          where: { id: skillId },
          include: { versions: { orderBy: { publishedAt: 'desc' }, take: 1 } },
        });
        content = JSON.stringify(skill?.versions[0]?.manifest || {}, null, 2);
        mimeType = 'application/json';
        break;

      case 'documentation':
        content = await this.generateSkillDocumentation(mapping);
        mimeType = 'text/markdown';
        break;

      default:
        throw Errors.notFound(`Unknown resource type: ${resourceType}`);
    }

    return {
      contents: [{
        uri,
        mimeType,
        text: content,
      }],
    };
  }

  private async handleListResourceTemplates(_params?: { cursor?: string }): Promise<{ resourceTemplates: Array<{ uriTemplate: string; name: string; description?: string; mimeType?: string }>; nextCursor?: string }> {
    return {
      resourceTemplates: [
        {
          uriTemplate: 'skillforge://skills/{skillId}/manifest',
          name: 'Skill Manifest',
          description: 'Get the manifest for a specific skill',
          mimeType: 'application/json',
        },
        {
          uriTemplate: 'skillforge://skills/{skillId}/documentation',
          name: 'Skill Documentation',
          description: 'Get the API documentation for a specific skill',
          mimeType: 'text/markdown',
        },
        {
          uriTemplate: 'skillforge://skills/{skillId}/analytics',
          name: 'Skill Analytics',
          description: 'Get usage analytics for a specific skill',
          mimeType: 'application/json',
        },
      ],
    };
  }

  private async handleSubscribeResource(params: { uri: string }, sessionId?: string): Promise<Record<string, never>> {
    logger.debug({ sessionId, uri: params.uri }, 'Resource subscription requested');
    // Resource subscription tracking would be implemented here
    return {};
  }

  private async handleUnsubscribeResource(params: { uri: string }, sessionId?: string): Promise<Record<string, never>> {
    logger.debug({ sessionId, uri: params.uri }, 'Resource unsubscription requested');
    return {};
  }

  // ============================================================================
  // Prompts Handlers
  // ============================================================================

  private async handleListPrompts(params?: { cursor?: string }): Promise<ListPromptsResponse> {
    const prompts: MCPPrompt[] = [];

    for (const mapping of this.skillMappings.values()) {
      prompts.push(...mapping.prompts);
    }

    // Add built-in SkillForge prompts
    prompts.push(
      {
        name: 'skill_discovery',
        description: 'Find skills that match specific requirements',
        arguments: [
          { name: 'query', description: 'What capabilities are you looking for?', required: true },
          { name: 'category', description: 'Optional category filter' },
        ],
      },
      {
        name: 'skill_comparison',
        description: 'Compare multiple skills for a given use case',
        arguments: [
          { name: 'skills', description: 'Comma-separated list of skill names to compare', required: true },
          { name: 'criteria', description: 'Criteria to compare (features, performance, pricing)' },
        ],
      },
      {
        name: 'skill_usage_guide',
        description: 'Get a step-by-step guide for using a skill',
        arguments: [
          { name: 'skill', description: 'The skill name', required: true },
          { name: 'useCase', description: 'Specific use case to focus on' },
        ],
      }
    );

    const pageSize = 100;
    const startIndex = params?.cursor ? parseInt(params.cursor, 10) : 0;
    const pagedPrompts = prompts.slice(startIndex, startIndex + pageSize);
    const nextCursor = startIndex + pageSize < prompts.length 
      ? String(startIndex + pageSize) 
      : undefined;

    return { prompts: pagedPrompts, nextCursor };
  }

  private async handleGetPrompt(params: GetPromptRequest): Promise<GetPromptResponse> {
    const parseResult = GetPromptRequestSchema.safeParse(params);
    if (!parseResult.success) {
      throw Errors.validation('Invalid prompt get params');
    }

    const { name, arguments: promptArgs } = parseResult.data;

    // Check for skill-specific prompts first
    for (const mapping of this.skillMappings.values()) {
      const prompt = mapping.prompts.find(p => p.name === name);
      if (prompt) {
        return this.generateSkillPrompt(mapping, prompt, promptArgs || {});
      }
    }

    // Handle built-in prompts
    switch (name) {
      case 'skill_discovery':
        return this.generateDiscoveryPrompt(promptArgs || {});
      case 'skill_comparison':
        return this.generateComparisonPrompt(promptArgs || {});
      case 'skill_usage_guide':
        return this.generateUsageGuidePrompt(promptArgs || {});
      default:
        throw Errors.notFound(`Prompt not found: ${name}`);
    }
  }

  // ============================================================================
  // Logging Handler
  // ============================================================================

  private async handleSetLogLevel(params: { level: string }): Promise<Record<string, never>> {
    logger.info({ level: params.level }, 'Log level change requested');
    return {};
  }

  // ============================================================================
  // Skill Management
  // ============================================================================

  async loadSkillMappings(): Promise<void> {
    const skills = await prisma.skill.findMany({
      where: { publishedAt: { not: null } },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    this.skillMappings.clear();

    for (const skill of skills) {
      if (skill.versions.length === 0) continue;

      const manifest = skill.versions[0].manifest as unknown as SkillManifest;
      const mapping = this.createSkillMapping(skill.id, manifest);
      this.skillMappings.set(skill.id, mapping);
    }

    logger.info({ skillCount: this.skillMappings.size }, 'Loaded skill MCP mappings');
  }

  async addSkill(skillId: string): Promise<void> {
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
    const mapping = this.createSkillMapping(skillId, manifest);
    this.skillMappings.set(skillId, mapping);

    // Notify connected clients of tools change
    this.notifyToolsChanged();
  }

  async removeSkill(skillId: string): Promise<void> {
    this.skillMappings.delete(skillId);
    this.notifyToolsChanged();
  }

  private createSkillMapping(skillId: string, manifest: SkillManifest): SkillMCPMapping {
    const tools: MCPTool[] = (manifest.tools || []).map(tool => ({
      name: `${manifest.name.replace('@', '').replace('/', '_')}_${tool.name}`,
      description: tool.description,
      inputSchema: {
        type: 'object' as const,
        properties: Object.entries(tool.parameters.properties || {}).reduce((acc, [key, value]) => {
          acc[key] = {
            type: value.type,
            description: value.description,
            enum: value.enum,
          };
          return acc;
        }, {} as Record<string, { type: string; description?: string; enum?: string[] }>),
        required: tool.parameters.required,
      },
    }));

    // Create default resources for each skill
    const resources: MCPResource[] = [
      {
        uri: `skillforge://skills/${skillId}/manifest`,
        name: `${manifest.name} Manifest`,
        description: `Skill configuration and metadata`,
        mimeType: 'application/json',
      },
    ];

    // Create default prompts for each skill
    const prompts: MCPPrompt[] = [
      {
        name: `${manifest.name.replace('@', '').replace('/', '_')}_help`,
        description: `Get help using ${manifest.name}`,
        arguments: [
          { name: 'topic', description: 'Specific topic or tool to get help with' },
        ],
      },
    ];

    return {
      skillId,
      skillName: manifest.name,
      skillVersion: manifest.version,
      mcpServerId: this.id,
      tools,
      resources,
      prompts,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  }

  // ============================================================================
  // Tool Execution
  // ============================================================================

  private async executeSkillTool(
    skillId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<unknown> {
    // In production, this would delegate to the skill execution sandbox
    // For now, we simulate execution
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: { versions: { orderBy: { publishedAt: 'desc' }, take: 1 } },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    // Record the execution
    await prisma.skillDownload.create({
      data: {
        skillId,
        versionId: skill.versions[0]?.id || skillId,
        ipAddress: '127.0.0.1',
      },
    });

    // Return simulated result
    return {
      success: true,
      tool: toolName,
      args,
      executedAt: new Date().toISOString(),
      message: `Tool ${toolName} executed successfully`,
    };
  }

  private async logToolExecution(
    skillId: string,
    toolName: string,
    sessionId: string | undefined,
    success: boolean,
    error?: unknown
  ): Promise<void> {
    await prisma.skillEventLog.create({
      data: {
        skillId,
        eventType: 'TOOL_INVOCATION',
        eventData: {
          tool: toolName,
          sessionId,
          success,
          error: error instanceof Error ? error.message : undefined,
        },
      },
    });
  }

  // ============================================================================
  // Prompt Generation
  // ============================================================================

  private async generateSkillPrompt(
    mapping: SkillMCPMapping,
    _prompt: MCPPrompt,
    args: Record<string, string>
  ): Promise<GetPromptResponse> {
    const topic = args.topic || 'general usage';

    return {
      description: `Help guide for ${mapping.skillName}`,
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `I need help with ${mapping.skillName} regarding: ${topic}

Available tools:
${mapping.tools.map(t => `- ${t.name}: ${t.description}`).join('\n')}

Please provide guidance on how to use this skill effectively.`,
          },
        },
      ],
    };
  }

  private async generateDiscoveryPrompt(args: Record<string, string>): Promise<GetPromptResponse> {
    const query = args.query || 'general purpose skills';
    const category = args.category;

    const skills = await prisma.skill.findMany({
      where: {
        publishedAt: { not: null },
        ...(category && { category: category as 'INTEGRATIONS' | 'ANALYSIS' | 'CODE_GENERATION' | 'DOCUMENTATION' | 'TESTING' | 'DEVOPS' | 'DATA' | 'SECURITY' | 'OTHER' }),
      },
      take: 10,
      orderBy: { downloadCount: 'desc' },
    });

    return {
      description: 'Skill discovery assistance',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Help me find skills for: ${query}

Available skills:
${skills.map(s => `- ${s.name}: ${s.description} (${s.downloadCount} downloads)`).join('\n')}

Please recommend the most suitable skills for my needs.`,
          },
        },
      ],
    };
  }

  private async generateComparisonPrompt(args: Record<string, string>): Promise<GetPromptResponse> {
    const skillNames = (args.skills || '').split(',').map(s => s.trim());
    const criteria = args.criteria || 'features, pricing, popularity';

    const skills = await prisma.skill.findMany({
      where: { name: { in: skillNames } },
    });

    return {
      description: 'Skill comparison analysis',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Compare these skills based on ${criteria}:

${skills.map(s => `## ${s.name}
- Description: ${s.description}
- Downloads: ${s.downloadCount}
- Price: ${s.price ? `$${s.price}` : 'Free'}
`).join('\n')}

Provide a detailed comparison and recommendation.`,
          },
        },
      ],
    };
  }

  private async generateUsageGuidePrompt(args: Record<string, string>): Promise<GetPromptResponse> {
    const skillName = args.skill;
    const useCase = args.useCase || 'general usage';

    const skill = await prisma.skill.findFirst({
      where: { name: skillName },
      include: { versions: { orderBy: { publishedAt: 'desc' }, take: 1 } },
    });

    if (!skill) {
      return {
        description: 'Skill not found',
        messages: [
          {
            role: 'user',
            content: { type: 'text', text: `Skill "${skillName}" was not found. Please check the skill name.` },
          },
        ],
      };
    }

    const manifest = skill.versions[0]?.manifest as unknown as SkillManifest;

    return {
      description: `Usage guide for ${skillName}`,
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Create a step-by-step guide for using ${skillName} for ${useCase}.

Skill details:
- Version: ${manifest?.version || 'unknown'}
- Description: ${skill.description}
- Tools: ${manifest?.tools?.map(t => t.name).join(', ') || 'none'}

Please provide installation instructions, configuration, and usage examples.`,
          },
        },
      ],
    };
  }

  // ============================================================================
  // Helper Methods
  // ============================================================================

  private async generateSkillDocumentation(mapping: SkillMCPMapping): Promise<string> {
    const skill = await prisma.skill.findUnique({
      where: { id: mapping.skillId },
      include: { versions: { orderBy: { publishedAt: 'desc' }, take: 1 } },
    });

    return `# ${mapping.skillName}

Version: ${mapping.skillVersion}

## Description
${skill?.description || 'No description available.'}

## Tools

${mapping.tools.map(tool => `### ${tool.name}
${tool.description}

**Parameters:**
${Object.entries(tool.inputSchema.properties || {}).map(([name, prop]) => 
  `- \`${name}\` (${prop.type}): ${prop.description || 'No description'}`
).join('\n')}
`).join('\n')}

## Resources

${mapping.resources.map(r => `- **${r.name}**: ${r.description || 'No description'}`).join('\n')}

## Prompts

${mapping.prompts.map(p => `- **${p.name}**: ${p.description || 'No description'}`).join('\n')}
`;
  }

  private async fetchResourceContent(_skillId: string, _uri: string): Promise<string> {
    // In production, this would fetch actual resource content from skills
    return JSON.stringify({ message: 'Resource content placeholder' });
  }

  private negotiateCapabilities(clientCapabilities: InitializeRequest['capabilities']): ServerCapabilities {
    return {
      tools: clientCapabilities.tools ? this.config.capabilities?.tools : undefined,
      resources: clientCapabilities.resources ? this.config.capabilities?.resources : undefined,
      prompts: clientCapabilities.prompts ? this.config.capabilities?.prompts : undefined,
      logging: clientCapabilities.logging ? this.config.capabilities?.logging : undefined,
    };
  }

  private notifyToolsChanged(): void {
    // In production, this would send notifications to subscribed clients
    logger.debug({ serverId: this.id }, 'Tools list changed');
  }

  async closeConnection(sessionId: string): Promise<void> {
    this.connections.delete(sessionId);
    logger.info({ sessionId }, 'MCP connection closed');
  }

  private createErrorResponse(
    id: string | number | undefined,
    code: number,
    message: string
  ): JsonRpcResponse {
    return {
      jsonrpc: '2.0',
      id,
      error: { code, message },
    };
  }

  private getErrorCode(error: unknown): number {
    if (error instanceof Error) {
      if (error.message.includes('not found')) return ErrorCodes.TOOL_NOT_FOUND;
      if (error.message.includes('validation')) return ErrorCodes.INVALID_PARAMS;
      if (error.message.includes('permission')) return ErrorCodes.PERMISSION_DENIED;
    }
    return ErrorCodes.INTERNAL_ERROR;
  }
}
