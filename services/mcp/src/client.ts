/**
 * MCP Client Implementation
 * Enables SkillForge to consume external MCP servers as skills
 */

import { v4 as uuidv4 } from 'uuid';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import type {
  MCPClientConfig,
  ExternalMCPServer,
  MCPTool,
  MCPResource,
  MCPPrompt,
  JsonRpcRequest,
  JsonRpcResponse,
  InitializeResponse,
  ListToolsResponse,
  CallToolResponse,
  ListResourcesResponse,
  ReadResourceResponse,
  ListPromptsResponse,
  GetPromptResponse,
} from './types';

const logger = createChildLogger('mcp-client');

const MCP_PROTOCOL_VERSION = '2024-11-05';

// In-memory store for external MCP servers (temporary until Prisma schema is regenerated)
const externalMCPServerStore = new Map<string, {
  id: string;
  name: string;
  url: string;
  transport: string;
  status: string;
  capabilities: object;
  toolsCount: number;
  resourcesCount: number;
  promptsCount: number;
  lastSyncedAt: Date;
}>();

interface HTTPTransportConfig {
  baseUrl: string;
  headers?: Record<string, string>;
  timeout?: number;
}

export class MCPClient {
  private id: string;
  private config: MCPClientConfig;
  private serverInfo?: ExternalMCPServer;
  private requestId = 0;
  private initialized = false;
  private httpConfig?: HTTPTransportConfig;

  constructor(config: MCPClientConfig) {
    this.id = uuidv4();
    this.config = config;
  }

