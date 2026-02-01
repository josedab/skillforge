import type { SkillToolInfo, ToolExecutionResult, MockResponse } from './types';
import { createChildLogger } from '@skillforge/shared/logger';
import {
  SandboxRuntime,
  SandboxRuntimeFactory,
  SandboxRuntimeConfig,
  SandboxExecution,
} from './sandbox-runtime';

const logger = createChildLogger('sandbox-executor');

export interface SandboxConfig {
  cpuLimitMs: number;
  memoryLimitMb: number;
  networkEnabled: boolean;
  runtimeType?: 'docker' | 'firecracker' | 'gvisor' | 'process' | 'auto';
}

export interface SandboxContext {
  skillId: string;
  skillVersion?: string;
  config: Record<string, unknown>;
  mockData: Record<string, MockResponse>;
  skillCode?: string;
}

export class SandboxExecutor {
  private defaultConfig: SandboxConfig = {
    cpuLimitMs: 5000,
    memoryLimitMb: 128,
    networkEnabled: false,
    runtimeType: 'auto',
  };
  
  private runtime: SandboxRuntime | null = null;

  async executeTool(
    toolInfo: SkillToolInfo,
    parameters: Record<string, unknown>,
    context: SandboxContext,
    config?: Partial<SandboxConfig>
  ): Promise<ToolExecutionResult> {
    const startTime = Date.now();
    const sandboxConfig = { ...this.defaultConfig, ...config };

    // Check for mock response first
    const mockResponse = context.mockData[toolInfo.name];
    if (mockResponse) {
      return this.executeMock(toolInfo.name, parameters, mockResponse, startTime);
    }

    try {
      // Validate parameters against schema
      this.validateParameters(toolInfo, parameters);

      // Execute with timeout
      const result = await this.executeWithTimeout(
        () => this.runInSandbox(toolInfo, parameters, context, sandboxConfig),
        sandboxConfig.cpuLimitMs
      );

      return {
        id: this.generateExecutionId(),
        toolName: toolInfo.name,
        parameters,
        status: 'completed',
        result,
        durationMs: Date.now() - startTime,
        usedMock: false,
      };
    } catch (error) {
      logger.error({ error, toolName: toolInfo.name }, 'Sandbox execution failed');

      const isTimeout = error instanceof Error && error.message.includes('timeout');

      return {
        id: this.generateExecutionId(),
        toolName: toolInfo.name,
        parameters,
        status: isTimeout ? 'timeout' : 'failed',
        error: error instanceof Error ? error.message : 'Unknown error',
        durationMs: Date.now() - startTime,
        usedMock: false,
      };
    }
  }

  private async executeMock(
    toolName: string,
    parameters: Record<string, unknown>,
    mock: MockResponse,
    startTime: number
  ): Promise<ToolExecutionResult> {
    // Simulate delay if specified
    if (mock.delay && mock.delay > 0) {
      await this.sleep(mock.delay);
    }

    if (mock.shouldError) {
      return {
        id: this.generateExecutionId(),
        toolName,
        parameters,
        status: 'failed',
        error: mock.errorMessage || 'Mocked error',
        durationMs: Date.now() - startTime,
        usedMock: true,
      };
    }

    return {
      id: this.generateExecutionId(),
      toolName,
      parameters,
      status: 'completed',
      result: mock.response,
      durationMs: Date.now() - startTime,
      usedMock: true,
    };
  }

  private validateParameters(toolInfo: SkillToolInfo, parameters: Record<string, unknown>): void {
    const schema = toolInfo.parameters;
    
    // Check required parameters
    if (schema.required) {
      for (const required of schema.required) {
        if (!(required in parameters)) {
          throw new Error(`Missing required parameter: ${required}`);
        }
      }
    }

    // Type validation for provided parameters
    for (const [key, value] of Object.entries(parameters)) {
      const propSchema = schema.properties[key];
      if (!propSchema) {
        continue; // Allow extra parameters
      }

      const expectedType = propSchema.type;
      const actualType = Array.isArray(value) ? 'array' : typeof value;

      if (expectedType !== actualType && value !== null && value !== undefined) {
        throw new Error(`Parameter "${key}" expected type ${expectedType}, got ${actualType}`);
      }
    }
  }

