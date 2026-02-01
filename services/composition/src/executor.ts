import type {
  CompositionDefinition,
  CompositionNode,
  CompositionExecutionResult,
  NodeExecutionResult,
} from './types';
import { createChildLogger } from '@skillforge/shared/logger';

const logger = createChildLogger('composition-executor');

export interface ExecutionContext {
  composedSkillId: string;
  input: Record<string, unknown>;
  nodeOutputs: Map<string, Record<string, unknown>>;
  dryRun: boolean;
  toolExecutor: ToolExecutor;
}

export interface ToolExecutor {
  execute(
    skillId: string,
    toolName: string,
    params: Record<string, unknown>,
    config?: Record<string, unknown>
  ): Promise<Record<string, unknown>>;
}

export class CompositionExecutor {
  async execute(
    definition: CompositionDefinition,
    _input: Record<string, unknown>,
    context: Omit<ExecutionContext, 'nodeOutputs'>
  ): Promise<CompositionExecutionResult> {
    const startTime = Date.now();
    const nodeExecutions: NodeExecutionResult[] = [];
    const nodeOutputs = new Map<string, Record<string, unknown>>();

    const executionContext: ExecutionContext = {
      ...context,
      nodeOutputs,
    };

    try {
      // Build execution order (topological sort)
      const executionOrder = this.getExecutionOrder(definition);

      // Execute nodes in order
      for (const nodeId of executionOrder) {
        const node = definition.nodes.find(n => n.nodeId === nodeId)!;
        const result = await this.executeNode(node, definition, executionContext);
        nodeExecutions.push(result);

        if (result.status === 'failed') {
          return {
            status: 'failed',
            nodeExecutions,
            error: result.error,
            durationMs: Date.now() - startTime,
          };
        }

        if (result.output) {
          nodeOutputs.set(nodeId, result.output);
        }
      }

      // Get output from OUTPUT node(s)
      const outputNodes = definition.nodes.filter(n => n.nodeType === 'OUTPUT');
      const finalOutput: Record<string, unknown> = {};
      
      for (const outputNode of outputNodes) {
        const nodeOutput = nodeOutputs.get(outputNode.nodeId);
        if (nodeOutput) {
          Object.assign(finalOutput, nodeOutput);
        }
      }

      return {
        status: 'completed',
        nodeExecutions,
        output: finalOutput,
        durationMs: Date.now() - startTime,
      };
    } catch (error) {
      logger.error({ error, composedSkillId: context.composedSkillId }, 'Composition execution failed');
      
      return {
        status: 'failed',
        nodeExecutions,
        error: error instanceof Error ? error.message : 'Unknown error',
        durationMs: Date.now() - startTime,
      };
    }
  }

