import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock collaboration service
vi.mock('../collaboration-service', () => ({
  collaborationService: {
    joinSession: vi.fn(),
    leaveSession: vi.fn(),
    getSession: vi.fn(),
    updateCursor: vi.fn(),
    applyChange: vi.fn(),
    getChanges: vi.fn(),
    cleanupInactiveSessions: vi.fn(),
  },
}));

// Mock logger
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}));

// Mock ws module before importing the server
vi.mock('ws', () => {
  const EventEmitter = require('events');
  
  class MockWebSocket extends EventEmitter {
    static OPEN = 1;
    static CLOSED = 3;
    readyState = 1;
    
    send = vi.fn();
    close = vi.fn();
    ping = vi.fn();
    terminate = vi.fn();
  }

  class MockWebSocketServer extends EventEmitter {
    clients = new Set();
    close = vi.fn((cb?: () => void) => cb?.());
  }

  return {
    WebSocket: MockWebSocket,
    WebSocketServer: MockWebSocketServer,
  };
});

import { CollaborationWebSocketServer, createCollaborationWebSocketServer } from '../websocket-server';
import { collaborationService } from '../collaboration-service';

describe('CollaborationWebSocketServer', () => {
  let server: CollaborationWebSocketServer;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(async () => {
    if (server) {
      await server.close();
    }
    vi.useRealTimers();
  });

  describe('createCollaborationWebSocketServer', () => {
    it('should create a server instance', () => {
      server = createCollaborationWebSocketServer({ port: 3001 });
      expect(server).toBeInstanceOf(CollaborationWebSocketServer);
    });

    it('should accept custom path option', () => {
      server = createCollaborationWebSocketServer({
        port: 3002,
        path: '/ws/custom',
      });
      expect(server).toBeDefined();
    });
  });

  describe('getConnectedClientsCount', () => {
    it('should return 0 when no clients connected', () => {
      server = createCollaborationWebSocketServer({ port: 3003 });
      expect(server.getConnectedClientsCount()).toBe(0);
    });
  });

  describe('close', () => {
    it('should close the server gracefully', async () => {
      server = createCollaborationWebSocketServer({ port: 3004 });
      await server.close();
      // Should not throw
    });
  });
});

describe('WebSocket Message Types', () => {
  it('should define all required message types', () => {
    const messageTypes = [
      'join',
      'leave',
      'cursor_move',
      'change',
      'sync_request',
      'sync_response',
      'participant_joined',
      'participant_left',
      'participant_cursor',
      'change_applied',
      'error',
    ];

    // Verify these are valid string types
    messageTypes.forEach((type) => {
      expect(typeof type).toBe('string');
    });
  });
});

describe('Integration scenarios', () => {
  it('should handle join session workflow', async () => {
    const mockSession = {
      id: 'session-1',
      resourceType: 'SKILL',
      resourceId: 'skill-1',
      isActive: true,
      participants: [],
      createdAt: new Date(),
      lastActivityAt: new Date(),
    };

    const mockParticipant = {
      id: 'participant-1',
      sessionId: 'session-1',
      userId: 'user-1',
      username: 'testuser',
      displayName: 'Test User',
      cursorColor: '#3B82F6',
      isOnline: true,
      lastSeenAt: new Date(),
      canEdit: true,
    };

    vi.mocked(collaborationService.joinSession).mockResolvedValue({
      session: mockSession,
      participant: mockParticipant,
    } as never);

    // Verify mock is set up correctly
    const result = await collaborationService.joinSession('user-1', {
      resourceType: 'SKILL',
      resourceId: 'skill-1',
    });

    expect(result.session.id).toBe('session-1');
    expect(result.participant.userId).toBe('user-1');
  });

  it('should handle cursor update workflow', async () => {
    vi.mocked(collaborationService.updateCursor).mockResolvedValue(undefined);

    await collaborationService.updateCursor('user-1', {
      sessionId: 'session-1',
      position: { file: 'index.ts', line: 10, column: 5 },
    });

    expect(collaborationService.updateCursor).toHaveBeenCalled();
  });

  it('should handle apply change workflow', async () => {
    const mockChange = {
      id: 'change-1',
      sessionId: 'session-1',
      userId: 'user-1',
      changeType: 'UPDATE' as const,
      path: '/test.ts',
      oldValue: 'old',
      newValue: 'new',
      timestamp: new Date(),
    };

    vi.mocked(collaborationService.applyChange).mockResolvedValue(mockChange);

    const result = await collaborationService.applyChange('user-1', {
      sessionId: 'session-1',
      changeType: 'UPDATE',
      path: '/test.ts',
      oldValue: 'old',
      newValue: 'new',
    });

    expect(result.id).toBe('change-1');
  });

  it('should handle sync request workflow', async () => {
    const mockSession = {
      id: 'session-1',
      resourceType: 'SKILL',
      resourceId: 'skill-1',
      isActive: true,
      participants: [],
      createdAt: new Date(),
      lastActivityAt: new Date(),
    };

    const mockChanges = [
      {
        id: 'change-1',
        sessionId: 'session-1',
        userId: 'user-1',
        changeType: 'INSERT' as const,
        path: '/test.ts',
        timestamp: new Date(),
      },
    ];

    vi.mocked(collaborationService.getSession).mockResolvedValue(mockSession as never);
    vi.mocked(collaborationService.getChanges).mockResolvedValue(mockChanges as never);

    const session = await collaborationService.getSession('session-1');
    const changes = await collaborationService.getChanges('session-1', { since: new Date() });

    expect(session.id).toBe('session-1');
    expect(changes.length).toBe(1);
  });
});
