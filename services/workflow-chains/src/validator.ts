import {
  WorkflowChainDefinition,
  ChainNode,
  ChainConnection,
  ValidationResult,
  ValidationError,
  ValidationWarning,
} from './types';

export class WorkflowChainValidator {
  validate(definition: WorkflowChainDefinition): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Validate nodes
    this.validateNodes(definition.nodes, errors, warnings);

    // Validate connections
    this.validateConnections(definition.nodes, definition.connections, errors, warnings);

    // Validate graph structure
    this.validateGraphStructure(definition.nodes, definition.connections, errors, warnings);

    // Validate skill references
    this.validateSkillReferences(definition.nodes, errors, warnings);

    // Validate sub-chain references
    this.validateSubChainReferences(definition.nodes, errors, warnings);

    // Validate input/output schemas
    this.validateSchemas(definition, errors, warnings);

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  private validateNodes(
    nodes: ChainNode[],
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    const nodeIds = new Set<string>();

    // Check for START and END nodes
    const startNodes = nodes.filter(n => n.type === 'START');
    const endNodes = nodes.filter(n => n.type === 'END');

    if (startNodes.length === 0) {
      errors.push({
        code: 'MISSING_START_NODE',
        message: 'Workflow chain must have at least one START node',
        severity: 'error',
      });
    }

    if (startNodes.length > 1) {
      warnings.push({
        code: 'MULTIPLE_START_NODES',
        message: 'Workflow chain has multiple START nodes. Consider using a single entry point.',
        severity: 'warning',
      });
    }

    if (endNodes.length === 0) {
      warnings.push({
        code: 'MISSING_END_NODE',
        message: 'Workflow chain has no END node. Execution will complete at terminal nodes.',
        severity: 'warning',
      });
    }

    for (const node of nodes) {
      // Check for duplicate IDs
      if (nodeIds.has(node.id)) {
        errors.push({
          nodeId: node.id,
          code: 'DUPLICATE_NODE_ID',
          message: `Duplicate node ID: ${node.id}`,
          severity: 'error',
        });
      }
      nodeIds.add(node.id);

      // Validate node-specific configuration
      this.validateNodeConfig(node, errors, warnings);
    }
  }

  private validateNodeConfig(
    node: ChainNode,
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    switch (node.type) {
      case 'SKILL':
        if (!node.skillConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_SKILL_CONFIG',
            message: `SKILL node "${node.name}" is missing skillConfig`,
            severity: 'error',
          });
        } else {
          if (!node.skillConfig.skillId) {
            errors.push({
              nodeId: node.id,
              code: 'MISSING_SKILL_ID',
              message: `SKILL node "${node.name}" is missing skillId`,
              severity: 'error',
            });
          }
          if (!node.skillConfig.toolName) {
            errors.push({
              nodeId: node.id,
              code: 'MISSING_TOOL_NAME',
              message: `SKILL node "${node.name}" is missing toolName`,
              severity: 'error',
            });
          }
        }
        break;

