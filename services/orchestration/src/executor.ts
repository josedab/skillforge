import { createChildLogger } from '@skillforge/shared/logger';
import {
  WorkflowDefinition,
  WorkflowStep,
  WorkflowExecutionResult,
  StepExecutionResult,
  StepExecutionStatus,
  RetryPolicy,
  CircuitBreaker,
  DataMapping,
} from './types';

const logger = createChildLogger('workflow-executor');

export interface SkillExecutor {
  execute(skillId: string, toolName: string, params: Record<string, unknown>, version?: string): Promise<Record<string, unknown>>;
}

export interface ExecutionContext {
  workflowId: string;
  executionId: string;
  input: Record<string, unknown>;
  variables: Record<string, unknown>;
  secrets: Record<string, string>;
  dryRun: boolean;
  skillExecutor: SkillExecutor;
  onStepComplete?: (stepId: string, result: StepExecutionResult) => void;
}

interface CircuitBreakerState {
  failures: number;
  lastFailure: number;
  state: 'CLOSED' | 'OPEN' | 'HALF_OPEN';
}

export class WorkflowExecutor {
  private circuitBreakers: Map<string, CircuitBreakerState> = new Map();
  private stepOutputs: Map<string, Record<string, unknown>> = new Map();

  async execute(
    definition: WorkflowDefinition,
    context: ExecutionContext
  ): Promise<WorkflowExecutionResult> {
    const stepExecutions: StepExecutionResult[] = [];
    const stepMap = new Map(definition.steps.map(s => [s.id, s]));
    
    this.stepOutputs.clear();
    this.stepOutputs.set('$input', context.input);
    this.stepOutputs.set('$variables', context.variables);

    const startTime = Date.now();
    let currentStepId: string | undefined = definition.entryStepId;
    let finalOutput: Record<string, unknown> | undefined;
    let errorMessage: string | undefined;
    let errorStepId: string | undefined;

    try {
      while (currentStepId) {
        const step = stepMap.get(currentStepId);
        if (!step) {
          throw new Error(`Step "${currentStepId}" not found`);
        }

        // Check timeout
        if (Date.now() - startTime > definition.timeoutMs) {
          return {
            status: 'TIMED_OUT',
            stepExecutions,
            currentStepId,
            error: `Workflow timed out after ${definition.timeoutMs}ms`,
            startedAt: new Date(startTime).toISOString(),
            completedAt: new Date().toISOString(),
            durationMs: Date.now() - startTime,
          };
        }

        // Execute step
        const stepResult = await this.executeStep(step, context, definition);
        stepExecutions.push(stepResult);
        context.onStepComplete?.(step.id, stepResult);

        if (stepResult.status === 'COMPLETED') {
          if (stepResult.output) {
            this.stepOutputs.set(step.id, stepResult.output);
          }
          
          // Check if this is an exit step
          if (definition.exitStepIds.includes(step.id)) {
            finalOutput = stepResult.output;
            currentStepId = undefined;
          } else {
            currentStepId = step.onSuccess;
          }
        } else if (stepResult.status === 'FAILED') {
          if (step.continueOnError) {
            currentStepId = step.onSuccess;
          } else if (step.onFailure) {
            currentStepId = step.onFailure;
          } else {
            errorMessage = stepResult.error;
            errorStepId = step.id;
            break;
          }
        } else if (stepResult.status === 'SKIPPED') {
          currentStepId = step.onSuccess;
        } else {
          // WAITING or other status - should pause execution
          return {
            status: 'PAUSED',
            stepExecutions,
            currentStepId: step.id,
            startedAt: new Date(startTime).toISOString(),
            durationMs: Date.now() - startTime,
          };
        }
      }

      return {
        status: errorMessage ? 'FAILED' : 'COMPLETED',
        stepExecutions,
        output: finalOutput,
        error: errorMessage,
        errorStepId,
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      logger.error({ workflowId: context.workflowId, error }, 'Workflow execution failed');
      
      return {
        status: 'FAILED',
        stepExecutions,
        currentStepId,
        error,
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
      };
    }
  }

  private async executeStep(
    step: WorkflowStep,
    context: ExecutionContext,
    definition: WorkflowDefinition
  ): Promise<StepExecutionResult> {
    const startTime = Date.now();
    
    // Check circuit breaker
    const cbConfig = step.retryPolicy ? undefined : definition.circuitBreaker;
    if (cbConfig && !this.checkCircuitBreaker(step.id, cbConfig)) {
      return {
        stepId: step.id,
        status: 'FAILED',
        error: 'Circuit breaker is open',
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        retryCount: 0,
      };
    }

    // Resolve inputs
    const input = this.resolveInputs(step, context);

    // Check condition if present
    if (step.condition) {
      const conditionMet = this.evaluateCondition(step.condition, input);
      if (!conditionMet) {
        return {
          stepId: step.id,
          status: 'SKIPPED',
          input,
          startedAt: new Date(startTime).toISOString(),
          completedAt: new Date().toISOString(),
          durationMs: Date.now() - startTime,
          retryCount: 0,
        };
      }
    }

    if (context.dryRun) {
      return {
        stepId: step.id,
        status: 'COMPLETED',
        input,
        output: { _dryRun: true, _stepType: step.type },
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        retryCount: 0,
      };
    }

    try {
      const output = await this.executeStepWithRetry(step, input, context);
      const mappedOutput = this.applyOutputMappings(step.outputMappings, output);
      
      this.recordSuccess(step.id, cbConfig);

      return {
        stepId: step.id,
        status: 'COMPLETED',
        input,
        output: mappedOutput,
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        retryCount: 0,
      };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Unknown error';
      this.recordFailure(step.id, cbConfig);

      return {
        stepId: step.id,
        status: 'FAILED',
        input,
        error,
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        retryCount: 0,
      };
    }
  }

  private async executeStepWithRetry(
    step: WorkflowStep,
    input: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const retryPolicy = step.retryPolicy || { maxRetries: 0, backoffMs: 1000, backoffMultiplier: 2, retryOn: [] };
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= retryPolicy.maxRetries; attempt++) {
      try {
        return await this.executeStepOnce(step, input, context);
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        
        if (attempt < retryPolicy.maxRetries) {
          const delay = retryPolicy.backoffMs * Math.pow(retryPolicy.backoffMultiplier, attempt);
          logger.debug({ stepId: step.id, attempt, delay }, 'Retrying step');
          await this.sleep(delay);
        }
      }
    }

    throw lastError || new Error('Step execution failed');
  }

