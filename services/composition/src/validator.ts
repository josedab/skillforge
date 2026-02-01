import type {
  CompositionDefinition,
  CompositionNode,
  ValidationResult,
  ValidationError,
  ValidationWarning,
} from './types';

export class CompositionValidator {
  validate(definition: CompositionDefinition): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Check for required nodes
    this.validateRequiredNodes(definition, errors);

    // Validate node connections form a valid DAG
    this.validateDAG(definition, errors);

    // Validate each node
    for (const node of definition.nodes) {
      this.validateNode(node, definition, errors, warnings);
    }

    // Validate input mappings reference valid nodes
    this.validateMappings(definition, errors);

    // Check for unreachable nodes
    this.checkUnreachableNodes(definition, warnings);

    // Validate no cycles exist
    this.validateNoCycles(definition, errors);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  private validateRequiredNodes(definition: CompositionDefinition, errors: ValidationError[]): void {
    const hasInput = definition.nodes.some(n => n.nodeType === 'INPUT');
    const hasOutput = definition.nodes.some(n => n.nodeType === 'OUTPUT');

    if (!hasInput) {
      errors.push({
        code: 'MISSING_INPUT_NODE',
        message: 'Composition must have at least one INPUT node',
      });
    }

    if (!hasOutput) {
      errors.push({
        code: 'MISSING_OUTPUT_NODE',
        message: 'Composition must have at least one OUTPUT node',
      });
    }
  }

  private validateDAG(definition: CompositionDefinition, errors: ValidationError[]): void {
    const nodeIds = new Set(definition.nodes.map(n => n.nodeId));

    for (const edge of definition.edges) {
      if (!nodeIds.has(edge.sourceNodeId)) {
        errors.push({
          code: 'INVALID_EDGE_SOURCE',
          message: `Edge references non-existent source node: ${edge.sourceNodeId}`,
        });
      }
      if (!nodeIds.has(edge.targetNodeId)) {
        errors.push({
          code: 'INVALID_EDGE_TARGET',
          message: `Edge references non-existent target node: ${edge.targetNodeId}`,
        });
      }
    }
  }

  private validateNode(
    node: CompositionNode,
    definition: CompositionDefinition,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    switch (node.nodeType) {
      case 'SKILL':
        this.validateSkillNode(node, errors);
        break;
      case 'CONDITIONAL':
        this.validateConditionalNode(node, errors);
        break;
      case 'LOOP':
        this.validateLoopNode(node, warnings);
        break;
      case 'AGGREGATE':
        this.validateAggregateNode(node, definition, errors);
        break;
    }

    // Validate input mappings
    for (const mapping of node.inputMappings) {
      const sourceNode = definition.nodes.find(n => n.nodeId === mapping.sourceNodeId);
      if (!sourceNode) {
        errors.push({
          nodeId: node.nodeId,
          code: 'INVALID_INPUT_MAPPING',
          message: `Input mapping references non-existent node: ${mapping.sourceNodeId}`,
        });
      }
    }
  }

  private validateSkillNode(node: CompositionNode, errors: ValidationError[]): void {
    const config = node.config as { skillId?: string; toolName?: string };
    
    if (!config.skillId) {
      errors.push({
        nodeId: node.nodeId,
        code: 'MISSING_SKILL_ID',
        message: 'SKILL node must specify a skillId',
      });
    }

    if (!config.toolName) {
      errors.push({
        nodeId: node.nodeId,
        code: 'MISSING_TOOL_NAME',
        message: 'SKILL node must specify a toolName',
      });
    }
  }

  private validateConditionalNode(node: CompositionNode, errors: ValidationError[]): void {
    if (!node.condition) {
      errors.push({
        nodeId: node.nodeId,
        code: 'MISSING_CONDITION',
        message: 'CONDITIONAL node must have a condition defined',
      });
    }
  }

