import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MCPServer } from '../server';
import type { MCPServerConfig } from '../types';

// Mock dependencies
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    skillDownload: {
      create: vi.fn().mockResolvedValue({}),
    },
    skillEventLog: {
      create: vi.fn().mockResolvedValue({}),
    },
  },
}));

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

describe('MCPServer', () => {
  let server: MCPServer;
  const config: MCPServerConfig = {
    name: 'test-server',
    version: '1.0.0',
    transport: 'http',
  };

  beforeEach(() => {
    server = new MCPServer(config);
  });

  describe('lifecycle', () => {
    it('should start successfully', async () => {
      await server.start();
      const status = server.getStatus();
      expect(status.status).toBe('running');
      expect(status.config.name).toBe('test-server');
    });

    it('should stop successfully', async () => {
      await server.start();
      await server.stop();
      const status = server.getStatus();
      expect(status.status).toBe('stopped');
    });

    it('should handle multiple start calls gracefully', async () => {
      await server.start();
      await server.start(); // Should not throw
      const status = server.getStatus();
      expect(status.status).toBe('running');
    });
  });

  describe('initialize handshake', () => {
    beforeEach(async () => {
      await server.start();
    });

    it('should handle initialize request', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: true, resources: true, prompts: true },
          clientInfo: { name: 'test-client', version: '1.0.0' },
        },
      });

      expect(response.error).toBeUndefined();
      expect(response.result).toBeDefined();
      const result = response.result as { protocolVersion: string; serverInfo: { name: string } };
      expect(result.protocolVersion).toBe('2024-11-05');
      expect(result.serverInfo.name).toBe('test-server');
    });

    it('should handle ping request', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'ping',
      });

      expect(response.error).toBeUndefined();
      expect(response.result).toEqual({});
    });
  });

  describe('tools', () => {
    beforeEach(async () => {
      await server.start();
    });

    it('should list tools', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
      });

      expect(response.error).toBeUndefined();
      const result = response.result as { tools: unknown[] };
      expect(result.tools).toBeDefined();
      expect(Array.isArray(result.tools)).toBe(true);
    });

    it('should return error for unknown tool', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: {
          name: 'nonexistent_tool',
          arguments: {},
        },
      });

      expect(response.error).toBeDefined();
      expect(response.error?.message).toContain('not found');
    });
  });

  describe('resources', () => {
    beforeEach(async () => {
      await server.start();
    });

    it('should list resources', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'resources/list',
      });

      expect(response.error).toBeUndefined();
      const result = response.result as { resources: unknown[] };
      expect(result.resources).toBeDefined();
      expect(Array.isArray(result.resources)).toBe(true);
    });

    it('should list resource templates', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'resources/templates/list',
      });

      expect(response.error).toBeUndefined();
      const result = response.result as { resourceTemplates: unknown[] };
      expect(result.resourceTemplates).toBeDefined();
      expect(result.resourceTemplates.length).toBeGreaterThan(0);
    });
  });

  describe('prompts', () => {
    beforeEach(async () => {
      await server.start();
    });

    it('should list prompts including built-in ones', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'prompts/list',
      });

      expect(response.error).toBeUndefined();
      const result = response.result as { prompts: Array<{ name: string }> };
      expect(result.prompts).toBeDefined();
      
      // Should include built-in prompts
      const promptNames = result.prompts.map(p => p.name);
      expect(promptNames).toContain('skill_discovery');
      expect(promptNames).toContain('skill_comparison');
      expect(promptNames).toContain('skill_usage_guide');
    });

    it('should get skill_discovery prompt', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'prompts/get',
        params: {
          name: 'skill_discovery',
          arguments: { query: 'github integration' },
        },
      });

      expect(response.error).toBeUndefined();
      const result = response.result as { messages: unknown[] };
      expect(result.messages).toBeDefined();
      expect(result.messages.length).toBeGreaterThan(0);
    });
  });

  describe('error handling', () => {
    beforeEach(async () => {
      await server.start();
    });

    it('should return error for invalid request', async () => {
      const response = await server.handleRequest({
        invalid: 'request',
      });

      expect(response.error).toBeDefined();
      expect(response.error?.code).toBe(-32600);
    });

    it('should return error for unknown method', async () => {
      const response = await server.handleRequest({
        jsonrpc: '2.0',
        id: 1,
        method: 'unknown/method',
      });

      expect(response.error).toBeDefined();
    });
  });
});
