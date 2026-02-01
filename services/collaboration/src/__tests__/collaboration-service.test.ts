import { describe, it, expect, vi, beforeEach } from 'vitest';
import type {
  JoinSessionInput,
  CursorPosition,
  ApplyChangeInput,
} from '../types';
import { CURSOR_COLORS } from '../types';

// Mock prisma
vi.mock('@skillforge/database', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
    skill: {
      findUnique: vi.fn(),
    },
    composedSkill: {
      findUnique: vi.fn(),
    },
    organizationMember: {
      findUnique: vi.fn(),
    },
    collaborationSession: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    collaborationParticipant: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    collaborationChange: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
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

import { prisma } from '@skillforge/database';
import { CollaborationService } from '../collaboration-service';

describe('CollaborationService', () => {
  let service: CollaborationService;

  const mockUser = {
    id: 'user-1',
    username: 'testuser',
    displayName: 'Test User',
    avatarUrl: 'https://example.com/avatar.png',
  };

  const mockSession = {
    id: 'session-1',
    resourceType: 'SKILL',
    resourceId: 'skill-1',
    isActive: true,
    createdAt: new Date('2024-01-01'),
    lastActivityAt: new Date('2024-01-02'),
    participants: [],
  };

  const mockParticipant = {
    id: 'participant-1',
    sessionId: 'session-1',
    userId: 'user-1',
    cursorPosition: null,
    cursorColor: CURSOR_COLORS[0],
    isOnline: true,
    lastSeenAt: new Date(),
    canEdit: true,
    user: mockUser,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    service = new CollaborationService();
  });

  describe('joinSession', () => {
    it('should join an existing session', async () => {
      const input: JoinSessionInput = {
        resourceType: 'SKILL',
        resourceId: 'skill-1',
        canEdit: true,
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as never);
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-1',
        isPrivate: false,
        authorId: 'user-1',
      } as never);
      vi.mocked(prisma.collaborationSession.findFirst).mockResolvedValue({
        ...mockSession,
        participants: [],
      } as never);
      vi.mocked(prisma.collaborationParticipant.create).mockResolvedValue(mockParticipant as never);
      vi.mocked(prisma.collaborationSession.update).mockResolvedValue(mockSession as never);
      vi.mocked(prisma.collaborationSession.findUnique).mockResolvedValue({
        ...mockSession,
        participants: [mockParticipant],
      } as never);

      const result = await service.joinSession('user-1', input);

      expect(result.session).toBeDefined();
      expect(result.participant).toBeDefined();
      expect(result.session.id).toBe('session-1');
    });

    it('should create a new session if none exists', async () => {
      const input: JoinSessionInput = {
        resourceType: 'SKILL',
        resourceId: 'skill-2',
        canEdit: true,
      };

      const newSession = {
        ...mockSession,
        id: 'session-2',
        resourceId: 'skill-2',
      };

      vi.mocked(prisma.user.findUnique).mockResolvedValue(mockUser as never);
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-2',
        isPrivate: false,
        authorId: 'user-1',
      } as never);
      vi.mocked(prisma.collaborationSession.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.collaborationSession.create).mockResolvedValue({
        ...newSession,
        participants: [],
      } as never);
      vi.mocked(prisma.collaborationParticipant.create).mockResolvedValue({
        ...mockParticipant,
        sessionId: 'session-2',
      } as never);
      vi.mocked(prisma.collaborationSession.update).mockResolvedValue(newSession as never);
      vi.mocked(prisma.collaborationSession.findUnique).mockResolvedValue({
        ...newSession,
        participants: [mockParticipant],
      } as never);

      const result = await service.joinSession('user-1', input);

      expect(result.session.resourceId).toBe('skill-2');
      expect(prisma.collaborationSession.create).toHaveBeenCalled();
    });

    it('should throw error if user not found', async () => {
      vi.mocked(prisma.user.findUnique).mockResolvedValue(null);

      await expect(
        service.joinSession('unknown-user', {
          resourceType: 'SKILL',
          resourceId: 'skill-1',
        })
      ).rejects.toThrow();
    });
  });

  describe('leaveSession', () => {
    it('should mark participant as offline', async () => {
      vi.mocked(prisma.collaborationParticipant.findFirst).mockResolvedValue(mockParticipant as never);
      vi.mocked(prisma.collaborationParticipant.update).mockResolvedValue({
        ...mockParticipant,
        isOnline: false,
      } as never);
      vi.mocked(prisma.collaborationParticipant.count).mockResolvedValue(0);
      vi.mocked(prisma.collaborationSession.update).mockResolvedValue(mockSession as never);

      await service.leaveSession('user-1', 'session-1');

      expect(prisma.collaborationParticipant.update).toHaveBeenCalledWith({
        where: { id: mockParticipant.id },
        data: expect.objectContaining({ isOnline: false }),
      });
    });

    it('should do nothing if participant not found', async () => {
      vi.mocked(prisma.collaborationParticipant.findFirst).mockResolvedValue(null);

      await service.leaveSession('unknown-user', 'session-1');

      expect(prisma.collaborationParticipant.update).not.toHaveBeenCalled();
    });
  });

  describe('getSession', () => {
    it('should return session data', async () => {
      vi.mocked(prisma.collaborationSession.findUnique).mockResolvedValue({
        ...mockSession,
        participants: [mockParticipant],
      } as never);

      const result = await service.getSession('session-1');

      expect(result.id).toBe('session-1');
      expect(result.participants.length).toBe(1);
      expect(result.isActive).toBe(true);
    });

    it('should throw error if session not found', async () => {
      vi.mocked(prisma.collaborationSession.findUnique).mockResolvedValue(null);

      await expect(service.getSession('unknown-session')).rejects.toThrow();
    });
  });

  describe('updateCursor', () => {
    it('should update cursor position', async () => {
      const cursorPosition: CursorPosition = {
        file: 'index.ts',
        line: 10,
        column: 5,
      };

      vi.mocked(prisma.collaborationParticipant.findFirst).mockResolvedValue(mockParticipant as never);
      vi.mocked(prisma.collaborationParticipant.update).mockResolvedValue({
        ...mockParticipant,
        cursorPosition,
      } as never);

      await service.updateCursor('user-1', {
        sessionId: 'session-1',
        position: cursorPosition,
      });

      expect(prisma.collaborationParticipant.update).toHaveBeenCalledWith({
        where: { id: mockParticipant.id },
        data: expect.objectContaining({
          cursorPosition: cursorPosition,
        }),
      });
    });

    it('should throw error if not a participant', async () => {
      vi.mocked(prisma.collaborationParticipant.findFirst).mockResolvedValue(null);

      await expect(
        service.updateCursor('user-1', {
          sessionId: 'session-1',
          position: { file: 'test.ts', line: 1, column: 1 },
        })
      ).rejects.toThrow();
    });
  });

  describe('applyChange', () => {
    it('should apply a change successfully', async () => {
      const changeInput: ApplyChangeInput = {
        sessionId: 'session-1',
        changeType: 'UPDATE',
        path: '/skills/test/index.ts',
        oldValue: 'old content',
        newValue: 'new content',
      };

      const mockChange = {
        id: 'change-1',
        sessionId: 'session-1',
        userId: 'user-1',
        changeType: 'UPDATE',
        path: '/skills/test/index.ts',
        oldValue: 'old content',
        newValue: 'new content',
        timestamp: new Date(),
      };

      vi.mocked(prisma.collaborationParticipant.findFirst).mockResolvedValue(mockParticipant as never);
      vi.mocked(prisma.collaborationChange.findFirst).mockResolvedValue(null);
      vi.mocked(prisma.collaborationChange.create).mockResolvedValue(mockChange as never);
      vi.mocked(prisma.collaborationSession.update).mockResolvedValue(mockSession as never);

      const result = await service.applyChange('user-1', changeInput);

      expect(result.id).toBe('change-1');
      expect(result.changeType).toBe('UPDATE');
      expect(prisma.collaborationChange.create).toHaveBeenCalled();
    });

    it('should throw error if user cannot edit', async () => {
      vi.mocked(prisma.collaborationParticipant.findFirst).mockResolvedValue({
        ...mockParticipant,
        canEdit: false,
      } as never);

      await expect(
        service.applyChange('user-1', {
          sessionId: 'session-1',
          changeType: 'UPDATE',
          path: '/test.ts',
        })
      ).rejects.toThrow();
    });
  });

  describe('getChanges', () => {
    it('should return changes for a session', async () => {
      const mockChanges = [
        {
          id: 'change-1',
          sessionId: 'session-1',
          userId: 'user-1',
          changeType: 'INSERT',
          path: '/test.ts',
          oldValue: null,
          newValue: 'new content',
          timestamp: new Date('2024-01-01'),
        },
        {
          id: 'change-2',
          sessionId: 'session-1',
          userId: 'user-2',
          changeType: 'UPDATE',
          path: '/test.ts',
          oldValue: 'new content',
          newValue: 'updated content',
          timestamp: new Date('2024-01-02'),
        },
      ];

      vi.mocked(prisma.collaborationChange.findMany).mockResolvedValue(mockChanges as never);

      const result = await service.getChanges('session-1');

      expect(result.length).toBe(2);
      expect(result[0].changeType).toBe('INSERT');
      expect(result[1].changeType).toBe('UPDATE');
    });

    it('should filter changes by since date', async () => {
      vi.mocked(prisma.collaborationChange.findMany).mockResolvedValue([]);

      const since = new Date('2024-01-15');
      await service.getChanges('session-1', { since });

      expect(prisma.collaborationChange.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            timestamp: { gt: since },
          }),
        })
      );
    });

    it('should respect limit option', async () => {
      vi.mocked(prisma.collaborationChange.findMany).mockResolvedValue([]);

      await service.getChanges('session-1', { limit: 50 });

      expect(prisma.collaborationChange.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          take: 50,
        })
      );
    });
  });

  describe('cleanupInactiveSessions', () => {
    it('should mark old sessions as inactive', async () => {
      vi.mocked(prisma.collaborationSession.updateMany).mockResolvedValue({ count: 5 });

      const result = await service.cleanupInactiveSessions();

      expect(result).toBe(5);
      expect(prisma.collaborationSession.updateMany).toHaveBeenCalledWith({
        where: expect.objectContaining({
          isActive: true,
          lastActivityAt: expect.objectContaining({ lt: expect.any(Date) }),
        }),
        data: { isActive: false },
      });
    });
  });
});

describe('CURSOR_COLORS', () => {
  it('should have at least 5 colors', () => {
    expect(CURSOR_COLORS.length).toBeGreaterThanOrEqual(5);
  });

  it('should contain valid hex colors', () => {
    CURSOR_COLORS.forEach((color) => {
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    });
  });
});
