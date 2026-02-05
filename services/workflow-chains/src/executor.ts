import {
  WorkflowChainDefinition,
  ChainNode,
  ChainExecutionResult,
  NodeExecutionResult,
  ChainExecutionStatus,
  NodeExecutionStatus,
  ConditionGroup,
  ConditionOperator,
} from './types';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('workflow-chain-executor');

export interface SkillExecutor {
  execute(
    skillId: string,
    toolName: string,
    params: Record<string, unknown>,
    options?: { version?: string; timeout?: number }
  ): Promise<Record<string, unknown>>;
}

export interface ExecutionContext {
  chainId: string;
  executionId: string;
  input: Record<string, unknown>;
  variables: Map<string, unknown>;
  nodeOutputs: Map<string, Record<string, unknown>>;
  dryRun: boolean;
  skillExecutor: SkillExecutor;
  onNodeStart?: (nodeId: string) => Promise<void>;
  onNodeComplete?: (nodeId: string, result: NodeExecutionResult) => Promise<void>;
  onApprovalRequired?: (nodeId: string, prompt: string, metadata: Record<string, unknown>) => Promise<boolean>;
  abortSignal?: AbortSignal;
}

export class WorkflowChainExecutor {
  async execute(
    definition: WorkflowChainDefinition,
    context: ExecutionContext
  ): Promise<ChainExecutionResult> {
    const startTime = Date.now();
    const nodeExecutions: NodeExecutionResult[] = [];

    // Initialize variables from definition
    for (const [name, varDef] of Object.entries(definition.variables)) {
      if (varDef.defaultValue !== undefined) {
        context.variables.set(name, varDef.defaultValue);
      }
    }

    // Merge input into variables
    for (const [key, value] of Object.entries(context.input)) {
      context.variables.set(`input.${key}`, value);
    }

    try {
      // Find START nodes
      const startNodes = definition.nodes.filter(n => n.type === 'START');
      if (startNodes.length === 0) {
        throw new Error('No START node found in workflow chain');
      }

      // Build execution graph
      const executionOrder = this.buildExecutionOrder(definition);

      // Execute nodes in topological order
      let currentStatus: ChainExecutionStatus = 'RUNNING';
      let errorInfo: { nodeId?: string; code: string; message: string } | undefined;

      for (const nodeId of executionOrder) {
        if (context.abortSignal?.aborted) {
          currentStatus = 'CANCELLED';
          break;
        }

        const node = definition.nodes.find(n => n.id === nodeId)!;

        // Check if node should be skipped based on incoming conditions
        const shouldExecute = await this.shouldExecuteNode(node, definition, context);

        if (!shouldExecute) {
          const skippedResult: NodeExecutionResult = {
            nodeId: node.id,
            nodeName: node.name,
            nodeType: node.type,
            status: 'SKIPPED',
            retryCount: 0,
          };
          nodeExecutions.push(skippedResult);
          context.nodeOutputs.set(node.id, { _skipped: true });
          continue;
        }

        if (context.onNodeStart) {
          await context.onNodeStart(node.id);
        }

        const result = await this.executeNode(node, definition, context);
        nodeExecutions.push(result);

        if (context.onNodeComplete) {
          await context.onNodeComplete(node.id, result);
        }

        if (result.status === 'FAILED') {
          const shouldContinue = node.errorHandling?.continueOnError ?? false;

          if (!shouldContinue) {
            currentStatus = 'FAILED';
            errorInfo = {
              nodeId: node.id,
              code: result.error?.code || 'EXECUTION_ERROR',
              message: result.error?.message || 'Unknown error',
            };
            break;
          }
        }

        if (result.status === 'WAITING_FOR_APPROVAL') {
          currentStatus = 'WAITING_FOR_APPROVAL';
          break;
        }

        if (result.output) {
          context.nodeOutputs.set(node.id, result.output);
        }
      }

      // Collect output from END nodes or last executed nodes
      const output = this.collectOutput(definition, context);
      const durationMs = Date.now() - startTime;

      const completedNodes = nodeExecutions.filter(n => n.status === 'COMPLETED').length;
      const failedNodes = nodeExecutions.filter(n => n.status === 'FAILED').length;
      const skippedNodes = nodeExecutions.filter(n => n.status === 'SKIPPED').length;

      if (currentStatus === 'RUNNING') {
        currentStatus = 'COMPLETED';
      }

      return {
        executionId: context.executionId,
        chainId: context.chainId,
        status: currentStatus,
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs,
        input: context.input,
        output,
        nodeExecutions,
        variables: Object.fromEntries(context.variables),
        error: errorInfo,
        metrics: {
          totalNodes: definition.nodes.length,
          completedNodes,
          failedNodes,
          skippedNodes,
        },
      };
    } catch (error) {
      logger.error({ error, chainId: context.chainId }, 'Chain execution failed');

      return {
        executionId: context.executionId,
        chainId: context.chainId,
        status: 'FAILED',
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        input: context.input,
        nodeExecutions,
        error: {
          code: 'EXECUTION_ERROR',
          message: error instanceof Error ? error.message : 'Unknown error',
        },
        metrics: {
          totalNodes: definition.nodes.length,
          completedNodes: nodeExecutions.filter(n => n.status === 'COMPLETED').length,
          failedNodes: nodeExecutions.filter(n => n.status === 'FAILED').length,
          skippedNodes: nodeExecutions.filter(n => n.status === 'SKIPPED').length,
        },
      };
    }
  }

