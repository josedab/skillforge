import type {
  SkillDefinition,
  SkillFactory,
  SkillInstance,
  Tool,
  ToolResult,
  ToolDefinitionOutput,
  ToolExecuteContext,
} from './types';

class SkillInstanceImpl<TConfig> implements SkillInstance<TConfig> {
  public readonly name: string;
  public readonly version: string;
  public readonly config: TConfig;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public readonly tools: Tool<any, TConfig, any>[];
  
  private readonly definition: SkillDefinition<TConfig>;
  private initialized = false;

  constructor(definition: SkillDefinition<TConfig>, config: TConfig) {
    this.definition = definition;
    this.name = definition.name;
    this.version = definition.version;
    this.config = config;
    this.tools = definition.tools;
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    
    if (this.definition.initialize) {
      await this.definition.initialize(this.config);
    }
    
    this.initialized = true;
  }

  async shutdown(): Promise<void> {
    if (!this.initialized) return;
    
    if (this.definition.shutdown) {
      await this.definition.shutdown();
    }
    
    this.initialized = false;
  }

  getTools(): ToolDefinitionOutput[] {
    return this.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    }));
  }

  async executeTool(toolName: string, params: unknown): Promise<ToolResult> {
    const tool = this.tools.find(t => t.name === toolName);
    
    if (!tool) {
      throw new Error(`Tool not found: ${toolName}`);
    }

    const context: ToolExecuteContext<TConfig> = {
      config: this.config,
      logger: {
        debug: (msg, meta) => console.debug(`[${this.name}:${toolName}]`, msg, meta),
        info: (msg, meta) => console.info(`[${this.name}:${toolName}]`, msg, meta),
        warn: (msg, meta) => console.warn(`[${this.name}:${toolName}]`, msg, meta),
        error: (msg, meta) => console.error(`[${this.name}:${toolName}]`, msg, meta),
      },
    };

    return tool.execute(params, context);
  }
}

export function defineSkill<TConfig = Record<string, unknown>>(
  definition: SkillDefinition<TConfig>
): SkillFactory<TConfig> {
  // Validate definition
  if (!definition.name || !/^@[\w-]+\/[\w-]+$/.test(definition.name)) {
    throw new Error('Skill name must be in format @namespace/package-name');
  }

  if (!definition.version || !/^\d+\.\d+\.\d+/.test(definition.version)) {
    throw new Error('Skill version must be valid semver');
  }

  if (!definition.tools || definition.tools.length === 0) {
    throw new Error('Skill must define at least one tool');
  }

  for (const tool of definition.tools) {
    if (!tool.name || !/^[a-z][a-z0-9_]*$/.test(tool.name)) {
      throw new Error(`Invalid tool name: ${tool.name}. Must be lowercase with underscores.`);
    }
    if (!tool.description) {
      throw new Error(`Tool ${tool.name} must have a description`);
    }
    if (typeof tool.execute !== 'function') {
      throw new Error(`Tool ${tool.name} must have an execute function`);
    }
  }

  // Return factory function
  return (config: TConfig): SkillInstance<TConfig> => {
    return new SkillInstanceImpl(definition, config);
  };
}
