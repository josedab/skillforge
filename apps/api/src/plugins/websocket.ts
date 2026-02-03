/**
 * WebSocket plugin for real-time collaboration features
 * Supports IDE collaboration and debugging sessions
 */

import { FastifyInstance, FastifyPluginCallback } from 'fastify';
import fp from 'fastify-plugin';
import WebSocket from 'ws';
import { createChildLogger } from '@skillforge/shared/logger';
import { v4 as uuid } from 'uuid';

const logger = createChildLogger({ name: 'websocket' });

// Connection types
type ConnectionType = 'ide' | 'debug' | 'general';

interface WebSocketConnection {
  id: string;
  socket: WebSocket;
  type: ConnectionType;
  userId?: string;
  projectId?: string;
  sessionId?: string;
  metadata: Record<string, unknown>;
  lastPing: Date;
}

interface WebSocketMessage {
  type: string;
  payload: unknown;
  timestamp: number;
  correlationId?: string;
}

// Connection storage
const connections = new Map<string, WebSocketConnection>();
const projectConnections = new Map<string, Set<string>>();
const sessionConnections = new Map<string, Set<string>>();

// Message handlers
type MessageHandler = (conn: WebSocketConnection, message: WebSocketMessage) => Promise<void>;
const messageHandlers = new Map<string, MessageHandler>();

/**
 * Register a message handler for a specific message type
 */
export function registerHandler(type: string, handler: MessageHandler): void {
  messageHandlers.set(type, handler);
}

/**
 * Broadcast message to all connections in a project
 */
export function broadcastToProject(projectId: string, message: WebSocketMessage, excludeId?: string): void {
  const connIds = projectConnections.get(projectId);
  if (!connIds) return;

  const payload = JSON.stringify(message);
  for (const connId of connIds) {
    if (connId === excludeId) continue;
    const conn = connections.get(connId);
    if (conn?.socket.readyState === WebSocket.OPEN) {
      conn.socket.send(payload);
    }
  }
}

/**
 * Broadcast message to all connections in a debug session
 */
export function broadcastToSession(sessionId: string, message: WebSocketMessage, excludeId?: string): void {
  const connIds = sessionConnections.get(sessionId);
  if (!connIds) return;

  const payload = JSON.stringify(message);
  for (const connId of connIds) {
    if (connId === excludeId) continue;
    const conn = connections.get(connId);
    if (conn?.socket.readyState === WebSocket.OPEN) {
      conn.socket.send(payload);
    }
  }
}

/**
 * Send message to a specific connection
 */
export function sendToConnection(connectionId: string, message: WebSocketMessage): boolean {
  const conn = connections.get(connectionId);
  if (!conn || conn.socket.readyState !== WebSocket.OPEN) {
    return false;
  }
  conn.socket.send(JSON.stringify(message));
  return true;
}

/**
 * Get active connections for a project
 */
export function getProjectConnections(projectId: string): WebSocketConnection[] {
  const connIds = projectConnections.get(projectId);
  if (!connIds) return [];

  return Array.from(connIds)
    .map(id => connections.get(id))
    .filter((conn): conn is WebSocketConnection => !!conn);
}

/**
 * Get active connections for a debug session
 */
export function getSessionConnections(sessionId: string): WebSocketConnection[] {
  const connIds = sessionConnections.get(sessionId);
  if (!connIds) return [];

  return Array.from(connIds)
    .map(id => connections.get(id))
    .filter((conn): conn is WebSocketConnection => !!conn);
}

// Register default handlers
registerHandler('ping', async (conn) => {
  conn.lastPing = new Date();
  sendToConnection(conn.id, {
    type: 'pong',
    payload: { timestamp: Date.now() },
    timestamp: Date.now(),
  });
});

// IDE Collaboration handlers
registerHandler('ide:join', async (conn, message) => {
  const { projectId, userId } = message.payload as { projectId: string; userId: string };
  conn.projectId = projectId;
  conn.userId = userId;
  conn.type = 'ide';

  if (!projectConnections.has(projectId)) {
    projectConnections.set(projectId, new Set());
  }
  projectConnections.get(projectId)!.add(conn.id);

  // Notify others in the project
  broadcastToProject(projectId, {
    type: 'ide:user-joined',
    payload: { userId, connectionId: conn.id },
    timestamp: Date.now(),
  }, conn.id);

  logger.info({ projectId, userId }, 'User joined IDE project');
});

registerHandler('ide:leave', async (conn) => {
  if (conn.projectId) {
    projectConnections.get(conn.projectId)?.delete(conn.id);
    broadcastToProject(conn.projectId, {
      type: 'ide:user-left',
      payload: { userId: conn.userId, connectionId: conn.id },
      timestamp: Date.now(),
    });
  }
});

registerHandler('ide:cursor-move', async (conn, message) => {
  if (!conn.projectId) return;

  const { file, line, column, selection } = message.payload as {
    file: string;
    line: number;
    column: number;
    selection?: { startLine: number; startColumn: number; endLine: number; endColumn: number };
  };

  broadcastToProject(conn.projectId, {
    type: 'ide:cursor-update',
    payload: {
      userId: conn.userId,
      connectionId: conn.id,
      file,
      line,
      column,
      selection,
    },
    timestamp: Date.now(),
  }, conn.id);
});

registerHandler('ide:edit', async (conn, message) => {
  if (!conn.projectId) return;

  const { file, changes, version } = message.payload as {
    file: string;
    changes: Array<{
      startLine: number;
      startColumn: number;
      endLine: number;
      endColumn: number;
      text: string;
    }>;
    version: number;
  };

  broadcastToProject(conn.projectId, {
    type: 'ide:edit-update',
    payload: {
      userId: conn.userId,
      connectionId: conn.id,
      file,
      changes,
      version,
    },
    timestamp: Date.now(),
    correlationId: message.correlationId,
  }, conn.id);
});

