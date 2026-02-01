/**
 * Visual Builder Service Tests
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  VisualBuilderService,
  NodeTypeSchema,
  BuilderNodeSchema,
  ConnectionSchema,
  type BuilderNode,
  type VisualSkill,
} from '../index';

// Mock Prisma
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

// Mock logger
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

describe('VisualBuilderService', () => {
  let service: VisualBuilderService;
  const testUserId = 'test-user-123';

  beforeEach(() => {
    service = new VisualBuilderService();
  });

  // ==========================================================================
  // Schema Validation Tests
  // ==========================================================================

  describe('Schema Validation', () => {
    describe('NodeTypeSchema', () => {
      it('should accept valid node types', () => {
        const validTypes = [
          'api_call', 'transform', 'condition', 'loop',
          'input', 'output', 'database', 'webhook', 'ai_prompt', 'code_block'
        ];

        validTypes.forEach(type => {
          expect(() => NodeTypeSchema.parse(type)).not.toThrow();
        });
      });

      it('should reject invalid node types', () => {
        expect(() => NodeTypeSchema.parse('invalid_type')).toThrow();
      });
    });

    describe('BuilderNodeSchema', () => {
      it('should validate a valid builder node', () => {
        const validNode = {
          id: 'node-1',
          type: 'api_call',
          position: { x: 100, y: 200 },
          data: {
            label: 'Fetch Users',
            description: 'Fetches users from API',
            config: { url: 'https://api.example.com/users', method: 'GET' },
          },
          ports: {
            inputs: [{ id: 'in-1', name: 'input', type: 'input', dataType: 'any' }],
            outputs: [{ id: 'out-1', name: 'output', type: 'output', dataType: 'array' }],
          },
        };

        const result = BuilderNodeSchema.parse(validNode);
        expect(result.id).toBe('node-1');
        expect(result.type).toBe('api_call');
      });

      it('should reject node with missing required fields', () => {
        const invalidNode = {
          id: 'node-1',
          // missing type
          position: { x: 100, y: 200 },
        };

        expect(() => BuilderNodeSchema.parse(invalidNode)).toThrow();
      });
    });

    describe('ConnectionSchema', () => {
      it('should validate a valid connection', () => {
        const validConnection = {
          id: 'conn-1',
          sourceNodeId: 'node-1',
          sourcePortId: 'out-1',
          targetNodeId: 'node-2',
          targetPortId: 'in-1',
        };

        const result = ConnectionSchema.parse(validConnection);
        expect(result.id).toBe('conn-1');
        expect(result.sourceNodeId).toBe('node-1');
      });
    });
  });

  // ==========================================================================
  // Save/Load Visual Skills Tests
  // ==========================================================================

  describe('saveVisualSkill', () => {
    const createTestSkill = (): VisualSkill => ({
      id: 'skill-1',
      name: 'Test Skill',
      description: 'A test skill',
      nodes: [
        {
          id: 'input-1',
          type: 'input',
          position: { x: 0, y: 0 },
          data: { label: 'Input', config: {} },
          ports: { inputs: [], outputs: [{ id: 'out-1', name: 'output', type: 'output', dataType: 'any' }] },
        },
        {
          id: 'api-1',
          type: 'api_call',
          position: { x: 200, y: 0 },
          data: {
            label: 'Fetch Data',
            config: { url: 'https://api.example.com', method: 'GET' },
          },
          ports: {
            inputs: [{ id: 'in-1', name: 'input', type: 'input', dataType: 'any' }],
            outputs: [{ id: 'out-1', name: 'output', type: 'output', dataType: 'any' }],
          },
        },
      ],
      connections: [
        {
          id: 'conn-1',
          sourceNodeId: 'input-1',
          sourcePortId: 'out-1',
          targetNodeId: 'api-1',
          targetPortId: 'in-1',
        },
      ],
      config: {
        inputSchema: { type: 'object' },
        outputSchema: { type: 'object' },
      },
    });

    it('should save a visual skill successfully', async () => {
      const skill = createTestSkill();

      const result = await service.saveVisualSkill({
        userId: testUserId,
        skill,
      });

      expect(result.id).toBe('skill-1');
      expect(result.skillId).toBe('skill-1');
    });

    it('should update an existing visual skill', async () => {
      const skill = createTestSkill();

      // Save first time
      await service.saveVisualSkill({ userId: testUserId, skill });

      // Update
      skill.description = 'Updated description';
      const result = await service.saveVisualSkill({ userId: testUserId, skill });

      expect(result.id).toBe('skill-1');
      
      const retrieved = await service.getVisualSkill('skill-1');
      expect(retrieved?.description).toBe('Updated description');
    });
  });

  describe('getVisualSkill', () => {
    it('should return null for non-existent skill', async () => {
      const result = await service.getVisualSkill('non-existent');
      expect(result).toBeNull();
    });

    it('should return saved skill', async () => {
      const skill: VisualSkill = {
        id: 'get-test-skill',
        name: 'Get Test Skill',
        description: 'Test',
        nodes: [],
        connections: [],
        config: { inputSchema: {}, outputSchema: {} },
      };

      await service.saveVisualSkill({ userId: testUserId, skill });
      
      const result = await service.getVisualSkill('get-test-skill');
      expect(result).not.toBeNull();
      expect(result?.name).toBe('Get Test Skill');
    });
  });

  describe('listVisualSkills', () => {
    it('should list skills for a user', async () => {
      const userId = 'list-test-user';
      
      // Save multiple skills
      for (let i = 1; i <= 3; i++) {
        await service.saveVisualSkill({
          userId,
          skill: {
            id: `list-skill-${i}`,
            name: `List Skill ${i}`,
            description: `Description ${i}`,
            nodes: [],
            connections: [],
            config: { inputSchema: {}, outputSchema: {} },
          },
        });
      }

      const skills = await service.listVisualSkills(userId);
      expect(skills.length).toBe(3);
      expect(skills[0].name).toContain('List Skill');
    });

    it('should return empty array for user with no skills', async () => {
      const skills = await service.listVisualSkills('no-skills-user');
      expect(skills).toEqual([]);
    });
  });

  describe('deleteVisualSkill', () => {
    it('should delete a skill owned by user', async () => {
      const skill: VisualSkill = {
        id: 'delete-test-skill',
        name: 'Delete Test',
        description: 'To be deleted',
        nodes: [],
        connections: [],
        config: { inputSchema: {}, outputSchema: {} },
      };

      await service.saveVisualSkill({ userId: testUserId, skill });
      await service.deleteVisualSkill('delete-test-skill', testUserId);

      const result = await service.getVisualSkill('delete-test-skill');
      expect(result).toBeNull();
    });

    it('should throw error for non-existent skill', async () => {
      await expect(
        service.deleteVisualSkill('non-existent', testUserId)
      ).rejects.toThrow();
    });

    it('should throw error when user does not own skill', async () => {
      const skill: VisualSkill = {
        id: 'owned-by-other',
        name: 'Other User Skill',
        description: 'Owned by another user',
        nodes: [],
        connections: [],
        config: { inputSchema: {}, outputSchema: {} },
      };

      await service.saveVisualSkill({ userId: 'other-user', skill });

      await expect(
        service.deleteVisualSkill('owned-by-other', testUserId)
      ).rejects.toThrow();
    });
  });

  // ==========================================================================
  // Code Generation Tests
  // ==========================================================================

  describe('generateCode', () => {
    const createSkillWithNodes = (nodes: BuilderNode[]): VisualSkill => ({
      id: 'gen-skill',
      name: 'Generated Skill',
      description: 'A skill for code generation testing',
      nodes,
      connections: [],
      config: { inputSchema: {}, outputSchema: {} },
    });

    it('should generate TypeScript code', async () => {
      const skill = createSkillWithNodes([
        {
          id: 'api-1',
          type: 'api_call',
          position: { x: 0, y: 0 },
          data: {
            label: 'Fetch Users',
            description: 'Fetches user data',
            config: { url: 'https://api.example.com/users', method: 'GET' },
          },
          ports: {
            inputs: [{ id: 'in-1', name: 'input', type: 'input', dataType: 'any' }],
            outputs: [{ id: 'out-1', name: 'output', type: 'output', dataType: 'any' }],
          },
        },
      ]);

      const result = await service.generateCode({
        skill,
        options: { format: 'typescript', includeTests: false, includeTypes: true },
      });

      expect(result.code).toContain('import { defineSkill, defineTool }');
      expect(result.code).toContain('async function fetchUsers');
      expect(result.code).toContain('https://api.example.com/users');
      expect(result.code).toContain('interface ToolContext');
    });

    it('should generate JavaScript code', async () => {
      const skill = createSkillWithNodes([
        {
          id: 'transform-1',
          type: 'transform',
          position: { x: 0, y: 0 },
          data: {
            label: 'Transform Data',
            config: { transform: 'return { transformed: input };' },
          },
          ports: {
            inputs: [{ id: 'in-1', name: 'input', type: 'input', dataType: 'any' }],
            outputs: [{ id: 'out-1', name: 'output', type: 'output', dataType: 'any' }],
          },
        },
      ]);

      const result = await service.generateCode({
        skill,
        options: { format: 'javascript', includeTests: false, includeTypes: false },
      });

      // JavaScript should not have type annotations
      expect(result.code).not.toContain('interface');
      expect(result.code).toContain('async function transformData');
    });

    it('should generate test code when requested', async () => {
      const skill = createSkillWithNodes([
        {
          id: 'db-1',
          type: 'database',
          position: { x: 0, y: 0 },
          data: {
            label: 'Query Database',
            config: { operation: 'query' },
          },
          ports: {
            inputs: [{ id: 'in-1', name: 'input', type: 'input', dataType: 'any' }],
            outputs: [{ id: 'out-1', name: 'output', type: 'output', dataType: 'any' }],
          },
        },
      ]);

      const result = await service.generateCode({
        skill,
        options: { format: 'typescript', includeTests: true, includeTypes: true },
      });

      expect(result.testCode).toBeDefined();
      expect(result.testCode).toContain('describe');
      expect(result.testCode).toContain('query_database');
    });

    it('should generate manifest', async () => {
      const skill = createSkillWithNodes([
        {
          id: 'condition-1',
          type: 'condition',
          position: { x: 0, y: 0 },
          data: {
            label: 'Check Value',
            config: { expression: 'data.value > 10' },
          },
          ports: {
            inputs: [{ id: 'in-1', name: 'input', type: 'input', dataType: 'any' }],
            outputs: [{ id: 'out-1', name: 'true', type: 'output', dataType: 'any' }],
          },
        },
      ]);

      const result = await service.generateCode({ skill });

      expect(result.manifest).toBeDefined();
      expect((result.manifest as { name: string }).name).toBe('@skillforge/generated-skill');
      expect((result.manifest as { tools: unknown[] }).tools.length).toBe(1);
    });

    it('should handle all node types', async () => {
      const allNodeTypes: BuilderNode[] = [
        { id: 'api', type: 'api_call', position: { x: 0, y: 0 }, data: { label: 'API', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'transform', type: 'transform', position: { x: 0, y: 0 }, data: { label: 'Transform', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'condition', type: 'condition', position: { x: 0, y: 0 }, data: { label: 'Condition', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'loop', type: 'loop', position: { x: 0, y: 0 }, data: { label: 'Loop', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'database', type: 'database', position: { x: 0, y: 0 }, data: { label: 'Database', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'ai_prompt', type: 'ai_prompt', position: { x: 0, y: 0 }, data: { label: 'AI', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'code_block', type: 'code_block', position: { x: 0, y: 0 }, data: { label: 'Code', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'webhook', type: 'webhook', position: { x: 0, y: 0 }, data: { label: 'Webhook', config: {} }, ports: { inputs: [], outputs: [] } },
      ];

      const skill = createSkillWithNodes(allNodeTypes);
      const result = await service.generateCode({ skill });

      expect(result.code).toContain('async function api');
      expect(result.code).toContain('async function transform');
      expect(result.code).toContain('async function condition');
      expect(result.code).toContain('async function loop');
      expect(result.code).toContain('async function database');
      expect(result.code).toContain('async function ai');
      expect(result.code).toContain('async function code');
      expect(result.code).toContain('async function webhook');
    });

    it('should skip input/output nodes in code generation', async () => {
      const skill = createSkillWithNodes([
        { id: 'input', type: 'input', position: { x: 0, y: 0 }, data: { label: 'Input', config: {} }, ports: { inputs: [], outputs: [] } },
        { id: 'output', type: 'output', position: { x: 0, y: 0 }, data: { label: 'Output', config: {} }, ports: { inputs: [], outputs: [] } },
      ]);

      const result = await service.generateCode({ skill });

      // Should not generate tool definitions for input/output nodes
      expect((result.manifest as { tools: unknown[] }).tools.length).toBe(0);
    });
  });

  // ==========================================================================
  // Edge Cases
  // ==========================================================================

  describe('Edge Cases', () => {
    it('should handle special characters in skill names', async () => {
      const skill: VisualSkill = {
        id: 'special-chars-skill',
        name: 'My Awesome Skill! (v2.0)',
        description: 'Has special characters',
        nodes: [
          {
            id: 'node-1',
            type: 'api_call',
            position: { x: 0, y: 0 },
            data: { label: 'Get Data @ API', config: {} },
            ports: { inputs: [], outputs: [] },
          },
        ],
        connections: [],
        config: { inputSchema: {}, outputSchema: {} },
      };

      const result = await service.generateCode({ skill });
      
      // Should create valid identifiers (special chars converted to camelCase)
      expect(result.code).toContain('myAwesomeSkillV20Skill');
      expect(result.code).toContain('getDataApi'); // camelCase conversion
    });

    it('should handle empty nodes array', async () => {
      const skill: VisualSkill = {
        id: 'empty-nodes-skill',
        name: 'Empty Skill',
        description: 'No nodes',
        nodes: [],
        connections: [],
        config: { inputSchema: {}, outputSchema: {} },
      };

      const result = await service.generateCode({ skill });
      
      expect(result.code).toContain('defineSkill');
      expect((result.manifest as { tools: unknown[] }).tools.length).toBe(0);
    });
  });
});
