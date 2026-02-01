import { describe, it, expect } from 'vitest';
import { CompositionExecutor, ToolExecutor } from '../executor';
import { CompositionDefinitionSchema } from '../types';

const mockToolExecutor: ToolExecutor = {
  execute: async (skillId, toolName, params) => {
    return { executed: true, skillId, toolName, params };
  },
};

// Helper to create test definitions with defaults applied
const createDef = (partial: any) => CompositionDefinitionSchema.parse(partial);

describe('CompositionExecutor', () => {
  const executor = new CompositionExecutor();

  describe('execute', () => {
    it('should execute a simple INPUT -> OUTPUT composition', async () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'output',
            nodeType: 'OUTPUT',
            inputMappings: [{ sourceNodeId: 'input', sourceOutput: 'data', targetInput: 'result' }],
          },
        ],
        edges: [{ id: 'e1', sourceNodeId: 'input', targetNodeId: 'output' }],
      });

      const result = await executor.execute(definition, { data: 'hello' }, {
        composedSkillId: 'test-1',
        input: { data: 'hello' },
        dryRun: false,
        toolExecutor: mockToolExecutor,
      });

      expect(result.status).toBe('completed');
      expect(result.output).toBeDefined();
    });

    it('should execute skill nodes with tool executor', async () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'skill1',
            nodeType: 'SKILL',
            inputMappings: [{ sourceNodeId: 'input', sourceOutput: 'query', targetInput: 'query' }],
            config: { skillId: 'search-skill', toolName: 'search' },
          },
          {
            nodeId: 'output',
            nodeType: 'OUTPUT',
            inputMappings: [{ sourceNodeId: 'skill1', sourceOutput: 'executed', targetInput: 'result' }],
          },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'skill1' },
          { id: 'e2', sourceNodeId: 'skill1', targetNodeId: 'output' },
        ],
      });

      const result = await executor.execute(definition, { query: 'test query' }, {
        composedSkillId: 'test-2',
        input: { query: 'test query' },
        dryRun: false,
        toolExecutor: mockToolExecutor,
      });

      expect(result.status).toBe('completed');
      expect(result.nodeExecutions.length).toBe(3);
      expect(result.nodeExecutions.every(n => n.status === 'completed')).toBe(true);
    });

    it('should handle dry run mode', async () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'skill1',
            nodeType: 'SKILL',
            config: { skillId: 'test-skill', toolName: 'test_tool' },
          },
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'skill1' },
          { id: 'e2', sourceNodeId: 'skill1', targetNodeId: 'output' },
        ],
      });

      const result = await executor.execute(definition, {}, {
        composedSkillId: 'test-3',
        input: {},
        dryRun: true,
        toolExecutor: mockToolExecutor,
      });

      expect(result.status).toBe('completed');
      const skillExecution = result.nodeExecutions.find(n => n.nodeId === 'skill1');
      expect(skillExecution?.output).toHaveProperty('_dryRun', true);
    });

    it('should execute transform nodes', async () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'transform',
            nodeType: 'TRANSFORM',
            inputMappings: [{ sourceNodeId: 'input', sourceOutput: 'data', targetInput: 'data' }],
            config: { transformType: 'pick', fields: ['name', 'email'] },
          },
          {
            nodeId: 'output',
            nodeType: 'OUTPUT',
            inputMappings: [{ sourceNodeId: 'transform', sourceOutput: 'result', targetInput: 'result' }],
          },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'transform' },
          { id: 'e2', sourceNodeId: 'transform', targetNodeId: 'output' },
        ],
      });

      const result = await executor.execute(
        definition,
        { data: { name: 'John', email: 'john@example.com', age: 30 } },
        {
          composedSkillId: 'test-4',
          input: { data: { name: 'John', email: 'john@example.com', age: 30 } },
          dryRun: false,
          toolExecutor: mockToolExecutor,
        }
      );

      expect(result.status).toBe('completed');
    });

    it('should execute conditional nodes', async () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'cond',
            nodeType: 'CONDITIONAL',
            inputMappings: [{ sourceNodeId: 'input', sourceOutput: 'value', targetInput: 'value' }],
            condition: { type: 'greaterThan', left: '$input.value', right: 10 },
          },
          {
            nodeId: 'output',
            nodeType: 'OUTPUT',
            inputMappings: [{ sourceNodeId: 'cond', sourceOutput: 'branch', targetInput: 'branch' }],
          },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'cond' },
          { id: 'e2', sourceNodeId: 'cond', targetNodeId: 'output' },
        ],
      });

      const result = await executor.execute(definition, { value: 15 }, {
        composedSkillId: 'test-5',
        input: { value: 15 },
        dryRun: false,
        toolExecutor: mockToolExecutor,
      });

      expect(result.status).toBe('completed');
      const condExecution = result.nodeExecutions.find(n => n.nodeId === 'cond');
      expect(condExecution?.output).toHaveProperty('conditionResult', true);
      expect(condExecution?.output).toHaveProperty('branch', 'true');
    });

    it('should execute aggregate nodes', async () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'transform1',
            nodeType: 'TRANSFORM',
            config: { transformType: 'merge' },
          },
          {
            nodeId: 'transform2',
            nodeType: 'TRANSFORM',
            config: { transformType: 'merge' },
          },
          {
            nodeId: 'aggregate',
            nodeType: 'AGGREGATE',
            config: { aggregationType: 'array', sourceNodes: ['transform1', 'transform2'] },
          },
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'transform1' },
          { id: 'e2', sourceNodeId: 'input', targetNodeId: 'transform2' },
          { id: 'e3', sourceNodeId: 'transform1', targetNodeId: 'aggregate' },
          { id: 'e4', sourceNodeId: 'transform2', targetNodeId: 'aggregate' },
          { id: 'e5', sourceNodeId: 'aggregate', targetNodeId: 'output' },
        ],
      });

      const result = await executor.execute(definition, {}, {
        composedSkillId: 'test-6',
        input: {},
        dryRun: false,
        toolExecutor: mockToolExecutor,
      });

      expect(result.status).toBe('completed');
    });

    it('should report failed status when tool execution fails', async () => {
      const failingToolExecutor: ToolExecutor = {
        execute: async () => {
          throw new Error('Tool execution failed');
        },
      };

      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'skill1',
            nodeType: 'SKILL',
            config: { skillId: 'failing-skill', toolName: 'fail' },
          },
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'skill1' },
          { id: 'e2', sourceNodeId: 'skill1', targetNodeId: 'output' },
        ],
      });

      const result = await executor.execute(definition, {}, {
        composedSkillId: 'test-7',
        input: {},
        dryRun: false,
        toolExecutor: failingToolExecutor,
      });

      expect(result.status).toBe('failed');
      expect(result.error).toBe('Tool execution failed');
    });
  });
});
