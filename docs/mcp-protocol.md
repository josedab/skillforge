# MCP Protocol Support

The Model Context Protocol (MCP) integration enables SkillForge skills to be exposed as MCP-compatible servers, allowing seamless integration with AI assistants and agents that support the MCP standard.

## Overview

MCP is an open protocol for connecting AI models to external tools, resources, and prompts. SkillForge's MCP support allows:

- **Skill-to-MCP conversion**: Automatically expose SkillForge skills as MCP tools
- **External MCP server integration**: Connect existing MCP servers to the marketplace
- **Dynamic tool discovery**: Runtime discovery and invocation of MCP tools

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    MCP Service                          │
├─────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐ │
│  │   Server    │  │   Client    │  │    Registry     │ │
│  │  Manager    │  │   Manager   │  │                 │ │
│  └──────┬──────┘  └──────┬──────┘  └────────┬────────┘ │
│         │                │                   │          │
│  ┌──────▼──────────────▼─────────────────▼────────┐   │
│  │              MCP Transport Layer                │   │
│  │         (STDIO / HTTP / WebSocket)              │   │
│  └─────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

## Key Components

### MCPService

The main service class for MCP operations:

```typescript
import { MCPService } from '@skillforge/mcp-service';

const mcpService = new MCPService();

// Create an MCP server from skills
const server = await mcpService.createServer({
  name: 'my-mcp-server',
  version: '1.0.0',
  transport: 'HTTP',
  skillIds: ['skill-1', 'skill-2'],
  instructions: 'Server for productivity tools',
});

// Start the server
await mcpService.startServer(server.id);

// Get server status
const status = await mcpService.getServerStatus(server.id);
```

### MCPServerManager

Manages MCP server lifecycle:

```typescript
// List all servers
const servers = await mcpService.listServers();

// Stop a server
await mcpService.stopServer(serverId);

// Update server configuration
await mcpService.updateServer(serverId, {
  skillIds: ['skill-1', 'skill-2', 'skill-3'],
});
```

### External Server Integration

Connect external MCP servers to SkillForge:

```typescript
// Register an external MCP server
const external = await mcpService.registerExternalServer({
  name: 'external-server',
  endpoint: 'https://mcp.example.com',
  transport: 'HTTP',
  authType: 'API_KEY',
  authConfig: { apiKey: 'your-api-key' },
});

// Sync tools from external server
await mcpService.syncExternalTools(external.id);

// List discovered tools
const tools = await mcpService.listExternalTools(external.id);
```

## Tool Mapping

SkillForge skills are automatically mapped to MCP tools:

| SkillForge | MCP |
|------------|-----|
| Skill Tool | Tool |
| Tool Parameters | Input Schema |
| Tool Response | Content (text/image/resource) |

### Example Mapping

**SkillForge Tool:**
```json
{
  "name": "search_issues",
  "description": "Search GitHub issues",
  "parameters": {
    "type": "object",
    "properties": {
      "query": { "type": "string" },
      "repo": { "type": "string" }
    },
    "required": ["query"]
  }
}
```

**MCP Tool:**
```json
{
  "name": "search_issues",
  "description": "Search GitHub issues",
  "inputSchema": {
    "type": "object",
    "properties": {
      "query": { "type": "string" },
      "repo": { "type": "string" }
    },
    "required": ["query"]
  }
}
```

## Transport Options

### STDIO
Best for local integrations and CLI tools:
```typescript
const server = await mcpService.createServer({
  transport: 'STDIO',
  // ...
});
```

### HTTP
Best for web-based integrations:
```typescript
const server = await mcpService.createServer({
  transport: 'HTTP',
  config: {
    port: 3001,
    host: '0.0.0.0',
  },
});
```

### WebSocket
Best for real-time bidirectional communication:
```typescript
const server = await mcpService.createServer({
  transport: 'WEBSOCKET',
  config: {
    port: 3002,
  },
});
```

## Execution Logging

All MCP operations are logged for debugging and analytics:

```typescript
// Get execution logs for a server
const logs = await mcpService.getExecutionLogs(serverId, {
  startDate: new Date('2024-01-01'),
  limit: 100,
});

// Logs include:
// - Method called (tools/call, resources/read, etc.)
// - Request parameters
// - Response content
// - Execution duration
// - Error messages (if any)
```

## Error Handling

The MCP service provides detailed error information:

```typescript
try {
  await mcpService.invokeTool(serverId, 'unknown_tool', {});
} catch (error) {
  if (error.code === 'TOOL_NOT_FOUND') {
    // Handle missing tool
  } else if (error.code === 'EXECUTION_ERROR') {
    // Handle execution failure
  }
}
```

## Best Practices

1. **Use descriptive names**: MCP tool names should clearly indicate their function
2. **Provide detailed descriptions**: AI models use descriptions to understand when to use tools
3. **Define proper schemas**: Input schemas help with validation and AI understanding
4. **Handle errors gracefully**: Return meaningful error messages for debugging
5. **Log important operations**: Use execution logging for troubleshooting

## Database Models

The MCP service uses these Prisma models:

- `MCPServerInstance`: Internal MCP server configuration
- `ExternalMCPServer`: External MCP server connections
- `ExternalMCPTool`: Tools discovered from external servers
- `MCPExecutionLog`: Execution history and debugging

## API Reference

See the full API documentation at `/services/mcp/src/index.ts`.
