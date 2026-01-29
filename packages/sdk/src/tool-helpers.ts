import type { Tool, ToolParametersSchema, ToolResult, ToolExecuteContext } from './types';

export function defineTool<
  TParams extends Record<string, unknown>,
  TConfig = unknown,
  TResult extends ToolResult = ToolResult
>(options: {
  name: string;
  description: string;
  parameters?: ToolParametersSchema;
  execute: (params: TParams, context: ToolExecuteContext<TConfig>) => Promise<TResult>;
}): Tool<TParams, TConfig, TResult> {
  return options;
}

export function createHttpTool<TConfig = unknown>(options: {
  name: string;
  description: string;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';
  urlTemplate: string;
  headers?: Record<string, string> | ((config: TConfig) => Record<string, string>);
  bodyTemplate?: (params: Record<string, unknown>) => unknown;
  parameters?: ToolParametersSchema;
  transformResponse?: (response: unknown) => ToolResult;
}): Tool<Record<string, unknown>, TConfig> {
  return {
    name: options.name,
    description: options.description,
    parameters: options.parameters,
    execute: async (params, context) => {
      const url = interpolateTemplate(options.urlTemplate, params);
      
      const headers = typeof options.headers === 'function'
        ? options.headers(context.config)
        : options.headers || {};

      const response = await fetch(url, {
        method: options.method,
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: options.bodyTemplate && ['POST', 'PUT', 'PATCH'].includes(options.method)
          ? JSON.stringify(options.bodyTemplate(params))
          : undefined,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      
      return options.transformResponse ? options.transformResponse(data) : (data as ToolResult);
    },
  };
}

function interpolateTemplate(template: string, params: Record<string, unknown>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => {
    const value = params[key];
    if (value === undefined) {
      throw new Error(`Missing parameter: ${key}`);
    }
    return encodeURIComponent(String(value));
  });
}

export function combineTools<TConfig>(...tools: Tool<unknown, TConfig>[]): Tool<unknown, TConfig>[] {
  const names = new Set<string>();
  
  for (const tool of tools) {
    if (names.has(tool.name)) {
      throw new Error(`Duplicate tool name: ${tool.name}`);
    }
    names.add(tool.name);
  }
  
  return tools;
}
