import { describe, it, expect } from 'vitest';
import { SandboxExecutor, SandboxConfig, SandboxContext } from '../sandbox-executor';
import type { SkillToolInfo, MockResponse } from '../types';

describe('SandboxExecutor', () => {
  const executor = new SandboxExecutor();

  const sampleTool: SkillToolInfo = {
    name: 'test_tool',
    description: 'A test tool',
    parameters: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search query' },
      },
      required: ['query'],
    },
  };

  const createContext = (mockData: Record<string, MockResponse> = {}): SandboxContext => ({
    skillId: 'test-skill',
    skillVersion: '1.0.0',
    config: {},
    mockData,
  });

  describe('executeTool', () => {
    it('should execute simple tool', async () => {
      const context = createContext();
      const result = await executor.executeTool(
        sampleTool,
        { query: 'test' },
        context
      );

      expect(result.toolName).toBe('test_tool');
      expect(result.parameters).toEqual({ query: 'test' });
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('should use mock response when available', async () => {
      const mockResponse: MockResponse = {
        toolName: 'test_tool',
        response: { results: ['a', 'b', 'c'] },
        delay: 0,
      };
      const context = createContext({ test_tool: mockResponse });

      const result = await executor.executeTool(
        sampleTool,
        { query: 'test' },
        context
      );

      expect(result.usedMock).toBe(true);
      expect(result.result).toEqual(mockResponse.response);
    });

    it('should return error for invalid parameters', async () => {
      const context = createContext();
      const result = await executor.executeTool(
        sampleTool,
        {}, // Missing required 'query'
        context
      );

      expect(result.status).toBe('failed');
      expect(result.error).toBeDefined();
    });

    it('should track execution duration', async () => {
      const context = createContext();
      const result = await executor.executeTool(
        sampleTool,
        { query: 'test' },
        context
      );

      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    });

    it('should apply custom config when provided', async () => {
      const context = createContext();
      const customConfig: Partial<SandboxConfig> = {
        cpuLimitMs: 10000,
        memoryLimitMb: 256,
      };

      const result = await executor.executeTool(
        sampleTool,
        { query: 'test' },
        context,
        customConfig
      );

      expect(result.toolName).toBe('test_tool');
    });
  });
});
