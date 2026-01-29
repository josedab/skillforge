import { describe, it, expect } from 'vitest';
import { defineSkill, defineTool } from '../index';

describe('SDK', () => {
  describe('defineSkill', () => {
    it('should create a skill factory', () => {
      const skillFactory = defineSkill({
        name: '@test/my-skill',
        version: '1.0.0',
        tools: [
          defineTool({
            name: 'test_tool',
            description: 'A test tool',
            execute: async () => ({ result: 'ok' }),
          }),
        ],
      });

      expect(skillFactory).toBeDefined();
      expect(typeof skillFactory).toBe('function');
    });

    it('should create a skill instance from factory', () => {
      const skillFactory = defineSkill<{ apiKey: string }>({
        name: '@test/my-skill',
        version: '1.0.0',
        tools: [
          defineTool({
            name: 'test_tool',
            description: 'A test tool',
            execute: async () => ({ result: 'ok' }),
          }),
        ],
      });

      const skill = skillFactory({ apiKey: 'test-key' });

      expect(skill.name).toBe('@test/my-skill');
      expect(skill.version).toBe('1.0.0');
      expect(skill.config.apiKey).toBe('test-key');
      expect(skill.tools).toHaveLength(1);
    });

    it('should throw for invalid skill name', () => {
      expect(() =>
        defineSkill({
          name: 'invalid-name',
          version: '1.0.0',
          tools: [
            defineTool({
              name: 'test_tool',
              description: 'A test tool',
              execute: async () => ({}),
            }),
          ],
        })
      ).toThrow('Skill name must be in format @namespace/package-name');
    });

    it('should throw for invalid version', () => {
      expect(() =>
        defineSkill({
          name: '@test/my-skill',
          version: 'invalid',
          tools: [
            defineTool({
              name: 'test_tool',
              description: 'A test tool',
              execute: async () => ({}),
            }),
          ],
        })
      ).toThrow('Skill version must be valid semver');
    });

    it('should throw for empty tools', () => {
      expect(() =>
        defineSkill({
          name: '@test/my-skill',
          version: '1.0.0',
          tools: [],
        })
      ).toThrow('Skill must define at least one tool');
    });
  });

  describe('defineTool', () => {
    it('should create a tool definition', () => {
      const tool = defineTool({
        name: 'my_tool',
        description: 'Does something useful',
        parameters: {
          type: 'object',
          properties: {
            input: { type: 'string', description: 'Input value' },
          },
          required: ['input'],
        },
        execute: async (params, _ctx) => {
          return { output: (params as { input: string }).input };
        },
      });

      expect(tool.name).toBe('my_tool');
      expect(tool.description).toBe('Does something useful');
      expect(tool.parameters?.required).toContain('input');
      expect(tool.execute).toBeDefined();
    });
  });

  describe('skill instance', () => {
    it('should return tool definitions', () => {
      const skillFactory = defineSkill({
        name: '@test/my-skill',
        version: '1.0.0',
        tools: [
          defineTool({
            name: 'tool_a',
            description: 'Tool A',
            execute: async () => ({ a: 1 }),
          }),
          defineTool({
            name: 'tool_b',
            description: 'Tool B',
            parameters: {
              type: 'object',
              properties: { x: { type: 'number' } },
            },
            execute: async () => ({ b: 2 }),
          }),
        ],
      });

      const skill = skillFactory({});
      const tools = skill.getTools();

      expect(tools).toHaveLength(2);
      expect(tools[0].name).toBe('tool_a');
      expect(tools[1].name).toBe('tool_b');
    });

    it('should execute tools', async () => {
      const skillFactory = defineSkill<{ multiplier: number }>({
        name: '@test/my-skill',
        version: '1.0.0',
        tools: [
          defineTool({
            name: 'multiply',
            description: 'Multiply by config multiplier',
            execute: async (params, ctx) => {
              const { value } = params as { value: number };
              return { result: value * ctx.config.multiplier };
            },
          }),
        ],
      });

      const skill = skillFactory({ multiplier: 3 });
      const result = await skill.executeTool('multiply', { value: 5 });

      expect(result).toEqual({ result: 15 });
    });

    it('should throw for unknown tool', async () => {
      const skillFactory = defineSkill({
        name: '@test/my-skill',
        version: '1.0.0',
        tools: [
          defineTool({
            name: 'existing_tool',
            description: 'Exists',
            execute: async () => ({}),
          }),
        ],
      });

      const skill = skillFactory({});

      await expect(skill.executeTool('nonexistent', {})).rejects.toThrow(
        'Tool not found: nonexistent'
      );
    });

    it('should initialize and shutdown', async () => {
      let initCalled = false;
      let shutdownCalled = false;

      const skillFactory = defineSkill({
        name: '@test/my-skill',
        version: '1.0.0',
        tools: [
          defineTool({
            name: 'test',
            description: 'Test',
            execute: async () => ({}),
          }),
        ],
        initialize: async () => {
          initCalled = true;
        },
        shutdown: async () => {
          shutdownCalled = true;
        },
      });

      const skill = skillFactory({});

      await skill.initialize();
      expect(initCalled).toBe(true);

      await skill.shutdown();
      expect(shutdownCalled).toBe(true);
    });
  });
});