  private async runInSandbox(
    toolInfo: SkillToolInfo,
    parameters: Record<string, unknown>,
    context: SandboxContext,
    config: SandboxConfig
  ): Promise<unknown> {
    // If we have actual skill code, execute it in a real sandbox
    if (context.skillCode) {
      return this.executeInRealSandbox(toolInfo, parameters, context, config);
    }

    // Fallback to simulated response for skills without code
    logger.info(
      { skillId: context.skillId, toolName: toolInfo.name },
      'Executing tool in sandbox (simulated - no code provided)'
    );

    return this.generateSimulatedResponse(toolInfo, parameters);
  }

  private async executeInRealSandbox(
    toolInfo: SkillToolInfo,
    parameters: Record<string, unknown>,
    context: SandboxContext,
    config: SandboxConfig
  ): Promise<unknown> {
    // Get or create the sandbox runtime
    const runtimeConfig: SandboxRuntimeConfig = {
      type: config.runtimeType === 'auto' ? 'docker' : config.runtimeType || 'docker',
      cpuLimit: 0.5,
      memoryLimitMb: config.memoryLimitMb,
      timeoutMs: config.cpuLimitMs,
      networkEnabled: config.networkEnabled,
    };

    if (config.runtimeType === 'auto') {
      this.runtime = await SandboxRuntimeFactory.getBestAvailableRuntime(runtimeConfig);
    } else {
      this.runtime = await SandboxRuntimeFactory.getRuntime(runtimeConfig);
    }

    // Build the execution code that wraps the skill
    const executionCode = this.buildExecutionCode(toolInfo, context.skillCode!);

    const execution: SandboxExecution = {
      id: this.generateExecutionId(),
      code: executionCode,
      language: 'javascript',
      parameters,
      env: {
        SKILL_ID: context.skillId,
        SKILL_VERSION: context.skillVersion || '1.0.0',
        TOOL_NAME: toolInfo.name,
      },
    };

    logger.info(
      { skillId: context.skillId, toolName: toolInfo.name, runtime: runtimeConfig.type },
      'Executing tool in real sandbox'
    );

    const result = await this.runtime.execute(execution);

    if (!result.success) {
      throw new Error(result.error || `Sandbox execution failed with exit code ${result.exitCode}`);
    }

    return result.output;
  }

  private buildExecutionCode(toolInfo: SkillToolInfo, skillCode: string): string {
    // Wrap the skill code to expose and execute the specific tool
    return `
// Skill code
${skillCode}

// Tool execution wrapper
const toolName = "${toolInfo.name}";
const toolParams = params;

// Find and execute the tool
if (typeof exports !== 'undefined' && typeof exports[toolName] === 'function') {
  return exports[toolName](toolParams);
} else if (typeof global[toolName] === 'function') {
  return global[toolName](toolParams);
} else if (typeof this[toolName] === 'function') {
  return this[toolName](toolParams);
} else {
  throw new Error('Tool function not found: ' + toolName);
}
`;
  }

  async listAvailableRuntimes(): Promise<Array<{ type: string; available: boolean; secure: boolean }>> {
    return SandboxRuntimeFactory.listAvailableRuntimes();
  }

  async cleanup(): Promise<void> {
    if (this.runtime) {
      await this.runtime.cleanup();
      this.runtime = null;
    }
  }

  private generateSimulatedResponse(
    toolInfo: SkillToolInfo,
    parameters: Record<string, unknown>
  ): Record<string, unknown> {
    // Create a response that reflects the tool was called
    return {
      _simulated: true,
      _tool: toolInfo.name,
      _description: toolInfo.description,
      _input: parameters,
      _timestamp: new Date().toISOString(),
      result: `Simulated result for ${toolInfo.name}`,
      success: true,
    };
  }

  private async executeWithTimeout<T>(
    fn: () => Promise<T>,
    timeoutMs: number
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Execution timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      fn()
        .then((result) => {
          clearTimeout(timer);
          resolve(result);
        })
        .catch((error) => {
          clearTimeout(timer);
          reject(error);
        });
    });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private generateExecutionId(): string {
    return `exec_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
}

export const sandboxExecutor = new SandboxExecutor();
