import { FastifyInstance } from 'fastify';
import {
  mcpService,
  CreateMCPServerSchema,
  RegisterExternalServerSchema,
  CallToolSchema,
  ReadResourceSchema,
  GetPromptSchema,
} from '@skillforge/mcp-service';

export async function mcpRoutes(app: FastifyInstance): Promise<void> {
  // ============================================================================
  // Server Management
  // ============================================================================

  // Create a new MCP server
  app.post('/mcp/servers', {
    schema: {
      description: 'Create a new MCP server that exposes SkillForge skills',
      tags: ['MCP'],
      body: {
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 100 },
          version: { type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$' },
          transport: { type: 'string', enum: ['stdio', 'http', 'websocket'] },
          skillIds: { type: 'array', items: { type: 'string' } },
          instructions: { type: 'string', maxLength: 5000 },
        },
        required: ['name', 'version', 'transport'],
      },
    },
  }, async (request, reply) => {
    const input = CreateMCPServerSchema.parse(request.body);
    const server = await mcpService.createServer(input);
    return reply.status(201).send(server);
  });

  // List all MCP servers
  app.get('/mcp/servers', {
    schema: {
      description: 'List all MCP servers',
      tags: ['MCP'],
    },
  }, async () => {
    return mcpService.listServers();
  });

  // Get server status
  app.get('/mcp/servers/:serverId', {
    schema: {
      description: 'Get MCP server status',
      tags: ['MCP'],
      params: {
        type: 'object',
        properties: {
          serverId: { type: 'string' },
        },
        required: ['serverId'],
      },
    },
  }, async (request) => {
    const { serverId } = request.params as { serverId: string };
    return mcpService.getServerStatus(serverId);
  });

  // Stop a server
  app.delete('/mcp/servers/:serverId', {
    schema: {
      description: 'Stop and remove an MCP server',
      tags: ['MCP'],
      params: {
        type: 'object',
        properties: {
          serverId: { type: 'string' },
        },
        required: ['serverId'],
      },
    },
  }, async (request, reply) => {
    const { serverId } = request.params as { serverId: string };
    await mcpService.stopServer(serverId);
    return reply.status(204).send();
  });

  // Add skill to server
  app.post('/mcp/servers/:serverId/skills/:skillId', {
    schema: {
      description: 'Add a skill to an MCP server',
      tags: ['MCP'],
      params: {
        type: 'object',
        properties: {
          serverId: { type: 'string' },
          skillId: { type: 'string' },
        },
        required: ['serverId', 'skillId'],
      },
    },
  }, async (request, reply) => {
    const { serverId, skillId } = request.params as { serverId: string; skillId: string };
    await mcpService.addSkillToServer(serverId, skillId);
    return reply.status(204).send();
  });

  // Remove skill from server
  app.delete('/mcp/servers/:serverId/skills/:skillId', {
    schema: {
      description: 'Remove a skill from an MCP server',
      tags: ['MCP'],
    },
  }, async (request, reply) => {
    const { serverId, skillId } = request.params as { serverId: string; skillId: string };
    await mcpService.removeSkillFromServer(serverId, skillId);
    return reply.status(204).send();
  });

  // ============================================================================
  // External Server Management
  // ============================================================================

  // Register an external MCP server
  app.post('/mcp/external-servers', {
    schema: {
      description: 'Register an external MCP server to consume its tools',
      tags: ['MCP'],
      body: {
        type: 'object',
        properties: {
          serverUrl: { type: 'string', format: 'uri' },
          transport: { type: 'string', enum: ['stdio', 'http', 'websocket'] },
          capabilities: {
            type: 'object',
            properties: {
              tools: { type: 'boolean' },
              resources: { type: 'boolean' },
              prompts: { type: 'boolean' },
            },
          },
        },
        required: ['serverUrl', 'transport'],
      },
    },
  }, async (request, reply) => {
    const input = RegisterExternalServerSchema.parse(request.body);
    const server = await mcpService.registerExternalServer(input);
    return reply.status(201).send(server);
  });

  // List external servers
  app.get('/mcp/external-servers', {
    schema: {
      description: 'List all registered external MCP servers',
      tags: ['MCP'],
    },
  }, async () => {
    return mcpService.listExternalServers();
  });

  // Unregister external server
  app.delete('/mcp/external-servers/:serverId', {
    schema: {
      description: 'Unregister an external MCP server',
      tags: ['MCP'],
    },
  }, async (request, reply) => {
    const { serverId } = request.params as { serverId: string };
    await mcpService.unregisterExternalServer(serverId);
    return reply.status(204).send();
  });

  // Sync all external servers
  app.post('/mcp/external-servers/sync', {
    schema: {
      description: 'Synchronize capabilities with all external MCP servers',
      tags: ['MCP'],
    },
  }, async (_request, reply) => {
    await mcpService.syncExternalServers();
    return reply.status(204).send();
  });

  // ============================================================================
  // Tools
  // ============================================================================

  // List all tools (internal + external)
  app.get('/mcp/tools', {
    schema: {
      description: 'List all available MCP tools from internal and external servers',
      tags: ['MCP'],
    },
  }, async () => {
    return mcpService.listAllTools();
  });

  // Call a tool
  app.post('/mcp/tools/call', {
    schema: {
      description: 'Execute an MCP tool',
      tags: ['MCP'],
      body: {
        type: 'object',
        properties: {
          serverId: { type: 'string' },
          toolName: { type: 'string' },
          arguments: { type: 'object' },
        },
        required: ['serverId', 'toolName'],
      },
    },
  }, async (request) => {
    const input = CallToolSchema.parse(request.body);
    return mcpService.callTool(input);
  });

  // ============================================================================
  // Resources
  // ============================================================================

  // List all resources
  app.get('/mcp/resources', {
    schema: {
      description: 'List all available MCP resources',
      tags: ['MCP'],
    },
  }, async () => {
    return mcpService.listAllResources();
  });

  // Read a resource
  app.post('/mcp/resources/read', {
    schema: {
      description: 'Read an MCP resource',
      tags: ['MCP'],
      body: {
        type: 'object',
        properties: {
          serverId: { type: 'string' },
          uri: { type: 'string' },
        },
        required: ['serverId', 'uri'],
      },
    },
  }, async (request) => {
    const input = ReadResourceSchema.parse(request.body);
    return mcpService.readResource(input);
  });

  // ============================================================================
  // Prompts
  // ============================================================================

  // List all prompts
  app.get('/mcp/prompts', {
    schema: {
      description: 'List all available MCP prompts',
      tags: ['MCP'],
    },
  }, async () => {
    return mcpService.listAllPrompts();
  });

  // Get a prompt
  app.post('/mcp/prompts/get', {
    schema: {
      description: 'Get an MCP prompt with arguments',
      tags: ['MCP'],
      body: {
        type: 'object',
        properties: {
          serverId: { type: 'string' },
          promptName: { type: 'string' },
          arguments: { type: 'object' },
        },
        required: ['serverId', 'promptName'],
      },
    },
  }, async (request) => {
    const input = GetPromptSchema.parse(request.body);
    return mcpService.getPrompt(input);
  });

  // ============================================================================
  // Conversions
  // ============================================================================

  // Convert skill to MCP server
  app.post('/mcp/convert/skill-to-server/:skillId', {
    schema: {
      description: 'Create an MCP server from an existing skill',
      tags: ['MCP'],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
        },
        required: ['skillId'],
      },
    },
  }, async (request, reply) => {
    const { skillId } = request.params as { skillId: string };
    const server = await mcpService.convertSkillToMCPServer(skillId);
    return reply.status(201).send(server);
  });

  // Import MCP tools as skill
  app.post('/mcp/import/tools-to-skill', {
    schema: {
      description: 'Import tools from an external MCP server as a new skill',
      tags: ['MCP'],
      body: {
        type: 'object',
        properties: {
          serverId: { type: 'string' },
          skillName: { type: 'string' },
        },
        required: ['serverId', 'skillName'],
      },
    },
  }, async (request, reply) => {
    const { serverId, skillName } = request.body as { serverId: string; skillName: string };
    // Get user from auth context
    const userId = (request as { userId?: string }).userId || 'system';
    const skillId = await mcpService.importMCPToolsAsSkill(serverId, skillName, userId);
    return reply.status(201).send({ skillId });
  });

  // ============================================================================
  // JSON-RPC Endpoint (for MCP clients)
  // ============================================================================

  // MCP JSON-RPC endpoint for direct protocol access
  app.post('/mcp/rpc/:serverId', {
    schema: {
      description: 'JSON-RPC 2.0 endpoint for MCP protocol communication',
      tags: ['MCP'],
    },
  }, async (request, reply) => {
    const { serverId } = request.params as { serverId: string };
    const sessionId = request.headers['x-mcp-session-id'] as string | undefined;
    
    // Get the internal server
    const status = await mcpService.getServerStatus(serverId);
    if (!status) {
      return reply.status(404).send({ error: 'Server not found' });
    }

    // The MCP service handles the JSON-RPC request internally
    // For a full implementation, we'd need to pass through to the server instance
    return reply.status(501).send({ 
      error: 'Direct JSON-RPC access not yet implemented. Use the REST endpoints instead.',
      sessionId,
    });
  });
}