      case 'TRANSFORM':
        if (!node.transformConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_TRANSFORM_CONFIG',
            message: `TRANSFORM node "${node.name}" is missing transformConfig`,
            severity: 'error',
          });
        }
        break;

      case 'CONDITION':
        if (!node.conditionConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_CONDITION_CONFIG',
            message: `CONDITION node "${node.name}" is missing conditionConfig`,
            severity: 'error',
          });
        }
        break;

      case 'SWITCH':
        if (!node.switchConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_SWITCH_CONFIG',
            message: `SWITCH node "${node.name}" is missing switchConfig`,
            severity: 'error',
          });
        } else if (node.switchConfig.cases.length === 0) {
          warnings.push({
            nodeId: node.id,
            code: 'EMPTY_SWITCH_CASES',
            message: `SWITCH node "${node.name}" has no cases defined`,
            severity: 'warning',
          });
        }
        break;

      case 'LOOP':
        if (!node.loopConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_LOOP_CONFIG',
            message: `LOOP node "${node.name}" is missing loopConfig`,
            severity: 'error',
          });
        } else if (!node.loopConfig.iterateOver) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_ITERATE_OVER',
            message: `LOOP node "${node.name}" is missing iterateOver expression`,
            severity: 'error',
          });
        }
        break;

      case 'PARALLEL':
        if (!node.parallelConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_PARALLEL_CONFIG',
            message: `PARALLEL node "${node.name}" is missing parallelConfig`,
            severity: 'error',
          });
        } else if (node.parallelConfig.branches.length === 0) {
          warnings.push({
            nodeId: node.id,
            code: 'EMPTY_PARALLEL_BRANCHES',
            message: `PARALLEL node "${node.name}" has no branches defined`,
            severity: 'warning',
          });
        }
        break;

      case 'DELAY':
        if (!node.delayConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_DELAY_CONFIG',
            message: `DELAY node "${node.name}" is missing delayConfig`,
            severity: 'error',
          });
        } else {
          const hasDelay = node.delayConfig.delayMs ||
                          node.delayConfig.delayUntil ||
                          node.delayConfig.delayExpression;
          if (!hasDelay) {
            errors.push({
              nodeId: node.id,
              code: 'MISSING_DELAY_VALUE',
              message: `DELAY node "${node.name}" must specify delayMs, delayUntil, or delayExpression`,
              severity: 'error',
            });
          }
        }
        break;

      case 'HUMAN_APPROVAL':
        if (!node.humanApprovalConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_APPROVAL_CONFIG',
            message: `HUMAN_APPROVAL node "${node.name}" is missing humanApprovalConfig`,
            severity: 'error',
          });
        } else if (!node.humanApprovalConfig.prompt) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_APPROVAL_PROMPT',
            message: `HUMAN_APPROVAL node "${node.name}" is missing prompt`,
            severity: 'error',
          });
        }
        break;

      case 'WEBHOOK_TRIGGER':
        if (!node.webhookTriggerConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_WEBHOOK_TRIGGER_CONFIG',
            message: `WEBHOOK_TRIGGER node "${node.name}" is missing webhookTriggerConfig`,
            severity: 'error',
          });
        }
        break;

      case 'WEBHOOK_CALL':
        if (!node.webhookCallConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_WEBHOOK_CALL_CONFIG',
            message: `WEBHOOK_CALL node "${node.name}" is missing webhookCallConfig`,
            severity: 'error',
          });
        } else if (!node.webhookCallConfig.url) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_WEBHOOK_URL',
            message: `WEBHOOK_CALL node "${node.name}" is missing url`,
            severity: 'error',
          });
        }
        break;

      case 'SUB_CHAIN':
        if (!node.subChainConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_SUB_CHAIN_CONFIG',
            message: `SUB_CHAIN node "${node.name}" is missing subChainConfig`,
            severity: 'error',
          });
        } else if (!node.subChainConfig.chainId) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_CHAIN_ID',
            message: `SUB_CHAIN node "${node.name}" is missing chainId`,
            severity: 'error',
          });
        }
        break;

      case 'VARIABLE_SET':
        if (!node.variableSetConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_VARIABLE_SET_CONFIG',
            message: `VARIABLE_SET node "${node.name}" is missing variableSetConfig`,
            severity: 'error',
          });
        } else if (!node.variableSetConfig.variableName) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_VARIABLE_NAME',
            message: `VARIABLE_SET node "${node.name}" is missing variableName`,
            severity: 'error',
          });
        }
        break;

      case 'VARIABLE_GET':
        if (!node.variableGetConfig) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_VARIABLE_GET_CONFIG',
            message: `VARIABLE_GET node "${node.name}" is missing variableGetConfig`,
            severity: 'error',
          });
        } else if (!node.variableGetConfig.variableName) {
          errors.push({
            nodeId: node.id,
            code: 'MISSING_VARIABLE_NAME',
            message: `VARIABLE_GET node "${node.name}" is missing variableName`,
            severity: 'error',
          });
        }
        break;
    }
  }

  private validateConnections(
    nodes: ChainNode[],
    connections: ChainConnection[],
    errors: ValidationError[],
    _warnings: ValidationWarning[]
  ): void {
    const nodeIds = new Set(nodes.map(n => n.id));
    const connectionIds = new Set<string>();

    for (const connection of connections) {
      // Check for duplicate connection IDs
      if (connectionIds.has(connection.id)) {
        errors.push({
          connectionId: connection.id,
          code: 'DUPLICATE_CONNECTION_ID',
          message: `Duplicate connection ID: ${connection.id}`,
          severity: 'error',
        });
      }
      connectionIds.add(connection.id);

      // Check that source node exists
      if (!nodeIds.has(connection.sourceNodeId)) {
        errors.push({
          connectionId: connection.id,
          code: 'INVALID_SOURCE_NODE',
          message: `Connection references non-existent source node: ${connection.sourceNodeId}`,
          severity: 'error',
        });
      }

      // Check that target node exists
      if (!nodeIds.has(connection.targetNodeId)) {
        errors.push({
          connectionId: connection.id,
          code: 'INVALID_TARGET_NODE',
          message: `Connection references non-existent target node: ${connection.targetNodeId}`,
          severity: 'error',
        });
      }

      // Check for self-referencing connections
      if (connection.sourceNodeId === connection.targetNodeId) {
        errors.push({
          connectionId: connection.id,
          code: 'SELF_REFERENCE',
          message: `Connection cannot reference the same node as source and target`,
          severity: 'error',
        });
      }
    }
  }

  private validateGraphStructure(
    nodes: ChainNode[],
    connections: ChainConnection[],
    errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    const nodeIds = new Set(nodes.map(n => n.id));
    const startNodes = nodes.filter(n => n.type === 'START');

    // Build adjacency list
    const outgoing = new Map<string, string[]>();
    const incoming = new Map<string, string[]>();

    for (const nodeId of nodeIds) {
      outgoing.set(nodeId, []);
      incoming.set(nodeId, []);
    }

    for (const connection of connections) {
      if (nodeIds.has(connection.sourceNodeId) && nodeIds.has(connection.targetNodeId)) {
        outgoing.get(connection.sourceNodeId)!.push(connection.targetNodeId);
        incoming.get(connection.targetNodeId)!.push(connection.sourceNodeId);
      }
    }

    // Check for unreachable nodes
    const reachable = new Set<string>();
    const queue = startNodes.map(n => n.id);

    while (queue.length > 0) {
      const nodeId = queue.shift()!;
      if (reachable.has(nodeId)) continue;
      reachable.add(nodeId);

      const neighbors = outgoing.get(nodeId) || [];
      queue.push(...neighbors);
    }

    for (const node of nodes) {
      if (node.type !== 'START' && !reachable.has(node.id)) {
        warnings.push({
          nodeId: node.id,
          code: 'UNREACHABLE_NODE',
          message: `Node "${node.name}" is unreachable from any START node`,
          severity: 'warning',
        });
      }
    }

    // Check for cycles (with exceptions for valid loop patterns)
    const visited = new Set<string>();
    const recursionStack = new Set<string>();

    const hasCycle = (nodeId: string): boolean => {
      if (recursionStack.has(nodeId)) {
        return true;
      }
      if (visited.has(nodeId)) {
        return false;
      }

      visited.add(nodeId);
      recursionStack.add(nodeId);

      const neighbors = outgoing.get(nodeId) || [];
      for (const neighbor of neighbors) {
        if (hasCycle(neighbor)) {
          return true;
        }
      }

      recursionStack.delete(nodeId);
      return false;
    };

    for (const startNode of startNodes) {
      if (hasCycle(startNode.id)) {
        errors.push({
          code: 'CYCLE_DETECTED',
          message: 'Workflow chain contains a cycle. Use LOOP nodes for iteration.',
          severity: 'error',
        });
        break;
      }
    }

    // Check for nodes with no outgoing connections (except END nodes)
    for (const node of nodes) {
      if (node.type !== 'END' && node.type !== 'ERROR_HANDLER') {
        const outgoingConnections = outgoing.get(node.id) || [];
        if (outgoingConnections.length === 0) {
          warnings.push({
            nodeId: node.id,
            code: 'TERMINAL_NODE',
            message: `Node "${node.name}" has no outgoing connections and is not an END node`,
            severity: 'warning',
          });
        }
      }
    }
  }

  private validateSkillReferences(
    nodes: ChainNode[],
    _errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    const skillNodes = nodes.filter(n => n.type === 'SKILL' && n.skillConfig);

    for (const node of skillNodes) {
      if (!node.skillConfig!.skillVersion) {
        warnings.push({
          nodeId: node.id,
          code: 'MISSING_SKILL_VERSION',
          message: `SKILL node "${node.name}" does not specify a version. Latest version will be used.`,
          severity: 'warning',
        });
      }
    }
  }

  private validateSubChainReferences(
    nodes: ChainNode[],
    _errors: ValidationError[],
    warnings: ValidationWarning[]
  ): void {
    const subChainNodes = nodes.filter(n => n.type === 'SUB_CHAIN' && n.subChainConfig);

    for (const node of subChainNodes) {
      if (!node.subChainConfig!.chainVersion) {
        warnings.push({
          nodeId: node.id,
          code: 'MISSING_CHAIN_VERSION',
          message: `SUB_CHAIN node "${node.name}" does not specify a version. Latest version will be used.`,
          severity: 'warning',
        });
      }
    }
  }

  private validateSchemas(
    definition: WorkflowChainDefinition,
    errors: ValidationError[],
    _warnings: ValidationWarning[]
  ): void {
    // Validate input schema references
    if (definition.inputSchema) {
      for (const [fieldName, fieldDef] of Object.entries(definition.inputSchema)) {
        if (fieldDef.required && fieldDef.default === undefined) {
          // This is fine - required fields without defaults must be provided
        }
        if (!this.isValidSchemaType(fieldDef.type)) {
          errors.push({
            code: 'INVALID_INPUT_SCHEMA_TYPE',
            message: `Input field "${fieldName}" has invalid type: ${fieldDef.type}`,
            severity: 'error',
          });
        }
      }
    }

    // Validate output schema references
    if (definition.outputSchema) {
      const nodeIds = new Set(definition.nodes.map(n => n.id));

      for (const [fieldName, fieldDef] of Object.entries(definition.outputSchema)) {
        if (fieldDef.sourceNodeId && !nodeIds.has(fieldDef.sourceNodeId)) {
          errors.push({
            code: 'INVALID_OUTPUT_SOURCE_NODE',
            message: `Output field "${fieldName}" references non-existent node: ${fieldDef.sourceNodeId}`,
            severity: 'error',
          });
        }
      }
    }
  }

  private isValidSchemaType(type: string): boolean {
    const validTypes = [
      'string', 'number', 'boolean', 'object', 'array',
      'integer', 'null', 'any', 'date', 'datetime'
    ];
    return validTypes.includes(type.toLowerCase());
  }
}

export const workflowChainValidator = new WorkflowChainValidator();
