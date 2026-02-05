import { describe, it, expect, beforeEach } from 'vitest';
import { workflowChainValidator } from '../validator';
import { workflowChainExecutor, ExecutionContext, SkillExecutor } from '../executor';
import { WorkflowChainDefinition, ChainNode, ChainConnection } from '../types';

describe('WorkflowChainValidator', () => {
  describe('validate', () => {
    it('should validate a simple chain with START and END nodes', () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Simple Chain',
          tags: [],
        },
      };

      const result = workflowChainValidator.validate(definition);

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should fail validation for missing START node', () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 0, y: 0 },
            tags: [],
          },
        ],
        connections: [],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Invalid Chain',
          tags: [],
        },
      };

      const result = workflowChainValidator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'MISSING_START_NODE')).toBe(true);
    });

    it('should fail validation for SKILL node without skillConfig', () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'skill',
            type: 'SKILL',
            name: 'My Skill',
            position: { x: 100, y: 0 },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'skill' },
          { id: 'conn2', sourceNodeId: 'skill', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Skill Chain',
          tags: [],
        },
      };

      const result = workflowChainValidator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'MISSING_SKILL_CONFIG')).toBe(true);
    });

    it('should fail validation for duplicate node IDs', () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'node1',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'node1',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Duplicate Node Chain',
          tags: [],
        },
      };

      const result = workflowChainValidator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'DUPLICATE_NODE_ID')).toBe(true);
    });

    it('should fail validation for connection to non-existent node', () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'nonexistent' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Invalid Connection Chain',
          tags: [],
        },
      };

      const result = workflowChainValidator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'INVALID_TARGET_NODE')).toBe(true);
    });

    it('should warn about unreachable nodes', () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
          {
            id: 'orphan',
            type: 'TRANSFORM',
            name: 'Orphan',
            position: { x: 100, y: 100 },
            transformConfig: { operation: 'MERGE' },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Orphan Node Chain',
          tags: [],
        },
      };

      const result = workflowChainValidator.validate(definition);

      expect(result.warnings.some(w => w.code === 'UNREACHABLE_NODE')).toBe(true);
    });
  });
});