// Debug session handlers
registerHandler('debug:join', async (conn, message) => {
  const { sessionId, userId } = message.payload as { sessionId: string; userId: string };
  conn.sessionId = sessionId;
  conn.userId = userId;
  conn.type = 'debug';

  if (!sessionConnections.has(sessionId)) {
    sessionConnections.set(sessionId, new Set());
  }
  sessionConnections.get(sessionId)!.add(conn.id);

  logger.info({ sessionId, userId }, 'User joined debug session');
});

registerHandler('debug:leave', async (conn) => {
  if (conn.sessionId) {
    sessionConnections.get(conn.sessionId)?.delete(conn.id);
  }
});

registerHandler('debug:breakpoint-hit', async (conn, message) => {
  if (!conn.sessionId) return;

  broadcastToSession(conn.sessionId, {
    type: 'debug:breakpoint-hit',
    payload: message.payload,
    timestamp: Date.now(),
  });
});

registerHandler('debug:step', async (conn, message) => {
  if (!conn.sessionId) return;

  broadcastToSession(conn.sessionId, {
    type: 'debug:step-update',
    payload: message.payload,
    timestamp: Date.now(),
  });
});

registerHandler('debug:variable-change', async (conn, message) => {
  if (!conn.sessionId) return;

  broadcastToSession(conn.sessionId, {
    type: 'debug:variable-update',
    payload: message.payload,
    timestamp: Date.now(),
  });
});

registerHandler('debug:output', async (conn, message) => {
  if (!conn.sessionId) return;

  broadcastToSession(conn.sessionId, {
    type: 'debug:output',
    payload: message.payload,
    timestamp: Date.now(),
  });
});

// Cleanup handler
function cleanupConnection(conn: WebSocketConnection): void {
  connections.delete(conn.id);

  if (conn.projectId) {
    projectConnections.get(conn.projectId)?.delete(conn.id);
    broadcastToProject(conn.projectId, {
      type: 'ide:user-left',
      payload: { userId: conn.userId, connectionId: conn.id },
      timestamp: Date.now(),
    });
  }

  if (conn.sessionId) {
    sessionConnections.get(conn.sessionId)?.delete(conn.id);
  }

  logger.debug({ connectionId: conn.id }, 'Connection cleaned up');
}

// Heartbeat interval to clean up stale connections
const HEARTBEAT_INTERVAL = 30000;
const CONNECTION_TIMEOUT = 60000;

setInterval(() => {
  const now = new Date();
  for (const [id, conn] of connections) {
    if (now.getTime() - conn.lastPing.getTime() > CONNECTION_TIMEOUT) {
      logger.info({ connectionId: id }, 'Cleaning up stale connection');
      conn.socket.terminate();
      cleanupConnection(conn);
    }
  }
}, HEARTBEAT_INTERVAL);

const websocketPlugin: FastifyPluginCallback = (fastify: FastifyInstance, _opts, done) => {
  // Create WebSocket server
  const wss = new WebSocket.Server({
    server: fastify.server,
    path: '/ws',
  });

  wss.on('connection', (socket: WebSocket, request) => {
    const connectionId = uuid();
    const conn: WebSocketConnection = {
      id: connectionId,
      socket,
      type: 'general',
      metadata: {},
      lastPing: new Date(),
    };

    connections.set(connectionId, conn);
    logger.info({ connectionId, ip: request.socket.remoteAddress }, 'New WebSocket connection');

    // Send connection ID to client
    socket.send(JSON.stringify({
      type: 'connected',
      payload: { connectionId },
      timestamp: Date.now(),
    }));

    socket.on('message', async (data: WebSocket.Data) => {
      try {
        const message = JSON.parse(data.toString()) as WebSocketMessage;
        const handler = messageHandlers.get(message.type);

        if (handler) {
          await handler(conn, message);
        } else {
          logger.warn({ messageType: message.type }, 'Unknown message type');
          socket.send(JSON.stringify({
            type: 'error',
            payload: { message: `Unknown message type: ${message.type}` },
            timestamp: Date.now(),
          }));
        }
      } catch (error) {
        logger.error({ error, data: data.toString() }, 'Error processing WebSocket message');
        socket.send(JSON.stringify({
          type: 'error',
          payload: { message: 'Failed to process message' },
          timestamp: Date.now(),
        }));
      }
    });

    socket.on('close', () => {
      logger.info({ connectionId }, 'WebSocket connection closed');
      cleanupConnection(conn);
    });

    socket.on('error', (error) => {
      logger.error({ connectionId, error }, 'WebSocket error');
      cleanupConnection(conn);
    });
  });

  // Add metrics endpoint for WebSocket connections
  fastify.get('/ws/stats', {
    schema: {
      description: 'Get WebSocket connection statistics',
      tags: ['WebSocket'],
    },
  }, async () => {
    return {
      totalConnections: connections.size,
      projectConnections: Object.fromEntries(
        Array.from(projectConnections.entries()).map(([k, v]) => [k, v.size])
      ),
      sessionConnections: Object.fromEntries(
        Array.from(sessionConnections.entries()).map(([k, v]) => [k, v.size])
      ),
    };
  });

  done();
};

export default fp(websocketPlugin, {
  name: 'websocket',
  fastify: '5.x',
});

// Export for external use
export {
  WebSocketConnection,
  WebSocketMessage,
  connections,
  projectConnections,
  sessionConnections,
};