  private buildExecutionOrder(definition: WorkflowChainDefinition): string[] {
    const inDegree = new Map<string, number>();
    const adjacency = new Map<string, string[]>();

    for (const node of definition.nodes) {
      inDegree.set(node.id, 0);
      adjacency.set(node.id, []);
    }

    for (const connection of definition.connections) {
      adjacency.get(connection.sourceNodeId)?.push(connection.targetNodeId);
      inDegree.set(
        connection.targetNodeId,
        (inDegree.get(connection.targetNodeId) || 0) + 1
      );
    }

    const queue: string[] = [];
    for (const [nodeId, degree] of inDegree) {
      if (degree === 0) {
        queue.push(nodeId);
      }
    }

    const order: string[] = [];
    while (queue.length > 0) {
      const nodeId = queue.shift()!;
      order.push(nodeId);

      const neighbors = adjacency.get(nodeId) || [];
      for (const neighbor of neighbors) {
        const newDegree = (inDegree.get(neighbor) || 0) - 1;
        inDegree.set(neighbor, newDegree);
        if (newDegree === 0) {
          queue.push(neighbor);
        }
      }
    }

    return order;
  }

  private async shouldExecuteNode(
    node: ChainNode,
    definition: WorkflowChainDefinition,
    context: ExecutionContext
  ): Promise<boolean> {
    // Find incoming connections with conditions
    const incomingConnections = definition.connections.filter(
      c => c.targetNodeId === node.id && c.condition
    );

    if (incomingConnections.length === 0) {
      return true;
    }

    // At least one incoming connection condition must be true
    for (const connection of incomingConnections) {
      if (connection.condition) {
        const result = this.evaluateConditionGroup(connection.condition, context);
        if (result) {
          return true;
        }
      }
    }

    // Check if there are any unconditional incoming connections
    const hasUnconditional = definition.connections.some(
      c => c.targetNodeId === node.id && !c.condition
    );

    return hasUnconditional;
  }

  private async executeNode(
    node: ChainNode,
    definition: WorkflowChainDefinition,
    context: ExecutionContext
  ): Promise<NodeExecutionResult> {
    const startTime = Date.now();
    let status: NodeExecutionStatus = 'RUNNING';
    let output: Record<string, unknown> | undefined;
    let error: { code: string; message: string; stack?: string } | undefined;
    let retryCount = 0;

    const maxRetries = node.errorHandling?.retryConfig?.maxAttempts ?? 1;

    while (retryCount < maxRetries) {
      try {
        output = await this.executeNodeByType(node, definition, context);
        status = 'COMPLETED';
        break;
      } catch (e) {
        retryCount++;
        const err = e instanceof Error ? e : new Error(String(e));

        if (retryCount >= maxRetries) {
          status = 'FAILED';
          error = {
            code: 'EXECUTION_ERROR',
            message: err.message,
            stack: err.stack,
          };
        } else {
          // Wait before retry
          const delay = this.calculateRetryDelay(retryCount, node.errorHandling?.retryConfig);
          await this.sleep(delay);
        }
      }
    }

    return {
      nodeId: node.id,
      nodeName: node.name,
      nodeType: node.type,
      status,
      startedAt: new Date(startTime).toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - startTime,
      input: this.resolveNodeInputs(node, context),
      output,
      error,
      retryCount,
    };
  }

