import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MCPService } from '../index';

// Mock dependencies
vi.mock('@skillforge/database', () => ({
  prisma: {
    skill: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(null),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockImplementation((data) => Promise.resolve({ id: 'test-skill-id', ...data.data })),
    },
    skillDownload: {
      create: vi.fn().mockResolvedValue({}),
    },
    skillEventLog: {
      create: vi.fn().mockResolvedValue({}),
    },
    mCPServerInstance: {
      create: vi.fn().mockResolvedValue({}),
      update: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn().mockResolvedValue(null),
    },
    externalMCPServer: {
      upsert: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({}),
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

describe('MCPService', () => {
  let service: MCPService;

  beforeEach(() => {
    service = new MCPService();
  });

  describe('server management', () => {
    it('should create an MCP server', async () => {
      const server = await service.createServer({
        name: 'test-server',
        version: '1.0.0',
        transport: 'http',
      });

      expect(server).toBeDefined();
      expect(server.config.name).toBe('test-server');
      expect(server.status).toBe('running');
    });

    it('should list servers', async () => {
      await service.createServer({
        name: 'server-1',
        version: '1.0.0',
        transport: 'http',
      });

      await service.createServer({
        name: 'server-2',
        version: '1.0.0',
        transport: 'websocket',
      });

      const servers = await service.listServers();
      expect(servers.length).toBe(2);
    });

    it('should stop a server', async () => {
      const server = await service.createServer({
        name: 'test-server',
        version: '1.0.0',
        transport: 'http',
      });

      await service.stopServer(server.id);

      await expect(service.getServerStatus(server.id)).rejects.toThrow('not found');
    });

    it('should reject invalid server creation params', async () => {
      await expect(
        service.createServer({
          name: '',
          version: 'invalid',
          transport: 'http',
        })
      ).rejects.toThrow();
    });
  });

  describe('tool operations', () => {
    it('should list all tools', async () => {
      const { internal, external } = await service.listAllTools();

      expect(Array.isArray(internal)).toBe(true);
      expect(Array.isArray(external)).toBe(true);
    });

    it('should reject tool call for non-existent server', async () => {
      await expect(
        service.callTool({
          serverId: '00000000-0000-0000-0000-000000000000',
          toolName: 'test_tool',
        })
      ).rejects.toThrow('not found');
    });
  });

  describe('resource operations', () => {
    it('should list all resources', async () => {
      const { internal, external } = await service.listAllResources();

      expect(Array.isArray(internal)).toBe(true);
      expect(Array.isArray(external)).toBe(true);
    });

    it('should reject resource read for non-existent server', async () => {
      await expect(
        service.readResource({
          serverId: '00000000-0000-0000-0000-000000000000',
          uri: 'test://resource',
        })
      ).rejects.toThrow('not found');
    });
  });

  describe('prompt operations', () => {
    it('should list all prompts with built-in ones', async () => {
      const { internal, external } = await service.listAllPrompts();

      expect(Array.isArray(internal)).toBe(true);
      expect(Array.isArray(external)).toBe(true);

      // Check built-in prompts exist
      const internalNames = internal.map(p => p.name);
      expect(internalNames).toContain('skill_discovery');
      expect(internalNames).toContain('skill_comparison');
      expect(internalNames).toContain('skill_usage_guide');
    });
  });

  describe('skill-to-mcp conversion', () => {
    it('should reject conversion for non-existent skill', async () => {
      await expect(
        service.convertSkillToMCPServer('non-existent-id')
      ).rejects.toThrow('not found');
    });
  });

  describe('validation', () => {
    it('should validate server URL format', async () => {
      await expect(
        service.registerExternalServer({
          serverUrl: 'not-a-valid-url',
          transport: 'http',
        })
      ).rejects.toThrow();
    });

    it('should validate transport type', async () => {
      await expect(
        service.registerExternalServer({
          serverUrl: 'https://example.com',
          transport: 'invalid' as 'http',
        })
      ).rejects.toThrow();
    });
  });
});
