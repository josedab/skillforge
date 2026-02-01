import { describe, it, expect, beforeEach } from 'vitest';
import { CompositionValidator } from '../validator';
import { CompositionDefinitionSchema } from '../types';

// Helper to create test definitions with defaults applied
const createDef = (partial: any) => CompositionDefinitionSchema.parse(partial);

describe('CompositionValidator', () => {
  let validator: CompositionValidator;

  beforeEach(() => {
    validator = new CompositionValidator();
  });

  describe('validate', () => {
    it('should validate a simple valid composition', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'skill1',
            nodeType: 'SKILL',
            inputMappings: [{ sourceNodeId: 'input', sourceOutput: 'data', targetInput: 'input' }],
            config: { skillId: 'skill-123', toolName: 'my_tool' },
          },
          {
            nodeId: 'output',
            nodeType: 'OUTPUT',
            inputMappings: [{ sourceNodeId: 'skill1', sourceOutput: 'result', targetInput: 'data' }],
          },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'skill1' },
          { id: 'e2', sourceNodeId: 'skill1', targetNodeId: 'output' },
        ],
      });

      const result = validator.validate(definition);

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should fail when missing INPUT node', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [],
      });

      const result = validator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'MISSING_INPUT_NODE')).toBe(true);
    });

    it('should fail when missing OUTPUT node', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
        ],
        edges: [],
      });

      const result = validator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'MISSING_OUTPUT_NODE')).toBe(true);
    });

    it('should fail when SKILL node missing skillId', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'skill1',
            nodeType: 'SKILL',
            config: { toolName: 'my_tool' }, // Missing skillId
          },
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'skill1' },
          { id: 'e2', sourceNodeId: 'skill1', targetNodeId: 'output' },
        ],
      });

      const result = validator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'MISSING_SKILL_ID')).toBe(true);
    });

    it('should fail when edge references non-existent node', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'nonexistent' },
        ],
      });

      const result = validator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'INVALID_EDGE_TARGET')).toBe(true);
    });

    it('should detect cycles in the graph', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          { nodeId: 'a', nodeType: 'TRANSFORM', config: { transformType: 'map' } },
          { nodeId: 'b', nodeType: 'TRANSFORM', config: { transformType: 'map' } },
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'a' },
          { id: 'e2', sourceNodeId: 'a', targetNodeId: 'b' },
          { id: 'e3', sourceNodeId: 'b', targetNodeId: 'a' }, // Cycle!
          { id: 'e4', sourceNodeId: 'b', targetNodeId: 'output' },
        ],
      });

      const result = validator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'CYCLE_DETECTED')).toBe(true);
    });

    it('should warn about unreachable nodes', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          { nodeId: 'output', nodeType: 'OUTPUT' },
          { nodeId: 'orphan', nodeType: 'TRANSFORM', config: { transformType: 'map' } },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'output' },
        ],
      });

      const result = validator.validate(definition);

      expect(result.warnings.some(w => w.code === 'UNREACHABLE_NODE')).toBe(true);
    });

    it('should require condition for CONDITIONAL nodes', () => {
      const definition = createDef({
        version: '1.0',
        nodes: [
          { nodeId: 'input', nodeType: 'INPUT' },
          {
            nodeId: 'cond',
            nodeType: 'CONDITIONAL',
            // Missing condition
          },
          { nodeId: 'output', nodeType: 'OUTPUT' },
        ],
        edges: [
          { id: 'e1', sourceNodeId: 'input', targetNodeId: 'cond' },
          { id: 'e2', sourceNodeId: 'cond', targetNodeId: 'output' },
        ],
      });

      const result = validator.validate(definition);

      expect(result.isValid).toBe(false);
      expect(result.errors.some(e => e.code === 'MISSING_CONDITION')).toBe(true);
    });
  });
});
