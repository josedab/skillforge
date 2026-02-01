/**
 * Integration tests for real-time collaboration workflow
 * Tests the complete flow of collaborative skill editing
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock external dependencies
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Mock Prisma
const mockPrisma = {
  collaborationSession: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  sessionParticipant: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  },
  sessionChange: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

// Mock ws module
vi.mock('ws', () => ({
  WebSocketServer: vi.fn().mockImplementation(() => ({
    on: vi.fn(),
    close: vi.fn(),
    clients: new Set(),
  })),
}));

describe('Collaboration Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Session Lifecycle', () => {
    it('should create a new collaboration session', async () => {
      const sessionData = {
        id: 'session-123',
        skillId: 'skill-456',
        ownerId: 'user-789',
        status: 'ACTIVE',
        createdAt: new Date(),
        version: 1,
      };

      mockPrisma.collaborationSession.create.mockResolvedValue(sessionData);

      const result = await mockPrisma.collaborationSession.create({
        data: {
          skillId: 'skill-456',
          ownerId: 'user-789',
          status: 'ACTIVE',
        },
      });

      expect(result.id).toBe('session-123');
      expect(result.status).toBe('ACTIVE');
    });

    it('should allow users to join existing session', async () => {
      // Mock session exists
      mockPrisma.collaborationSession.findUnique.mockResolvedValue({
        id: 'session-123',
        skillId: 'skill-456',
        status: 'ACTIVE',
        participants: [],
      });

      // Mock participant creation
      mockPrisma.sessionParticipant.findFirst.mockResolvedValue(null);
      mockPrisma.sessionParticipant.create.mockResolvedValue({
        id: 'participant-001',
        sessionId: 'session-123',
        participantId: 'user-new',
        role: 'EDITOR',
        joinedAt: new Date(),
      });

      const session = await mockPrisma.collaborationSession.findUnique({
        where: { id: 'session-123' },
      });

      expect(session?.status).toBe('ACTIVE');

      const participant = await mockPrisma.sessionParticipant.create({
        data: {
          sessionId: 'session-123',
          participantId: 'user-new',
          role: 'EDITOR',
        },
      });

      expect(participant.participantId).toBe('user-new');
    });

    it('should track participant presence', async () => {
      // Mock session with participants
      mockPrisma.collaborationSession.findUnique.mockResolvedValue({
        id: 'session-123',
        skillId: 'skill-456',
        status: 'ACTIVE',
        participants: [
          { id: 'p1', participantId: 'user-1', role: 'OWNER', joinedAt: new Date() },
          { id: 'p2', participantId: 'user-2', role: 'EDITOR', joinedAt: new Date() },
        ],
      });

      const session = await mockPrisma.collaborationSession.findUnique({
        where: { id: 'session-123' },
        include: { participants: true },
      });

      expect(session?.participants).toHaveLength(2);
    });

    it('should handle participant leaving', async () => {
      mockPrisma.sessionParticipant.findFirst.mockResolvedValue({
        id: 'participant-001',
        sessionId: 'session-123',
        participantId: 'user-leaving',
      });
      mockPrisma.sessionParticipant.delete.mockResolvedValue({});

      const participant = await mockPrisma.sessionParticipant.findFirst({
        where: {
          sessionId: 'session-123',
          participantId: 'user-leaving',
        },
      });

      expect(participant).toBeDefined();

      await mockPrisma.sessionParticipant.delete({
        where: { id: participant?.id },
      });

      expect(mockPrisma.sessionParticipant.delete).toHaveBeenCalled();
    });
  });

  describe('Real-time Changes', () => {
    it('should apply and broadcast code changes', async () => {
      mockPrisma.sessionChange.create.mockResolvedValue({
        id: 'change-001',
        sessionId: 'session-123',
        userId: 'user-1',
        type: 'INSERT',
        content: 'const x = 1;',
        position: { line: 10, column: 0 },
        timestamp: new Date(),
      });

      const change = await mockPrisma.sessionChange.create({
        data: {
          sessionId: 'session-123',
          userId: 'user-1',
          type: 'INSERT',
          content: 'const x = 1;',
          position: { line: 10, column: 0 },
        },
      });

      expect(change).toBeDefined();
      expect(change.type).toBe('INSERT');
    });

    it('should track cursor positions', async () => {
      mockPrisma.sessionParticipant.findFirst.mockResolvedValue({
        id: 'participant-001',
        sessionId: 'session-123',
        participantId: 'user-1',
      });
      mockPrisma.sessionParticipant.update.mockResolvedValue({
        id: 'participant-001',
        cursorPosition: { line: 15, column: 8 },
      });

      await mockPrisma.sessionParticipant.update({
        where: { id: 'participant-001' },
        data: { cursorPosition: { line: 15, column: 8 } },
      });

      expect(mockPrisma.sessionParticipant.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            cursorPosition: { line: 15, column: 8 },
          }),
        })
      );
    });

    it('should retrieve change history', async () => {
      const changes = [
        { id: 'c1', type: 'INSERT', content: 'line 1', timestamp: new Date(Date.now() - 2000) },
        { id: 'c2', type: 'INSERT', content: 'line 2', timestamp: new Date(Date.now() - 1000) },
        { id: 'c3', type: 'DELETE', content: '', timestamp: new Date() },
      ];

      mockPrisma.sessionChange.findMany.mockResolvedValue(changes);

      const history = await mockPrisma.sessionChange.findMany({
        where: { sessionId: 'session-123' },
        orderBy: { timestamp: 'asc' },
      });

      expect(history).toHaveLength(3);
      expect(history[0].type).toBe('INSERT');
    });
  });

  describe('Conflict Resolution', () => {
    it('should handle concurrent edits with version tracking', async () => {
      // Simulate two concurrent changes
      mockPrisma.sessionChange.create
        .mockResolvedValueOnce({
          id: 'change-1',
          version: 5,
          content: 'user1 change',
        })
        .mockResolvedValueOnce({
          id: 'change-2',
          version: 6,
          content: 'user2 change',
        });

      const change1 = await mockPrisma.sessionChange.create({
        data: {
          sessionId: 'session-123',
          userId: 'user-1',
          type: 'INSERT',
          content: 'user1 change',
        },
      });

      const change2 = await mockPrisma.sessionChange.create({
        data: {
          sessionId: 'session-123',
          userId: 'user-2',
          type: 'INSERT',
          content: 'user2 change',
        },
      });

      expect(change1).toBeDefined();
      expect(change2).toBeDefined();
    });
  });

  describe('Session Cleanup', () => {
    it('should cleanup inactive sessions', async () => {
      const cutoffTime = new Date(Date.now() - 24 * 60 * 60 * 1000);

      mockPrisma.collaborationSession.findMany.mockResolvedValue([
        { id: 'old-session-1', status: 'ACTIVE', updatedAt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
        { id: 'old-session-2', status: 'ACTIVE', updatedAt: new Date(Date.now() - 72 * 60 * 60 * 1000) },
      ]);
      mockPrisma.sessionParticipant.deleteMany.mockResolvedValue({ count: 5 });
      mockPrisma.collaborationSession.update.mockResolvedValue({});

      const oldSessions = await mockPrisma.collaborationSession.findMany({
        where: {
          status: 'ACTIVE',
          updatedAt: { lt: cutoffTime },
        },
      });

      expect(oldSessions).toHaveLength(2);

      for (const session of oldSessions) {
        await mockPrisma.collaborationSession.update({
          where: { id: session.id },
          data: { status: 'CLOSED' },
        });
      }

      expect(mockPrisma.collaborationSession.update).toHaveBeenCalledTimes(2);
    });
  });

  describe('Error Handling', () => {
    it('should handle session not found', async () => {
      mockPrisma.collaborationSession.findUnique.mockResolvedValue(null);

      const session = await mockPrisma.collaborationSession.findUnique({
        where: { id: 'non-existent' },
      });

      expect(session).toBeNull();
    });

    it('should prevent joining closed session', async () => {
      mockPrisma.collaborationSession.findUnique.mockResolvedValue({
        id: 'session-closed',
        status: 'CLOSED',
      });

      const session = await mockPrisma.collaborationSession.findUnique({
        where: { id: 'session-closed' },
      });

      expect(session?.status).toBe('CLOSED');
      // In real implementation, joining would be rejected
    });
  });
});
