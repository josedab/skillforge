import { WebSocketServer, WebSocket } from 'ws';
import { IncomingMessage, Server as HttpServer } from 'http';
import { URL } from 'url';
import { createChildLogger } from '@skillforge/shared/logger';
import { collaborationService } from './collaboration-service';
import type {
  WSMessage,
  WSMessageType,
  CollaborationResourceType,
  CursorPosition,
  ApplyChangeInput,
} from './types';

const logger = createChildLogger('collaboration-websocket');

// =============================================================================
// Types
// =============================================================================

interface ClientConnection {
  ws: WebSocket;
  userId: string;
  sessionId: string | null;
  participantId: string | null;
  lastHeartbeat: Date;
}

interface BroadcastOptions {
  excludeUserId?: string;
  onlyToUserId?: string;
}

// =============================================================================
// WebSocket Messages
// =============================================================================

interface WSJoinPayload {
  resourceType: CollaborationResourceType;
  resourceId: string;
  token?: string;
}

interface WSCursorPayload {
  position: CursorPosition;
}

interface WSChangePayload extends Omit<ApplyChangeInput, 'sessionId'> {}

interface WSSyncRequestPayload {
  since?: string; // ISO timestamp
}

function createWSMessage(type: WSMessageType, payload: unknown): string {
  const message: WSMessage = {
    type,
    payload,
    timestamp: new Date(),
  };
  return JSON.stringify(message);
}

function parseWSMessage(data: string): WSMessage | null {
  try {
    const parsed = JSON.parse(data);
    if (!parsed.type) return null;
    return {
      type: parsed.type,
      payload: parsed.payload,
      timestamp: parsed.timestamp ? new Date(parsed.timestamp) : new Date(),
    };
  } catch {
    return null;
  }
}

// =============================================================================
// Collaboration WebSocket Server
// =============================================================================

export class CollaborationWebSocketServer {
  private wss: WebSocketServer;
  private clients: Map<string, ClientConnection> = new Map();
  private sessionClients: Map<string, Set<string>> = new Map(); // sessionId -> clientIds
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(options: { server?: HttpServer; port?: number; path?: string }) {
    this.wss = new WebSocketServer({
      server: options.server,
      port: options.server ? undefined : options.port || 3001,
      path: options.path || '/ws/collaboration',
    });

    this.setupEventHandlers();
    this.startHeartbeat();
    this.startCleanup();

    logger.info({ path: options.path || '/ws/collaboration' }, 'Collaboration WebSocket server started');
  }