  private async executeStepOnce(
    step: WorkflowStep,
    input: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    switch (step.type) {
      case 'SKILL':
        return this.executeSkillStep(step, input, context);
      
      case 'TRANSFORM':
        return this.executeTransformStep(step, input);
      
      case 'PARALLEL':
        return this.executeParallelStep(step, input, context);
      
      case 'LOOP':
        return this.executeLoopStep(step, input, context);
      
      case 'CONDITION':
        return { _conditionResult: this.evaluateCondition(step.condition!, input) };
      
      case 'WAIT':
        return this.executeWaitStep(step);
      
      case 'WEBHOOK':
        return this.executeWebhookStep(step, input);
      
      case 'AGGREGATE':
        return this.executeAggregateStep(step, input);
      
      case 'HUMAN_INPUT':
        return { _waitingForInput: true, prompt: step.inputPrompt, schema: step.inputSchema };
      
      default:
        throw new Error(`Unknown step type: ${step.type}`);
    }
  }

  private async executeSkillStep(
    step: WorkflowStep,
    input: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    if (!step.skillId || !step.toolName) {
      throw new Error('Skill step requires skillId and toolName');
    }

    logger.debug({ stepId: step.id, skillId: step.skillId, toolName: step.toolName }, 'Executing skill');
    
    return context.skillExecutor.execute(
      step.skillId,
      step.toolName,
      input,
      step.skillVersion
    );
  }