  private async executeNodeByType(
    node: ChainNode,
    definition: WorkflowChainDefinition,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    switch (node.type) {
      case 'START':
        return { ...context.input };

      case 'END':
        return this.collectOutput(definition, context);

      case 'SKILL':
        return this.executeSkillNode(node, context);

      case 'TRANSFORM':
        return this.executeTransformNode(node, context);

      case 'CONDITION':
        return this.executeConditionNode(node, context);

      case 'SWITCH':
        return this.executeSwitchNode(node, context);

      case 'LOOP':
        return this.executeLoopNode(node, definition, context);

      case 'PARALLEL':
        return this.executeParallelNode(node, definition, context);

      case 'MERGE':
        return this.executeMergeNode(node, context);

      case 'DELAY':
        return this.executeDelayNode(node, context);

      case 'HUMAN_APPROVAL':
        return this.executeHumanApprovalNode(node, context);

      case 'WEBHOOK_CALL':
        return this.executeWebhookCallNode(node, context);

      case 'SUB_CHAIN':
        return this.executeSubChainNode(node, context);

      case 'VARIABLE_SET':
        return this.executeVariableSetNode(node, context);

      case 'VARIABLE_GET':
        return this.executeVariableGetNode(node, context);

      case 'ERROR_HANDLER':
        return { handled: true };

      default:
        return {};
    }
  }

  private async executeSkillNode(
    node: ChainNode,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.skillConfig!;
    const inputs = this.resolveNodeInputs(node, context);

    // Merge static inputs
    const params = { ...config.staticInputs, ...inputs };

    if (context.dryRun) {
      return {
        _dryRun: true,
        skillId: config.skillId,
        toolName: config.toolName,
        params,
      };
    }

    return context.skillExecutor.execute(
      config.skillId,
      config.toolName,
      params,
      {
        version: config.skillVersion,
        timeout: config.timeout,
      }
    );
  }

  private executeTransformNode(
    node: ChainNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const config = node.transformConfig!;
    const inputs = this.resolveNodeInputs(node, context);
    const data = inputs.data ?? inputs;

    switch (config.operation) {
      case 'MAP':
        if (!Array.isArray(data)) return { result: data };
        return { result: data };

      case 'FILTER':
        if (!Array.isArray(data)) return { result: data };
        return { result: data };

      case 'PICK':
        if (!config.fields || typeof data !== 'object') return { result: data };
        const picked: Record<string, unknown> = {};
        for (const field of config.fields) {
          if (field in (data as Record<string, unknown>)) {
            picked[field] = (data as Record<string, unknown>)[field];
          }
        }
        return { result: picked };

      case 'OMIT':
        if (!config.fields || typeof data !== 'object') return { result: data };
        const omitted = { ...(data as Record<string, unknown>) };
        for (const field of config.fields) {
          delete omitted[field];
        }
        return { result: omitted };

      case 'MERGE':
        return { result: { ...inputs } };

      case 'FLATTEN':
        if (!Array.isArray(data)) return { result: data };
        return { result: data.flat() };

      case 'UNIQUE':
        if (!Array.isArray(data)) return { result: data };
        return { result: [...new Set(data)] };

      case 'SORT':
        if (!Array.isArray(data)) return { result: data };
        const sorted = [...data].sort((a, b) => {
          if (config.sortKey) {
            const aVal = (a as Record<string, unknown>)[config.sortKey];
            const bVal = (b as Record<string, unknown>)[config.sortKey];
            if (aVal < bVal) return config.sortOrder === 'desc' ? 1 : -1;
            if (aVal > bVal) return config.sortOrder === 'desc' ? -1 : 1;
            return 0;
          }
          return 0;
        });
        return { result: sorted };

      case 'GROUP_BY':
        if (!Array.isArray(data) || !config.groupKey) return { result: data };
        const grouped: Record<string, unknown[]> = {};
        for (const item of data) {
          const key = String((item as Record<string, unknown>)[config.groupKey]);
          if (!grouped[key]) grouped[key] = [];
          grouped[key].push(item);
        }
        return { result: grouped };

      case 'TEMPLATE':
        if (!config.template) return { result: data };
        return { result: this.interpolateTemplate(config.template, inputs, context) };

      case 'JSON_PATH':
        if (!config.jsonPath) return { result: data };
        return { result: this.evaluateJsonPath(data, config.jsonPath) };

      case 'EXPRESSION':
        if (!config.expression) return { result: data };
        return { result: this.evaluateExpression(config.expression, inputs, context) };

      default:
        return { result: data };
    }
  }

