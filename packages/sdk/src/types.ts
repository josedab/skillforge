export interface ToolParameter {
  type: 'string' | 'number' | 'boolean' | 'object' | 'array';
  description?: string;
  enum?: string[];
  default?: unknown;
  items?: ToolParameter;
  properties?: Record<string, ToolParameter>;
  required?: string[];
}

export interface ToolParametersSchema {
  type: 'object';
  properties?: Record<string, ToolParameter>;
  required?: string[];
}

export interface ToolResult {
  [key: string]: unknown;
}

export interface ToolExecuteContext<TConfig = unknown> {
  config: TConfig;
  logger: {
    debug: (message: string, meta?: Record<string, unknown>) => void;
    info: (message: string, meta?: Record<string, unknown>) => void;
    warn: (message: string, meta?: Record<string, unknown>) => void;
    error: (message: string, meta?: Record<string, unknown>) => void;
  };
}

export interface Tool<TParams = unknown, TConfig = unknown, TResult = ToolResult> {
  name: string;
  description: string;
  parameters?: ToolParametersSchema;
  execute: (params: TParams, context: ToolExecuteContext<TConfig>) => Promise<TResult>;
}

export interface SkillDefinition<TConfig = unknown> {
  name: string;
  version: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tools: Tool<any, TConfig, any>[];
  initialize?: (config: TConfig) => Promise<void>;
  shutdown?: () => Promise<void>;
}

export interface SkillInstance<TConfig = unknown> {
  name: string;
  version: string;
  config: TConfig;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  tools: Tool<any, TConfig, any>[];
  initialize: () => Promise<void>;
  shutdown: () => Promise<void>;
  getTools: () => ToolDefinitionOutput[];
  executeTool: (toolName: string, params: unknown) => Promise<ToolResult>;
}

export interface ToolDefinitionOutput {
  name: string;
  description: string;
  parameters?: ToolParametersSchema;
}

export type SkillFactory<TConfig = unknown> = (config: TConfig) => SkillInstance<TConfig>;