  private executeTransformStep(
    step: WorkflowStep,
    input: Record<string, unknown>
  ): Record<string, unknown> {
    // Apply output mappings as transforms
    return { ...input, _transformed: true };
  }

  private async executeParallelStep(
    step: WorkflowStep,
    input: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    if (!step.branches || step.branches.length === 0) {
      return { branches: [] };
    }

    // For parallel execution, we'd need access to the full workflow definition
    // This is a simplified implementation
    logger.debug({ stepId: step.id, branches: step.branches }, 'Executing parallel branches');
    
    return {
      _parallel: true,
      branches: step.branches,
      input,
    };
  }

  private async executeLoopStep(
    step: WorkflowStep,
    input: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    if (!step.iterateOver) {
      throw new Error('Loop step requires iterateOver');
    }

    const items = this.resolveJsonPath(step.iterateOver, input);
    if (!Array.isArray(items)) {
      throw new Error(`iterateOver must resolve to an array, got ${typeof items}`);
    }

    const maxIterations = step.maxIterations || items.length;
    const results: unknown[] = [];

    for (let i = 0; i < Math.min(items.length, maxIterations); i++) {
      results.push({
        index: i,
        item: items[i],
        // In a full implementation, we'd execute the loop body here
      });
    }

    return { iterations: results, count: results.length };
  }

  private async executeWaitStep(step: WorkflowStep): Promise<Record<string, unknown>> {
    if (step.waitDurationMs) {
      await this.sleep(step.waitDurationMs);
    } else if (step.waitUntil) {
      const targetTime = new Date(step.waitUntil).getTime();
      const now = Date.now();
      if (targetTime > now) {
        await this.sleep(targetTime - now);
      }
    }
    return { _waited: true };
  }

  private async executeWebhookStep(
    step: WorkflowStep,
    input: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    if (!step.webhookUrl) {
      throw new Error('Webhook step requires webhookUrl');
    }

    const method = step.webhookMethod || 'POST';
    const headers = { 'Content-Type': 'application/json', ...step.webhookHeaders };

    const response = await fetch(step.webhookUrl, {
      method,
      headers,
      body: method !== 'GET' ? JSON.stringify(input) : undefined,
    });

    if (!response.ok) {
      throw new Error(`Webhook failed with status ${response.status}`);
    }

    const contentType = response.headers.get('content-type');
    if (contentType?.includes('application/json')) {
      return await response.json();
    }
    
    return { body: await response.text(), status: response.status };
  }

  private executeAggregateStep(
    step: WorkflowStep,
    input: Record<string, unknown>
  ): Record<string, unknown> {
    return { aggregated: input };
  }

  private resolveInputs(step: WorkflowStep, context: ExecutionContext): Record<string, unknown> {
    const result: Record<string, unknown> = { ...step.staticInputs };

    for (const mapping of step.inputMappings) {
      const value = this.resolveMapping(mapping, context);
      if (value !== undefined) {
        result[mapping.target] = value;
      }
    }

    return result;
  }

  private resolveMapping(mapping: DataMapping, context: ExecutionContext): unknown {
    let value: unknown;

    if (mapping.source.startsWith('$input.')) {
      value = this.resolveJsonPath(mapping.source.substring(7), context.input);
    } else if (mapping.source.startsWith('$variables.')) {
      value = this.resolveJsonPath(mapping.source.substring(11), context.variables);
    } else if (mapping.source.startsWith('$secrets.')) {
      value = context.secrets[mapping.source.substring(9)];
    } else {
      // Reference to a step output: stepId.path
      const [stepId, ...pathParts] = mapping.source.split('.');
      const stepOutput = this.stepOutputs.get(stepId);
      if (stepOutput && pathParts.length > 0) {
        value = this.resolveJsonPath(pathParts.join('.'), stepOutput);
      } else {
        value = stepOutput;
      }
    }

    if (value === undefined && mapping.default !== undefined) {
      value = mapping.default;
    }

    if (mapping.transform) {
      value = this.applyTransform(value, mapping.transform);
    }

    return value;
  }