  private executeConditionNode(
    node: ChainNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const conditionGroup = node.conditionConfig!;
    const result = this.evaluateConditionGroup(conditionGroup, context);
    return { result, branch: result ? 'true' : 'false' };
  }

  private executeSwitchNode(
    node: ChainNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const config = node.switchConfig!;

    for (const switchCase of config.cases) {
      if (this.evaluateConditionGroup(switchCase.condition, context)) {
        return {
          matchedCase: switchCase.id,
          caseName: switchCase.name,
          targetNodeId: switchCase.targetNodeId,
        };
      }
    }

    return {
      matchedCase: 'default',
      caseName: 'Default',
      targetNodeId: config.defaultTargetNodeId,
    };
  }

  private async executeLoopNode(
    node: ChainNode,
    _definition: WorkflowChainDefinition,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.loopConfig!;
    const iterableValue = this.resolveValue(config.iterateOver, context);

    if (!Array.isArray(iterableValue)) {
      return { results: [], iterations: 0 };
    }

    const maxIterations = config.maxIterations ?? iterableValue.length;
    const itemsToProcess = iterableValue.slice(0, maxIterations);
    const results: unknown[] = [];

    if (config.parallelExecution) {
      const batchSize = config.maxParallel ?? 5;
      for (let i = 0; i < itemsToProcess.length; i += batchSize) {
        const batch = itemsToProcess.slice(i, i + batchSize);
        const batchResults = await Promise.all(
          batch.map(async (item, batchIndex) => {
            const index = i + batchIndex;
            context.variables.set(config.itemVariable, item);
            context.variables.set(config.indexVariable, index);
            return { item, index };
          })
        );
        results.push(...batchResults);
      }
    } else {
      for (let index = 0; index < itemsToProcess.length; index++) {
        const item = itemsToProcess[index];
        context.variables.set(config.itemVariable, item);
        context.variables.set(config.indexVariable, index);

        // Check break condition
        if (config.breakCondition && this.evaluateConditionGroup(config.breakCondition, context)) {
          break;
        }

        results.push({ item, index });
      }
    }

    return { results, iterations: results.length };
  }

  private async executeParallelNode(
    node: ChainNode,
    _definition: WorkflowChainDefinition,
    _context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.parallelConfig!;
    const branchResults: Record<string, unknown> = {};

    // In a real implementation, this would execute branches in parallel
    for (const branch of config.branches) {
      branchResults[branch.id] = {
        name: branch.name,
        status: 'COMPLETED',
        nodeIds: branch.nodeIds,
      };
    }

    return { branches: branchResults };
  }

  private executeMergeNode(
    node: ChainNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const inputs = this.resolveNodeInputs(node, context);
    return { merged: { ...inputs } };
  }

  private async executeDelayNode(
    node: ChainNode,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.delayConfig!;

    let delayMs = 0;

    if (config.delayMs) {
      delayMs = config.delayMs;
    } else if (config.delayUntil) {
      const targetTime = new Date(config.delayUntil).getTime();
      delayMs = Math.max(0, targetTime - Date.now());
    } else if (config.delayExpression) {
      const value = this.evaluateExpression(config.delayExpression, {}, context);
      delayMs = typeof value === 'number' ? value : 0;
    }

    if (!context.dryRun && delayMs > 0) {
      await this.sleep(delayMs);
    }

    return { delayed: true, delayMs };
  }

  private async executeHumanApprovalNode(
    node: ChainNode,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.humanApprovalConfig!;

    if (context.dryRun) {
      return { approved: true, _dryRun: true };
    }

    if (context.onApprovalRequired) {
      const approved = await context.onApprovalRequired(
        node.id,
        config.prompt,
        config.metadata || {}
      );
      return { approved };
    }

    return { approved: false, pending: true };
  }