  private validateLoopNode(node: CompositionNode, warnings: ValidationWarning[]): void {
    const config = node.config as { maxIterations?: number };
    
    if (!config.maxIterations) {
      warnings.push({
        nodeId: node.nodeId,
        code: 'NO_MAX_ITERATIONS',
        message: 'LOOP node has no maxIterations set. Consider setting a limit to prevent infinite loops.',
      });
    }
  }

  private validateAggregateNode(
    node: CompositionNode,
    definition: CompositionDefinition,
    errors: ValidationError[]
  ): void {
    const config = node.config as { sourceNodes?: string[] };
    
    if (!config.sourceNodes || config.sourceNodes.length === 0) {
      errors.push({
        nodeId: node.nodeId,
        code: 'MISSING_SOURCE_NODES',
        message: 'AGGREGATE node must specify sourceNodes to aggregate',
      });
      return;
    }

    const nodeIds = new Set(definition.nodes.map(n => n.nodeId));
    for (const sourceId of config.sourceNodes) {
      if (!nodeIds.has(sourceId)) {
        errors.push({
          nodeId: node.nodeId,
          code: 'INVALID_SOURCE_NODE',
          message: `AGGREGATE node references non-existent source: ${sourceId}`,
        });
      }
    }
  }

  private validateMappings(definition: CompositionDefinition, errors: ValidationError[]): void {
    const nodeIds = new Set(definition.nodes.map(n => n.nodeId));

    for (const node of definition.nodes) {
      for (const mapping of node.inputMappings) {
        if (!nodeIds.has(mapping.sourceNodeId)) {
          errors.push({
            nodeId: node.nodeId,
            code: 'INVALID_MAPPING_SOURCE',
            message: `Input mapping references non-existent node: ${mapping.sourceNodeId}`,
          });
        }
      }
    }
  }

  private checkUnreachableNodes(definition: CompositionDefinition, warnings: ValidationWarning[]): void {
    const inputNodes = definition.nodes.filter(n => n.nodeType === 'INPUT');
    const reachable = new Set<string>();

    // BFS from input nodes
    const queue = inputNodes.map(n => n.nodeId);
    while (queue.length > 0) {
      const nodeId = queue.shift()!;
      if (reachable.has(nodeId)) continue;
      reachable.add(nodeId);

      // Find edges from this node
      const outgoingEdges = definition.edges.filter(e => e.sourceNodeId === nodeId);
      for (const edge of outgoingEdges) {
        if (!reachable.has(edge.targetNodeId)) {
          queue.push(edge.targetNodeId);
        }
      }
    }

    for (const node of definition.nodes) {
      if (!reachable.has(node.nodeId) && node.nodeType !== 'INPUT') {
        warnings.push({
          nodeId: node.nodeId,
          code: 'UNREACHABLE_NODE',
          message: `Node "${node.nodeId}" is not reachable from any INPUT node`,
        });
      }
    }
  }

  private validateNoCycles(definition: CompositionDefinition, errors: ValidationError[]): void {
    const adjacency = new Map<string, string[]>();
    
    for (const node of definition.nodes) {
      adjacency.set(node.nodeId, []);
    }
    
    for (const edge of definition.edges) {
      const targets = adjacency.get(edge.sourceNodeId);
      if (targets) {
        targets.push(edge.targetNodeId);
      }
    }

    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycle = (nodeId: string): boolean => {
      visited.add(nodeId);
      recursionStack.add(nodeId);

      const neighbors = adjacency.get(nodeId) || [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          if (hasCycle(neighbor)) return true;
        } else if (recursionStack.has(neighbor)) {
          return true;
        }
      }

      recursionStack.delete(nodeId);
      return false;
    };

    for (const node of definition.nodes) {
      if (!visited.has(node.nodeId)) {
        if (hasCycle(node.nodeId)) {
          errors.push({
            code: 'CYCLE_DETECTED',
            message: 'Composition contains a cycle, which is not allowed in a DAG',
          });
          break;
        }
      }
    }
  }
}

export const compositionValidator = new CompositionValidator();