  private resolveJsonPath(path: string, obj: Record<string, unknown>): unknown {
    const parts = path.split('.');
    let current: unknown = obj;

    for (const part of parts) {
      if (current === null || current === undefined) {
        return undefined;
      }
      if (typeof current === 'object') {
        current = (current as Record<string, unknown>)[part];
      } else {
        return undefined;
      }
    }

    return current;
  }

  private applyTransform(value: unknown, transform: string): unknown {
    // Simple transform expressions
    if (transform === 'toString') return String(value);
    if (transform === 'toNumber') return Number(value);
    if (transform === 'toBoolean') return Boolean(value);
    if (transform === 'toJson') return JSON.stringify(value);
    if (transform === 'fromJson' && typeof value === 'string') return JSON.parse(value);
    if (transform === 'uppercase' && typeof value === 'string') return value.toUpperCase();
    if (transform === 'lowercase' && typeof value === 'string') return value.toLowerCase();
    if (transform === 'trim' && typeof value === 'string') return value.trim();
    if (transform === 'length') {
      if (Array.isArray(value)) return value.length;
      if (typeof value === 'string') return value.length;
    }
    return value;
  }

  private applyOutputMappings(
    mappings: DataMapping[],
    output: Record<string, unknown>
  ): Record<string, unknown> {
    if (mappings.length === 0) {
      return output;
    }

    const result: Record<string, unknown> = {};
    for (const mapping of mappings) {
      const value = this.resolveJsonPath(mapping.source, output);
      result[mapping.target] = mapping.transform 
        ? this.applyTransform(value, mapping.transform)
        : value;
    }
    return result;
  }

  private evaluateCondition(
    condition: { type: string; left: string; right?: unknown; expression?: string },
    context: Record<string, unknown>
  ): boolean {
    const leftValue = this.resolveJsonPath(condition.left, context);

    switch (condition.type) {
      case 'equals':
        return leftValue === condition.right;
      case 'notEquals':
        return leftValue !== condition.right;
      case 'contains':
        if (typeof leftValue === 'string' && typeof condition.right === 'string') {
          return leftValue.includes(condition.right);
        }
        if (Array.isArray(leftValue)) {
          return leftValue.includes(condition.right);
        }
        return false;
      case 'greaterThan':
        return Number(leftValue) > Number(condition.right);
      case 'lessThan':
        return Number(leftValue) < Number(condition.right);
      case 'exists':
        return leftValue !== undefined && leftValue !== null;
      case 'matches':
        if (typeof leftValue === 'string' && typeof condition.right === 'string') {
          return new RegExp(condition.right).test(leftValue);
        }
        return false;
      case 'expression':
        // For safety, we only support simple expressions
        return Boolean(leftValue);
      default:
        return false;
    }
  }

  private checkCircuitBreaker(stepId: string, config: CircuitBreaker): boolean {
    const state = this.circuitBreakers.get(stepId);
    if (!state) return true;

    if (state.state === 'OPEN') {
      if (Date.now() - state.lastFailure > config.resetTimeoutMs) {
        state.state = 'HALF_OPEN';
        return true;
      }
      return false;
    }

    return true;
  }

  private recordSuccess(stepId: string, config?: CircuitBreaker): void {
    if (!config) return;
    
    const state = this.circuitBreakers.get(stepId);
    if (state) {
      state.failures = 0;
      state.state = 'CLOSED';
    }
  }

  private recordFailure(stepId: string, config?: CircuitBreaker): void {
    if (!config) return;

    let state = this.circuitBreakers.get(stepId);
    if (!state) {
      state = { failures: 0, lastFailure: 0, state: 'CLOSED' };
      this.circuitBreakers.set(stepId, state);
    }

    state.failures++;
    state.lastFailure = Date.now();

    if (state.failures >= config.failureThreshold) {
      state.state = 'OPEN';
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export const workflowExecutor = new WorkflowExecutor();