  private setupEventHandlers(): void {
    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      const clientId = this.generateClientId();
      const userId = this.extractUserId(req);

      if (!userId) {
        ws.close(4001, 'Authentication required');
        return;
      }

      const client: ClientConnection = {
        ws,
        userId,
        sessionId: null,
        participantId: null,
        lastHeartbeat: new Date(),
      };

      this.clients.set(clientId, client);
      logger.info({ clientId, userId }, 'Client connected');

      ws.on('message', (data: Buffer) => {
        this.handleMessage(clientId, data.toString());
      });

      ws.on('close', () => {
        this.handleDisconnect(clientId);
      });

      ws.on('error', (error: Error) => {
        logger.error({ clientId, error }, 'WebSocket error');
        this.handleDisconnect(clientId);
      });

      ws.on('pong', () => {
        const c = this.clients.get(clientId);
        if (c) {
          c.lastHeartbeat = new Date();
        }
      });

      // Send welcome message
      ws.send(createWSMessage('sync_response', { status: 'connected', clientId }));
    });

    this.wss.on('error', (error: Error) => {
      logger.error({ error }, 'WebSocket server error');
    });
  }

  private extractUserId(req: IncomingMessage): string | null {
    try {
      const url = new URL(req.url || '', `http://${req.headers.host}`);
      const token = url.searchParams.get('token');
      const userId = url.searchParams.get('userId');

      // In production, verify the token and extract user ID
      // For now, accept userId from query param
      if (userId) return userId;

      // Check authorization header
      const authHeader = req.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        // In production: verify JWT and extract user ID
        // For demo: use the token as user ID if it looks like a UUID
        const potentialUserId = authHeader.slice(7);
        if (potentialUserId.match(/^[a-f0-9-]{36}$/)) {
          return potentialUserId;
        }
      }

      return token;
    } catch {
      return null;
    }
  }

  private async handleMessage(clientId: string, data: string): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client) return;

    const message = parseWSMessage(data);
    if (!message) {
      client.ws.send(createWSMessage('error', { message: 'Invalid message format' }));
      return;
    }

    try {
      switch (message.type) {
        case 'join':
          await this.handleJoin(clientId, message.payload as WSJoinPayload);
          break;
        case 'leave':
          await this.handleLeave(clientId);
          break;
        case 'cursor_move':
          await this.handleCursorMove(clientId, message.payload as WSCursorPayload);
          break;
        case 'change':
          await this.handleChange(clientId, message.payload as WSChangePayload);
          break;
        case 'sync_request':
          await this.handleSyncRequest(clientId, message.payload as WSSyncRequestPayload);
          break;
        default:
          client.ws.send(createWSMessage('error', { message: `Unknown message type: ${message.type}` }));
      }
    } catch (error) {
      logger.error({ clientId, messageType: message.type, error }, 'Error handling message');
      client.ws.send(createWSMessage('error', {
        message: error instanceof Error ? error.message : 'Unknown error',
      }));
    }
  }

  private async handleJoin(clientId: string, payload: WSJoinPayload): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client) return;

    // Leave current session if any
    if (client.sessionId) {
      await this.handleLeave(clientId);
    }

    // Join the new session
    const { session, participant } = await collaborationService.joinSession(client.userId, {
      resourceType: payload.resourceType,
      resourceId: payload.resourceId,
      canEdit: true,
    });

    client.sessionId = session.id;
    client.participantId = participant.id;

    // Track client in session
    if (!this.sessionClients.has(session.id)) {
      this.sessionClients.set(session.id, new Set());
    }
    this.sessionClients.get(session.id)!.add(clientId);

    // Send session state to the joining client
    client.ws.send(createWSMessage('sync_response', {
      session,
      participant,
    }));

    // Notify other participants
    this.broadcastToSession(session.id, 'participant_joined', {
      participant,
    }, { excludeUserId: client.userId });

    logger.info({ clientId, sessionId: session.id, userId: client.userId }, 'Client joined session');
  }

  private async handleLeave(clientId: string): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client || !client.sessionId) return;

    const sessionId = client.sessionId;

    // Leave the collaboration session
    await collaborationService.leaveSession(client.userId, sessionId);

    // Remove from session tracking
    const sessionClientSet = this.sessionClients.get(sessionId);
    if (sessionClientSet) {
      sessionClientSet.delete(clientId);
      if (sessionClientSet.size === 0) {
        this.sessionClients.delete(sessionId);
      }
    }

    // Notify other participants
    this.broadcastToSession(sessionId, 'participant_left', {
      participantId: client.participantId,
      userId: client.userId,
    }, { excludeUserId: client.userId });

    client.sessionId = null;
    client.participantId = null;

    logger.info({ clientId, sessionId, userId: client.userId }, 'Client left session');
  }

  private async handleCursorMove(clientId: string, payload: WSCursorPayload): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client || !client.sessionId) return;

    // Update cursor in database
    await collaborationService.updateCursor(client.userId, {
      sessionId: client.sessionId,
      position: payload.position,
    });

    // Broadcast to other participants
    this.broadcastToSession(client.sessionId, 'participant_cursor', {
      participantId: client.participantId,
      userId: client.userId,
      position: payload.position,
    }, { excludeUserId: client.userId });
  }

  private async handleChange(clientId: string, payload: WSChangePayload): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client || !client.sessionId) return;

    // Apply the change
    const change = await collaborationService.applyChange(client.userId, {
      sessionId: client.sessionId,
      ...payload,
    });

    // Broadcast to all participants (including sender for confirmation)
    this.broadcastToSession(client.sessionId, 'change_applied', {
      change,
      appliedBy: client.userId,
    });
  }

  private async handleSyncRequest(clientId: string, payload: WSSyncRequestPayload): Promise<void> {
    const client = this.clients.get(clientId);
    if (!client || !client.sessionId) return;

    // Get session state and recent changes
    const session = await collaborationService.getSession(client.sessionId);
    const changes = await collaborationService.getChanges(client.sessionId, {
      since: payload.since ? new Date(payload.since) : undefined,
    });

    client.ws.send(createWSMessage('sync_response', {
      session,
      changes,
      syncedAt: new Date().toISOString(),
    }));
  }

  private handleDisconnect(clientId: string): void {
    const client = this.clients.get(clientId);
    if (client) {
      // Leave session if connected
      if (client.sessionId) {
        this.handleLeave(clientId).catch(err => {
          logger.error({ clientId, error: err }, 'Error leaving session on disconnect');
        });
      }
      this.clients.delete(clientId);
      logger.info({ clientId, userId: client.userId }, 'Client disconnected');
    }
  }

  private broadcastToSession(
    sessionId: string,
    type: WSMessageType,
    payload: unknown,
    options: BroadcastOptions = {}
  ): void {
    const sessionClientIds = this.sessionClients.get(sessionId);
    if (!sessionClientIds) return;

    const message = createWSMessage(type, payload);

    for (const clientId of sessionClientIds) {
      const client = this.clients.get(clientId);
      if (!client) continue;

      if (options.excludeUserId && client.userId === options.excludeUserId) continue;
      if (options.onlyToUserId && client.userId !== options.onlyToUserId) continue;

      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(message);
      }
    }
  }

  private startHeartbeat(): void {
    const HEARTBEAT_INTERVAL = 30000; // 30 seconds

    this.heartbeatInterval = setInterval(() => {
      const now = new Date();
      const timeout = 60000; // 60 seconds

      for (const [clientId, client] of this.clients) {
        if (now.getTime() - client.lastHeartbeat.getTime() > timeout) {
          logger.warn({ clientId }, 'Client heartbeat timeout, disconnecting');
          client.ws.terminate();
          this.handleDisconnect(clientId);
        } else if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }, HEARTBEAT_INTERVAL);
  }

  private startCleanup(): void {
    const CLEANUP_INTERVAL = 5 * 60 * 1000; // 5 minutes

    this.cleanupInterval = setInterval(async () => {
      try {
        const cleaned = await collaborationService.cleanupInactiveSessions();
        if (cleaned > 0) {
          logger.info({ count: cleaned }, 'Cleaned up inactive sessions');
        }
      } catch (error) {
        logger.error({ error }, 'Error during session cleanup');
      }
    }, CLEANUP_INTERVAL);
  }

  private generateClientId(): string {
    return `client_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }

  // Public methods for external use

  getConnectedClientsCount(): number {
    return this.clients.size;
  }

  getSessionParticipants(sessionId: string): ClientConnection[] {
    const clientIds = this.sessionClients.get(sessionId);
    if (!clientIds) return [];
    return Array.from(clientIds)
      .map(id => this.clients.get(id))
      .filter((c): c is ClientConnection => c !== undefined);
  }

  broadcastToAll(type: WSMessageType, payload: unknown): void {
    const message = createWSMessage(type, payload);
    for (const client of this.clients.values()) {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(message);
      }
    }
  }

  async close(): Promise<void> {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }

    // Disconnect all clients
    for (const [clientId, client] of this.clients) {
      client.ws.close(1001, 'Server shutting down');
      this.clients.delete(clientId);
    }

    return new Promise((resolve) => {
      this.wss.close(() => {
        logger.info('Collaboration WebSocket server closed');
        resolve();
      });
    });
  }
}

// Factory function for creating WebSocket server
export function createCollaborationWebSocketServer(options: {
  server?: HttpServer;
  port?: number;
  path?: string;
}): CollaborationWebSocketServer {
  return new CollaborationWebSocketServer(options);
}