  private async executeWebhookCallNode(
    node: ChainNode,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.webhookCallConfig!;
    const inputs = this.resolveNodeInputs(node, context);

    if (context.dryRun) {
      return {
        _dryRun: true,
        url: config.url,
        method: config.method,
        body: config.bodyTemplate ? this.interpolateTemplate(config.bodyTemplate, inputs, context) : inputs,
      };
    }

    // In a real implementation, this would make an HTTP request
    return {
      status: 200,
      url: config.url,
      method: config.method,
    };
  }

  private async executeSubChainNode(
    node: ChainNode,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.subChainConfig!;
    const inputs = this.resolveNodeInputs(node, context);

    if (context.dryRun) {
      return {
        _dryRun: true,
        chainId: config.chainId,
        chainVersion: config.chainVersion,
        inputs,
      };
    }

    // In a real implementation, this would load and execute the sub-chain
    return {
      executed: true,
      chainId: config.chainId,
    };
  }

  private executeVariableSetNode(
    node: ChainNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const config = node.variableSetConfig!;
    let value: unknown;

    if (config.valueExpression) {
      value = this.evaluateExpression(config.valueExpression, {}, context);
    } else {
      value = config.value;
    }

    context.variables.set(config.variableName, value);

    return { variableName: config.variableName, value };
  }

  private executeVariableGetNode(
    node: ChainNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const config = node.variableGetConfig!;
    const value = context.variables.get(config.variableName) ?? config.defaultValue;

    return { variableName: config.variableName, value };
  }

  private resolveNodeInputs(
    node: ChainNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const inputs: Record<string, unknown> = {};

    if (node.skillConfig?.inputMappings) {
      for (const [targetKey, sourceExpr] of Object.entries(node.skillConfig.inputMappings)) {
        inputs[targetKey] = this.resolveValue(sourceExpr, context);
      }
    }

    return inputs;
  }

  private resolveValue(expression: string, context: ExecutionContext): unknown {
    // Handle node output references: $node.nodeId.path
    if (expression.startsWith('$node.')) {
      const [, nodeId, ...pathParts] = expression.split('.');
      const nodeOutput = context.nodeOutputs.get(nodeId);
      if (!nodeOutput) return undefined;

      let value: unknown = nodeOutput;
      for (const part of pathParts) {
        if (value === null || value === undefined) return undefined;
        value = (value as Record<string, unknown>)[part];
      }
      return value;
    }

    // Handle variable references: $var.name
    if (expression.startsWith('$var.')) {
      const varName = expression.slice(5);
      return context.variables.get(varName);
    }

    // Handle input references: $input.path
    if (expression.startsWith('$input.')) {
      const path = expression.slice(7);
      return context.input[path];
    }

    // Return literal value
    return expression;
  }

  private evaluateConditionGroup(group: ConditionGroup, context: ExecutionContext): boolean {
    const results: boolean[] = [];

    for (const condition of group.conditions) {
      const leftValue = this.resolveValue(condition.leftOperand, context);
      const result = this.evaluateCondition(leftValue, condition.operator, condition.rightOperand);
      results.push(result);
    }

    if (results.length === 0) return true;

    if (group.defaultLogicalOperator === 'OR') {
      return results.some(r => r);
    }

    return results.every(r => r);
  }

  private evaluateCondition(
    left: unknown,
    operator: ConditionOperator,
    right: unknown
  ): boolean {
    switch (operator) {
      case 'EQUALS':
        return left === right;
      case 'NOT_EQUALS':
        return left !== right;
      case 'GREATER_THAN':
        return typeof left === 'number' && typeof right === 'number' && left > right;
      case 'GREATER_THAN_OR_EQUAL':
        return typeof left === 'number' && typeof right === 'number' && left >= right;
      case 'LESS_THAN':
        return typeof left === 'number' && typeof right === 'number' && left < right;
      case 'LESS_THAN_OR_EQUAL':
        return typeof left === 'number' && typeof right === 'number' && left <= right;
      case 'CONTAINS':
        if (typeof left === 'string' && typeof right === 'string') {
          return left.includes(right);
        }
        if (Array.isArray(left)) {
          return left.includes(right);
        }
        return false;
      case 'NOT_CONTAINS':
        if (typeof left === 'string' && typeof right === 'string') {
          return !left.includes(right);
        }
        if (Array.isArray(left)) {
          return !left.includes(right);
        }
        return true;
      case 'STARTS_WITH':
        return typeof left === 'string' && typeof right === 'string' && left.startsWith(right);
      case 'ENDS_WITH':
        return typeof left === 'string' && typeof right === 'string' && left.endsWith(right);
      case 'MATCHES_REGEX':
        if (typeof left === 'string' && typeof right === 'string') {
          try {
            return new RegExp(right).test(left);
          } catch {
            return false;
          }
        }
        return false;
      case 'IS_NULL':
        return left === null;
      case 'IS_NOT_NULL':
        return left !== null;
      case 'IS_EMPTY':
        if (left === null || left === undefined) return true;
        if (typeof left === 'string') return left === '';
        if (Array.isArray(left)) return left.length === 0;
        if (typeof left === 'object') return Object.keys(left).length === 0;
        return false;
      case 'IS_NOT_EMPTY':
        if (left === null || left === undefined) return false;
        if (typeof left === 'string') return left !== '';
        if (Array.isArray(left)) return left.length > 0;
        if (typeof left === 'object') return Object.keys(left).length > 0;
        return true;
      case 'IN_ARRAY':
        return Array.isArray(right) && right.includes(left);
      case 'NOT_IN_ARRAY':
        return !Array.isArray(right) || !right.includes(left);
      default:
        return false;
    }
  }