  async connect(): Promise<ExternalMCPServer> {
    logger.info({ clientId: this.id, serverUrl: this.config.serverUrl }, 'Connecting to MCP server');

    if (this.config.transport === 'http') {
      this.httpConfig = {
        baseUrl: this.config.serverUrl,
        timeout: 30000,
      };
    }

    // Initialize connection
    const initResponse = await this.sendRequest<InitializeResponse>('initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {
        tools: this.config.capabilities?.tools ?? true,
        resources: this.config.capabilities?.resources ?? true,
        prompts: this.config.capabilities?.prompts ?? true,
      },
      clientInfo: {
        name: 'skillforge-mcp-client',
        version: '1.0.0',
      },
    });

    // Send initialized notification
    await this.sendNotification('initialized', {});

    // Discover server capabilities
    const tools = await this.discoverTools();
    const resources = await this.discoverResources();
    const prompts = await this.discoverPrompts();

    this.serverInfo = {
      id: this.id,
      name: initResponse.serverInfo.name,
      url: this.config.serverUrl,
      transport: this.config.transport,
      status: 'connected',
      capabilities: initResponse.capabilities,
      tools,
      resources,
      prompts,
      lastSyncedAt: new Date(),
    };

    this.initialized = true;

    logger.info(
      { 
        clientId: this.id, 
        serverName: this.serverInfo.name,
        toolCount: tools.length,
        resourceCount: resources.length,
        promptCount: prompts.length,
      }, 
      'Connected to MCP server'
    );

    return this.serverInfo;
  }

  async disconnect(): Promise<void> {
    if (this.serverInfo) {
      this.serverInfo.status = 'disconnected';
    }
    this.initialized = false;
    logger.info({ clientId: this.id }, 'Disconnected from MCP server');
  }

  getServerInfo(): ExternalMCPServer | undefined {
    return this.serverInfo;
  }

  isConnected(): boolean {
    return this.initialized && this.serverInfo?.status === 'connected';
  }

  // ============================================================================
  // Tools
  // ============================================================================

  async listTools(): Promise<MCPTool[]> {
    this.ensureConnected();
    return this.discoverTools();
  }

  async callTool(name: string, args?: Record<string, unknown>): Promise<CallToolResponse> {
    this.ensureConnected();

    logger.debug({ clientId: this.id, tool: name }, 'Calling MCP tool');

    const response = await this.sendRequest<CallToolResponse>('tools/call', {
      name,
      arguments: args,
    });

    return response;
  }

  // ============================================================================
  // Resources
  // ============================================================================

  async listResources(): Promise<MCPResource[]> {
    this.ensureConnected();
    return this.discoverResources();
  }

  async readResource(uri: string): Promise<ReadResourceResponse> {
    this.ensureConnected();

    logger.debug({ clientId: this.id, uri }, 'Reading MCP resource');

    const response = await this.sendRequest<ReadResourceResponse>('resources/read', {
      uri,
    });

    return response;
  }

  async subscribeResource(uri: string): Promise<void> {
    this.ensureConnected();
    await this.sendRequest('resources/subscribe', { uri });
  }

  async unsubscribeResource(uri: string): Promise<void> {
    this.ensureConnected();
    await this.sendRequest('resources/unsubscribe', { uri });
  }

  // ============================================================================
  // Prompts
  // ============================================================================

  async listPrompts(): Promise<MCPPrompt[]> {
    this.ensureConnected();
    return this.discoverPrompts();
  }

  async getPrompt(name: string, args?: Record<string, string>): Promise<GetPromptResponse> {
    this.ensureConnected();

    logger.debug({ clientId: this.id, prompt: name }, 'Getting MCP prompt');

    const response = await this.sendRequest<GetPromptResponse>('prompts/get', {
      name,
      arguments: args,
    });

    return response;
  }

  // ============================================================================
  // Discovery
  // ============================================================================

  private async discoverTools(): Promise<MCPTool[]> {
    const tools: MCPTool[] = [];
    let cursor: string | undefined;

    do {
      const response = await this.sendRequest<ListToolsResponse>('tools/list', { cursor });
      tools.push(...response.tools);
      cursor = response.nextCursor;
    } while (cursor);

    return tools;
  }

  private async discoverResources(): Promise<MCPResource[]> {
    if (!this.serverInfo?.capabilities.resources) {
      return [];
    }

    const resources: MCPResource[] = [];
    let cursor: string | undefined;

    do {
      const response = await this.sendRequest<ListResourcesResponse>('resources/list', { cursor });
      resources.push(...response.resources);
      cursor = response.nextCursor;
    } while (cursor);

    return resources;
  }

  private async discoverPrompts(): Promise<MCPPrompt[]> {
    if (!this.serverInfo?.capabilities.prompts) {
      return [];
    }

    const prompts: MCPPrompt[] = [];
    let cursor: string | undefined;

    do {
      const response = await this.sendRequest<ListPromptsResponse>('prompts/list', { cursor });
      prompts.push(...response.prompts);
      cursor = response.nextCursor;
    } while (cursor);

    return prompts;
  }

  // ============================================================================
  // Transport
  // ============================================================================

  private async sendRequest<T>(method: string, params?: Record<string, unknown>): Promise<T> {
    const request: JsonRpcRequest = {
      jsonrpc: '2.0',
      id: ++this.requestId,
      method,
      params,
    };

    const response = await this.transport(request);

    if (response.error) {
      throw Errors.internal(`MCP error: ${response.error.message} (code: ${response.error.code})`);
    }

    return response.result as T;
  }

  private async sendNotification(method: string, params?: Record<string, unknown>): Promise<void> {
    const request: JsonRpcRequest = {
      jsonrpc: '2.0',
      method,
      params,
    };

    await this.transport(request);
  }

  private async transport(request: JsonRpcRequest): Promise<JsonRpcResponse> {
    switch (this.config.transport) {
      case 'http':
        return this.httpTransport(request);
      case 'websocket':
        return this.websocketTransport(request);
      case 'stdio':
        return this.stdioTransport(request);
      default:
        throw Errors.validation(`Unsupported transport: ${this.config.transport}`);
    }
  }

  private async httpTransport(request: JsonRpcRequest): Promise<JsonRpcResponse> {
    if (!this.httpConfig) {
      throw Errors.internal('HTTP transport not configured');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.httpConfig.timeout || 30000);

    try {
      const response = await fetch(`${this.httpConfig.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...this.httpConfig.headers,
        },
        body: JSON.stringify(request),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw Errors.internal(`HTTP error: ${response.status} ${response.statusText}`);
      }

      return await response.json() as JsonRpcResponse;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async websocketTransport(_request: JsonRpcRequest): Promise<JsonRpcResponse> {
    // WebSocket transport would be implemented for persistent connections
    throw Errors.internal('WebSocket transport not yet implemented');
  }

  private async stdioTransport(_request: JsonRpcRequest): Promise<JsonRpcResponse> {
    // STDIO transport would be implemented for local process communication
    throw Errors.internal('STDIO transport not yet implemented');
  }

  private ensureConnected(): void {
    if (!this.initialized || !this.serverInfo || this.serverInfo.status !== 'connected') {
      throw Errors.validation('Not connected to MCP server');
    }
  }
}

// ============================================================================
// MCP Client Registry
// ============================================================================

export class MCPClientRegistry {
  private clients: Map<string, MCPClient> = new Map();

  async registerServer(config: MCPClientConfig): Promise<ExternalMCPServer> {
    const client = new MCPClient(config);
    const serverInfo = await client.connect();
    
    this.clients.set(serverInfo.id, client);

    // Store in memory (replace with Prisma once schema is regenerated)
    externalMCPServerStore.set(serverInfo.id, {
      id: serverInfo.id,
      name: serverInfo.name,
      url: serverInfo.url,
      transport: serverInfo.transport,
      status: 'CONNECTED',
      capabilities: serverInfo.capabilities as object,
      toolsCount: serverInfo.tools.length,
      resourcesCount: serverInfo.resources.length,
      promptsCount: serverInfo.prompts.length,
      lastSyncedAt: new Date(),
    });

    logger.info({ serverId: serverInfo.id, name: serverInfo.name }, 'Registered external MCP server');

    return serverInfo;
  }

  async unregisterServer(serverId: string): Promise<void> {
    const client = this.clients.get(serverId);
    if (client) {
      await client.disconnect();
      this.clients.delete(serverId);
    }

    const server = externalMCPServerStore.get(serverId);
    if (server) {
      server.status = 'DISCONNECTED';
      externalMCPServerStore.set(serverId, server);
    }

    logger.info({ serverId }, 'Unregistered external MCP server');
  }

  getClient(serverId: string): MCPClient | undefined {
    return this.clients.get(serverId);
  }

  getAllServers(): ExternalMCPServer[] {
    return Array.from(this.clients.values())
      .map(c => c.getServerInfo())
      .filter((s): s is ExternalMCPServer => s !== undefined);
  }

  async syncAllServers(): Promise<void> {
    for (const client of this.clients.values()) {
      try {
        if (client.isConnected()) {
          // Refresh capabilities
          const tools = await client.listTools();
          const resources = await client.listResources();
          const prompts = await client.listPrompts();

          const serverInfo = client.getServerInfo();
          if (serverInfo) {
            serverInfo.tools = tools;
            serverInfo.resources = resources;
            serverInfo.prompts = prompts;
            serverInfo.lastSyncedAt = new Date();
          }
        }
      } catch (error) {
        logger.error({ error }, 'Failed to sync MCP server');
      }
    }
  }
}

export const mcpClientRegistry = new MCPClientRegistry();
