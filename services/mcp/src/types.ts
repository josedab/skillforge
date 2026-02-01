/**
 * MCP (Model Context Protocol) Types
 * Implements the core MCP primitives: Tools, Resources, and Prompts
 * Based on MCP specification: https://modelcontextprotocol.io
 */

import { z } from 'zod';

// ============================================================================
// JSON-RPC 2.0 Types (MCP Transport Layer)
// ============================================================================

export const JsonRpcRequestSchema = z.object({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string(), z.number()]).optional(),
  method: z.string(),
  params: z.record(z.unknown()).optional(),
});

export type JsonRpcRequest = z.infer<typeof JsonRpcRequestSchema>;

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id?: string | number;
  result?: unknown;
  error?: JsonRpcError;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

// Standard JSON-RPC error codes
export const ErrorCodes = {
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
  // MCP-specific error codes
  TOOL_NOT_FOUND: -32001,
  RESOURCE_NOT_FOUND: -32002,
  PROMPT_NOT_FOUND: -32003,
  PERMISSION_DENIED: -32004,
  EXECUTION_ERROR: -32005,
} as const;

// ============================================================================
// MCP Protocol Messages
// ============================================================================

// Initialize handshake
export const InitializeRequestSchema = z.object({
  protocolVersion: z.string(),
  capabilities: z.object({
    tools: z.boolean().optional(),
    resources: z.boolean().optional(),
    prompts: z.boolean().optional(),
    logging: z.boolean().optional(),
    experimental: z.record(z.unknown()).optional(),
  }),
  clientInfo: z.object({
    name: z.string(),
    version: z.string(),
  }),
});

export type InitializeRequest = z.infer<typeof InitializeRequestSchema>;

export interface InitializeResponse {
  protocolVersion: string;
  capabilities: ServerCapabilities;
  serverInfo: {
    name: string;
    version: string;
  };
  instructions?: string;
}

export interface ServerCapabilities {
  tools?: { listChanged?: boolean };
  resources?: { subscribe?: boolean; listChanged?: boolean };
  prompts?: { listChanged?: boolean };
  logging?: Record<string, never>;
  experimental?: Record<string, unknown>;
}

// ============================================================================
// MCP Tools (Core Primitive #1)
// ============================================================================

export const MCPToolSchema = z.object({
  name: z.string(),
  description: z.string(),
  inputSchema: z.object({
    type: z.literal('object'),
    properties: z.record(z.object({
      type: z.string(),
      description: z.string().optional(),
      enum: z.array(z.string()).optional(),
      default: z.unknown().optional(),
      items: z.unknown().optional(),
    })).optional(),
    required: z.array(z.string()).optional(),
  }),
});

export type MCPTool = z.infer<typeof MCPToolSchema>;

export interface ListToolsResponse {
  tools: MCPTool[];
  nextCursor?: string;
}

export const CallToolRequestSchema = z.object({
  name: z.string(),
  arguments: z.record(z.unknown()).optional(),
});

export type CallToolRequest = z.infer<typeof CallToolRequestSchema>;

export interface CallToolResponse {
  content: ToolContent[];
  isError?: boolean;
}

export type ToolContent = 
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  | { type: 'resource'; resource: ResourceReference };

export interface ResourceReference {
  uri: string;
  mimeType?: string;
  text?: string;
  blob?: string;
}

// ============================================================================
// MCP Resources (Core Primitive #2)
// ============================================================================

export const MCPResourceSchema = z.object({
  uri: z.string(),
  name: z.string(),
  description: z.string().optional(),
  mimeType: z.string().optional(),
  annotations: z.object({
    audience: z.array(z.string()).optional(),
    priority: z.number().optional(),
  }).optional(),
});

export type MCPResource = z.infer<typeof MCPResourceSchema>;

export interface ListResourcesResponse {
  resources: MCPResource[];
  nextCursor?: string;
}

export const ReadResourceRequestSchema = z.object({
  uri: z.string(),
});

export type ReadResourceRequest = z.infer<typeof ReadResourceRequestSchema>;

export interface ReadResourceResponse {
  contents: ResourceContent[];
}

export type ResourceContent = 
  | { uri: string; mimeType?: string; text: string }
  | { uri: string; mimeType?: string; blob: string };

export interface ResourceTemplate {
  uriTemplate: string;
  name: string;
  description?: string;
  mimeType?: string;
}

export interface ListResourceTemplatesResponse {
  resourceTemplates: ResourceTemplate[];
  nextCursor?: string;
}

// ============================================================================
// MCP Prompts (Core Primitive #3)
// ============================================================================

export const MCPPromptSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  arguments: z.array(z.object({
    name: z.string(),
    description: z.string().optional(),
    required: z.boolean().optional(),
  })).optional(),
});

export type MCPPrompt = z.infer<typeof MCPPromptSchema>;

export interface ListPromptsResponse {
  prompts: MCPPrompt[];
  nextCursor?: string;
}

export const GetPromptRequestSchema = z.object({
  name: z.string(),
  arguments: z.record(z.string()).optional(),
});

export type GetPromptRequest = z.infer<typeof GetPromptRequestSchema>;

export interface GetPromptResponse {
  description?: string;
  messages: PromptMessage[];
}

export interface PromptMessage {
  role: 'user' | 'assistant';
  content: PromptContent;
}

export type PromptContent = 
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }
  | { type: 'resource'; resource: ResourceReference };

// ============================================================================
// MCP Server Configuration
// ============================================================================

export interface MCPServerConfig {
  name: string;
  version: string;
  transport: 'stdio' | 'http' | 'websocket';
  capabilities?: ServerCapabilities;
  instructions?: string;
}

export interface MCPConnectionInfo {
  sessionId: string;
  clientInfo: {
    name: string;
    version: string;
  };
  protocolVersion: string;
  capabilities: ServerCapabilities;
  connectedAt: Date;
}

// ============================================================================
// SkillForge MCP Integration Types
// ============================================================================

export interface SkillMCPMapping {
  skillId: string;
  skillName: string;
  skillVersion: string;
  mcpServerId: string;
  tools: MCPTool[];
  resources: MCPResource[];
  prompts: MCPPrompt[];
  createdAt: Date;
  updatedAt: Date;
}

export interface MCPServerInstance {
  id: string;
  config: MCPServerConfig;
  skills: string[];
  connections: MCPConnectionInfo[];
  status: 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
  startedAt?: Date;
  error?: string;
}

export interface MCPClientConfig {
  serverUrl: string;
  transport: 'stdio' | 'http' | 'websocket';
  capabilities?: {
    tools?: boolean;
    resources?: boolean;
    prompts?: boolean;
  };
}

export interface ExternalMCPServer {
  id: string;
  name: string;
  url: string;
  transport: 'stdio' | 'http' | 'websocket';
  status: 'connected' | 'disconnected' | 'error';
  capabilities: ServerCapabilities;
  tools: MCPTool[];
  resources: MCPResource[];
  prompts: MCPPrompt[];
  lastSyncedAt: Date;
}