  private evaluateJsonPath(data: unknown, path: string): unknown {
    const parts = path.replace(/^\$\.?/, '').split('.');
    let current: unknown = data;

    for (const part of parts) {
      if (current === null || current === undefined) return undefined;

      // Handle array access
      const arrayMatch = part.match(/^(\w+)\[(\d+)\]$/);
      if (arrayMatch) {
        const [, key, indexStr] = arrayMatch;
        current = (current as Record<string, unknown>)[key];
        if (Array.isArray(current)) {
          current = current[parseInt(indexStr, 10)];
        }
      } else {
        current = (current as Record<string, unknown>)[part];
      }
    }

    return current;
  }

  private evaluateExpression(
    expression: string,
    inputs: Record<string, unknown>,
    context: ExecutionContext
  ): unknown {
    // Simple expression evaluation
    // In a real implementation, this would use a safe expression parser
    const vars = {
      ...inputs,
      ...Object.fromEntries(context.variables),
    };

    // Replace variable references
    let result = expression;
    for (const [key, value] of Object.entries(vars)) {
      result = result.replace(new RegExp(`\\$${key}`, 'g'), JSON.stringify(value));
    }

    return result;
  }

  private interpolateTemplate(
    template: string,
    inputs: Record<string, unknown>,
    context: ExecutionContext
  ): string {
    let result = template;

    // Replace {{variable}} patterns
    result = result.replace(/\{\{(\$?[\w.]+)\}\}/g, (_, expr) => {
      const value = expr.startsWith('$')
        ? this.resolveValue(expr, context)
        : inputs[expr];
      return value !== undefined ? String(value) : '';
    });

    return result;
  }

  private collectOutput(
    definition: WorkflowChainDefinition,
    context: ExecutionContext
  ): Record<string, unknown> {
    const output: Record<string, unknown> = {};

    if (definition.outputSchema) {
      for (const [fieldName, fieldDef] of Object.entries(definition.outputSchema)) {
        if (fieldDef.sourceNodeId) {
          const nodeOutput = context.nodeOutputs.get(fieldDef.sourceNodeId);
          if (nodeOutput) {
            if (fieldDef.sourcePath) {
              output[fieldName] = this.evaluateJsonPath(nodeOutput, fieldDef.sourcePath);
            } else {
              output[fieldName] = nodeOutput;
            }
          }
        }
      }
    } else {
      // Collect from END nodes
      const endNodes = definition.nodes.filter(n => n.type === 'END');
      for (const endNode of endNodes) {
        const nodeOutput = context.nodeOutputs.get(endNode.id);
        if (nodeOutput) {
          Object.assign(output, nodeOutput);
        }
      }
    }

    return output;
  }

  private calculateRetryDelay(attempt: number, config?: { initialDelayMs?: number; backoffMultiplier?: number; maxDelayMs?: number }): number {
    const initial = config?.initialDelayMs ?? 1000;
    const multiplier = config?.backoffMultiplier ?? 2;
    const max = config?.maxDelayMs ?? 30000;

    const delay = initial * Math.pow(multiplier, attempt - 1);
    return Math.min(delay, max);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export const workflowChainExecutor = new WorkflowChainExecutor();