  private getExecutionOrder(definition: CompositionDefinition): string[] {
    const inDegree = new Map<string, number>();
    const adjacency = new Map<string, string[]>();

    for (const node of definition.nodes) {
      inDegree.set(node.nodeId, 0);
      adjacency.set(node.nodeId, []);
    }

    for (const edge of definition.edges) {
      const targets = adjacency.get(edge.sourceNodeId);
      if (targets) {
        targets.push(edge.targetNodeId);
      }
      inDegree.set(edge.targetNodeId, (inDegree.get(edge.targetNodeId) || 0) + 1);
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

  private async executeNode(
    node: CompositionNode,
    definition: CompositionDefinition,
    context: ExecutionContext
  ): Promise<NodeExecutionResult> {
    const startTime = Date.now();

    try {
      // Resolve inputs from mappings
      const inputs = this.resolveInputs(node, context);

      let output: Record<string, unknown> | undefined;

      switch (node.nodeType) {
        case 'INPUT':
          output = context.input;
          break;

        case 'OUTPUT':
          output = inputs;
          break;

        case 'SKILL':
          output = await this.executeSkillNode(node, inputs, context);
          break;

        case 'TRANSFORM':
          output = this.executeTransformNode(node, inputs);
          break;

        case 'CONDITIONAL':
          output = this.executeConditionalNode(node, inputs, definition, context);
          break;

        case 'AGGREGATE':
          output = this.executeAggregateNode(node, context);
          break;

        case 'PARALLEL':
          output = await this.executeParallelNode(node, definition, context);
          break;

        default:
          output = inputs;
      }

      return {
        nodeId: node.nodeId,
        status: 'completed',
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        input: inputs,
        output,
      };
    } catch (error) {
      logger.error({ error, nodeId: node.nodeId }, 'Node execution failed');

      return {
        nodeId: node.nodeId,
        status: 'failed',
        startedAt: new Date(startTime).toISOString(),
        completedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  private resolveInputs(node: CompositionNode, context: ExecutionContext): Record<string, unknown> {
    const inputs: Record<string, unknown> = {};

    for (const mapping of node.inputMappings) {
      const sourceOutput = context.nodeOutputs.get(mapping.sourceNodeId);
      if (sourceOutput) {
        let value = sourceOutput[mapping.sourceOutput];
        
        // Apply transform if specified
        if (mapping.transform) {
          value = this.applyTransform(value, mapping.transform);
        }
        
        inputs[mapping.targetInput] = value;
      }
    }

    // Merge with static inputs from config
    const staticInputs = (node.config as { staticInputs?: Record<string, unknown> }).staticInputs;
    if (staticInputs) {
      Object.assign(inputs, staticInputs);
    }

    return inputs;
  }

  private applyTransform(value: unknown, transform: string): unknown {
    // Simple JSONPath-like access (e.g., "data.items[0].name")
    if (transform.startsWith('$.')) {
      const path = transform.slice(2).split('.');
      let current: unknown = value;
      
      for (const segment of path) {
        if (current === null || current === undefined) return undefined;
        
        // Handle array access
        const arrayMatch = segment.match(/^(\w+)\[(\d+)\]$/);
        if (arrayMatch) {
          const [, key, indexStr] = arrayMatch;
          current = (current as Record<string, unknown>)[key];
          if (Array.isArray(current)) {
            current = current[parseInt(indexStr, 10)];
          }
        } else {
          current = (current as Record<string, unknown>)[segment];
        }
      }
      
      return current;
    }

    return value;
  }

  private async executeSkillNode(
    node: CompositionNode,
    inputs: Record<string, unknown>,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    const config = node.config as { skillId: string; toolName: string; skillConfig?: Record<string, unknown> };

    if (context.dryRun) {
      return { _dryRun: true, skillId: config.skillId, toolName: config.toolName, inputs };
    }

    return context.toolExecutor.execute(
      config.skillId,
      config.toolName,
      inputs,
      config.skillConfig
    );
  }

  private executeTransformNode(
    node: CompositionNode,
    inputs: Record<string, unknown>
  ): Record<string, unknown> {
    const config = node.config as {
      transformType: string;
      expression?: string;
      fields?: string[];
    };

    const data = inputs.data ?? inputs;

    switch (config.transformType) {
      case 'pick':
        if (!config.fields || !isObject(data)) return { result: data };
        const picked: Record<string, unknown> = {};
        for (const field of config.fields) {
          if (field in (data as Record<string, unknown>)) {
            picked[field] = (data as Record<string, unknown>)[field];
          }
        }
        return { result: picked };

      case 'omit':
        if (!config.fields || !isObject(data)) return { result: data };
        const omitted = { ...(data as Record<string, unknown>) };
        for (const field of config.fields) {
          delete omitted[field];
        }
        return { result: omitted };

      case 'map':
        if (!Array.isArray(data)) return { result: data };
        return { result: data };

      case 'filter':
        if (!Array.isArray(data)) return { result: data };
        return { result: data };

      case 'merge':
        return { result: { ...inputs } };

      default:
        return { result: data };
    }
  }

  private executeConditionalNode(
    node: CompositionNode,
    inputs: Record<string, unknown>,
    _definition: CompositionDefinition,
    context: ExecutionContext
  ): Record<string, unknown> {
    const condition = node.condition;
    if (!condition) {
      return { branch: 'default', ...inputs };
    }

    const left = this.resolveConditionValue(condition.left, inputs, context);
    const right = condition.right;

    let result = false;
    switch (condition.type) {
      case 'equals':
        result = left === right;
        break;
      case 'notEquals':
        result = left !== right;
        break;
      case 'contains':
        result = typeof left === 'string' && typeof right === 'string' && left.includes(right);
        break;
      case 'greaterThan':
        result = typeof left === 'number' && typeof right === 'number' && left > right;
        break;
      case 'lessThan':
        result = typeof left === 'number' && typeof right === 'number' && left < right;
        break;
      case 'exists':
        result = left !== null && left !== undefined;
        break;
      default:
        result = false;
    }

    return { conditionResult: result, branch: result ? 'true' : 'false', ...inputs };
  }

  private resolveConditionValue(
    ref: string,
    inputs: Record<string, unknown>,
    context: ExecutionContext
  ): unknown {
    // Check if it's a node reference
    if (ref.startsWith('$node.')) {
      const [, nodeId, ...path] = ref.split('.');
      const nodeOutput = context.nodeOutputs.get(nodeId);
      if (!nodeOutput) return undefined;
      
      let value: unknown = nodeOutput;
      for (const key of path) {
        if (!isObject(value)) return undefined;
        value = (value as Record<string, unknown>)[key];
      }
      return value;
    }

    // Check inputs
    if (ref.startsWith('$input.')) {
      const key = ref.slice(7);
      return inputs[key];
    }

    // Literal value
    return ref;
  }

  private executeAggregateNode(
    node: CompositionNode,
    context: ExecutionContext
  ): Record<string, unknown> {
    const config = node.config as {
      aggregationType: string;
      sourceNodes: string[];
    };

    const values: unknown[] = [];
    for (const sourceId of config.sourceNodes) {
      const output = context.nodeOutputs.get(sourceId);
      if (output !== undefined) {
        values.push(output);
      }
    }

    switch (config.aggregationType) {
      case 'array':
        return { result: values };
      case 'object':
        return { result: Object.assign({}, ...values) };
      case 'first':
        return { result: values[0] };
      case 'last':
        return { result: values[values.length - 1] };
      case 'concat':
        return { result: values.flat() };
      default:
        return { result: values };
    }
  }

  private async executeParallelNode(
    node: CompositionNode,
    definition: CompositionDefinition,
    context: ExecutionContext
  ): Promise<Record<string, unknown>> {
    // Find child nodes to execute in parallel
    const childEdges = definition.edges.filter(e => e.sourceNodeId === node.nodeId);
    const childNodeIds = childEdges.map(e => e.targetNodeId);

    const results = await Promise.all(
      childNodeIds.map(async (childId) => {
        const childNode = definition.nodes.find(n => n.nodeId === childId);
        if (!childNode) return { nodeId: childId, result: null };
        
        const result = await this.executeNode(childNode, definition, context);
        return { nodeId: childId, result: result.output };
      })
    );

    const output: Record<string, unknown> = {};
    for (const { nodeId, result } of results) {
      output[nodeId] = result;
    }

    return output;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export const compositionExecutor = new CompositionExecutor();