describe('WorkflowChainExecutor', () => {
  let mockSkillExecutor: SkillExecutor;

  beforeEach(() => {
    mockSkillExecutor = {
      execute: async (skillId, toolName, params) => {
        return { skillId, toolName, params, success: true };
      },
    };
  });

  const createContext = (input: Record<string, unknown> = {}): ExecutionContext => ({
    chainId: 'test-chain-id',
    executionId: 'test-execution-id',
    input,
    variables: new Map(),
    nodeOutputs: new Map(),
    dryRun: false,
    skillExecutor: mockSkillExecutor,
  });

  describe('execute', () => {
    it('should execute a simple START -> END chain', async () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Simple Chain',
          tags: [],
        },
      };

      const context = createContext({ foo: 'bar' });
      const result = await workflowChainExecutor.execute(definition, context);

      expect(result.status).toBe('COMPLETED');
      expect(result.nodeExecutions).toHaveLength(2);
      expect(result.nodeExecutions.every(n => n.status === 'COMPLETED')).toBe(true);
    });

    it('should execute a chain with SKILL node', async () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'skill',
            type: 'SKILL',
            name: 'Test Skill',
            position: { x: 100, y: 0 },
            skillConfig: {
              skillId: 'test-skill',
              toolName: 'test_tool',
              inputMappings: {},
              staticInputs: { value: 'test' },
            },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'skill' },
          { id: 'conn2', sourceNodeId: 'skill', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Skill Chain',
          tags: [],
        },
      };

      const context = createContext();
      const result = await workflowChainExecutor.execute(definition, context);

      expect(result.status).toBe('COMPLETED');
      expect(result.nodeExecutions).toHaveLength(3);

      const skillExecution = result.nodeExecutions.find(n => n.nodeId === 'skill');
      expect(skillExecution?.status).toBe('COMPLETED');
      expect(skillExecution?.output).toMatchObject({
        skillId: 'test-skill',
        toolName: 'test_tool',
      });
    });

    it('should execute a chain with TRANSFORM node', async () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'transform',
            type: 'TRANSFORM',
            name: 'Transform',
            position: { x: 100, y: 0 },
            transformConfig: {
              operation: 'PICK',
              fields: ['name', 'email'],
            },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'transform' },
          { id: 'conn2', sourceNodeId: 'transform', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Transform Chain',
          tags: [],
        },
      };

      const context = createContext({
        name: 'John',
        email: 'john@example.com',
        age: 30,
        address: '123 Main St',
      });
      const result = await workflowChainExecutor.execute(definition, context);

      expect(result.status).toBe('COMPLETED');
    });

    it('should handle CONDITION node correctly', async () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'condition',
            type: 'CONDITION',
            name: 'Check Value',
            position: { x: 100, y: 0 },
            conditionConfig: {
              conditions: [
                {
                  id: 'cond1',
                  leftOperand: '$input.value',
                  operator: 'GREATER_THAN',
                  rightOperand: 10,
                },
              ],
              defaultLogicalOperator: 'AND',
            },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'condition' },
          { id: 'conn2', sourceNodeId: 'condition', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Condition Chain',
          tags: [],
        },
      };

      const context = createContext({ value: 15 });
      const result = await workflowChainExecutor.execute(definition, context);

      expect(result.status).toBe('COMPLETED');

      const conditionExecution = result.nodeExecutions.find(n => n.nodeId === 'condition');
      expect(conditionExecution?.output?.result).toBe(true);
      expect(conditionExecution?.output?.branch).toBe('true');
    });

    it('should handle dry run mode', async () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'skill',
            type: 'SKILL',
            name: 'Test Skill',
            position: { x: 100, y: 0 },
            skillConfig: {
              skillId: 'test-skill',
              toolName: 'test_tool',
              inputMappings: {},
              staticInputs: {},
            },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'skill' },
          { id: 'conn2', sourceNodeId: 'skill', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Dry Run Chain',
          tags: [],
        },
      };

      const context = createContext();
      context.dryRun = true;

      const result = await workflowChainExecutor.execute(definition, context);

      expect(result.status).toBe('COMPLETED');

      const skillExecution = result.nodeExecutions.find(n => n.nodeId === 'skill');
      expect(skillExecution?.output?._dryRun).toBe(true);
    });

    it('should handle errors with retry', async () => {
      let callCount = 0;
      const failingExecutor: SkillExecutor = {
        execute: async () => {
          callCount++;
          if (callCount < 2) {
            throw new Error('Transient error');
          }
          return { success: true };
        },
      };

      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'skill',
            type: 'SKILL',
            name: 'Flaky Skill',
            position: { x: 100, y: 0 },
            skillConfig: {
              skillId: 'flaky-skill',
              toolName: 'flaky_tool',
              inputMappings: {},
              staticInputs: {},
            },
            errorHandling: {
              strategy: 'RETRY',
              retryConfig: {
                maxAttempts: 3,
                initialDelayMs: 10,
                maxDelayMs: 100,
                backoffMultiplier: 2,
                retryOn: ['TIMEOUT', 'TRANSIENT_ERROR'],
              },
            },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 200, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'skill' },
          { id: 'conn2', sourceNodeId: 'skill', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Retry Chain',
          tags: [],
        },
      };

      const context: ExecutionContext = {
        chainId: 'test-chain-id',
        executionId: 'test-execution-id',
        input: {},
        variables: new Map(),
        nodeOutputs: new Map(),
        dryRun: false,
        skillExecutor: failingExecutor,
      };

      const result = await workflowChainExecutor.execute(definition, context);

      expect(result.status).toBe('COMPLETED');
      expect(callCount).toBe(2);

      const skillExecution = result.nodeExecutions.find(n => n.nodeId === 'skill');
      expect(skillExecution?.retryCount).toBe(1);
    });

    it('should execute VARIABLE_SET and VARIABLE_GET nodes', async () => {
      const definition: WorkflowChainDefinition = {
        version: '2.0',
        nodes: [
          {
            id: 'start',
            type: 'START',
            name: 'Start',
            position: { x: 0, y: 0 },
            tags: [],
          },
          {
            id: 'set_var',
            type: 'VARIABLE_SET',
            name: 'Set Variable',
            position: { x: 100, y: 0 },
            variableSetConfig: {
              variableName: 'myVar',
              value: 'Hello World',
              scope: 'chain',
            },
            tags: [],
          },
          {
            id: 'get_var',
            type: 'VARIABLE_GET',
            name: 'Get Variable',
            position: { x: 200, y: 0 },
            variableGetConfig: {
              variableName: 'myVar',
              scope: 'chain',
            },
            tags: [],
          },
          {
            id: 'end',
            type: 'END',
            name: 'End',
            position: { x: 300, y: 0 },
            tags: [],
          },
        ],
        connections: [
          { id: 'conn1', sourceNodeId: 'start', targetNodeId: 'set_var' },
          { id: 'conn2', sourceNodeId: 'set_var', targetNodeId: 'get_var' },
          { id: 'conn3', sourceNodeId: 'get_var', targetNodeId: 'end' },
        ],
        variables: {},
        timeout: 300000,
        metadata: {
          name: 'Variable Chain',
          tags: [],
        },
      };

      const context = createContext();
      const result = await workflowChainExecutor.execute(definition, context);

      expect(result.status).toBe('COMPLETED');

      const getVarExecution = result.nodeExecutions.find(n => n.nodeId === 'get_var');
      expect(getVarExecution?.output?.value).toBe('Hello World');
    });
  });
});
