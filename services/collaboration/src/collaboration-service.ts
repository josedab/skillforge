import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import type {
  CollaborationSessionData,
  Participant,
  Change,
  JoinSessionInput,
  UpdateCursorInput,
  ApplyChangeInput,
  CollaborationResourceType,
  ChangeType,
  CursorPosition,
  ConflictResolution,
} from './types';
import { CURSOR_COLORS } from './types';

const logger = createChildLogger('collaboration-service');

export class CollaborationService {
  async joinSession(
    userId: string,
    input: JoinSessionInput
  ): Promise<{ session: CollaborationSessionData; participant: Participant }> {
    // Get user info
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, displayName: true, avatarUrl: true },
    });

    if (!user) {
      throw Errors.notFound('User not found');
    }

    // Verify access to resource
    await this.verifyResourceAccess(userId, input.resourceType, input.resourceId);

    // Find or create session
    let session = await prisma.collaborationSession.findFirst({
      where: {
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        isActive: true,
      },
      include: {
        participants: {
          include: {
            user: {
              select: { username: true, displayName: true, avatarUrl: true },
            },
          },
        },
      },
    });

    if (!session) {
      session = await prisma.collaborationSession.create({
        data: {
          resourceType: input.resourceType,
          resourceId: input.resourceId,
          isActive: true,
        },
        include: {
          participants: {
            include: {
              user: {
                select: { username: true, displayName: true, avatarUrl: true },
              },
            },
          },
        },
      });
    }

    // Check if user is already a participant
    let participant = session.participants.find(p => p.userId === userId);

    if (participant) {
      // Update existing participant
      await prisma.collaborationParticipant.update({
        where: { id: participant.id },
        data: {
          isOnline: true,
          lastSeenAt: new Date(),
        },
      });
    } else {
      // Assign cursor color
      const usedColors = session.participants.map(p => p.cursorColor);
      const availableColor = CURSOR_COLORS.find(c => !usedColors.includes(c)) || CURSOR_COLORS[0];

      // Add new participant
      const newParticipant = await prisma.collaborationParticipant.create({
        data: {
          sessionId: session.id,
          userId,
          cursorColor: availableColor,
          canEdit: input.canEdit ?? true,
        },
        include: {
          user: {
            select: { username: true, displayName: true, avatarUrl: true },
          },
        },
      });

      participant = newParticipant;
    }

    // Update session activity
    await prisma.collaborationSession.update({
      where: { id: session.id },
      data: { lastActivityAt: new Date() },
    });

    logger.info(
      { sessionId: session.id, userId, resourceType: input.resourceType },
      'User joined collaboration session'
    );

    // Fetch updated session
    const updatedSession = await this.getSession(session.id);

    return {
      session: updatedSession,
      participant: this.mapParticipant(participant),
    };
  }

  async leaveSession(userId: string, sessionId: string): Promise<void> {
    const participant = await prisma.collaborationParticipant.findFirst({
      where: {
        sessionId,
        userId,
      },
    });

    if (!participant) {
      return; // Already not in session
    }

    await prisma.collaborationParticipant.update({
      where: { id: participant.id },
      data: {
        isOnline: false,
        lastSeenAt: new Date(),
      },
    });

    // Check if all participants are offline
    const activeParticipants = await prisma.collaborationParticipant.count({
      where: {
        sessionId,
        isOnline: true,
      },
    });

    if (activeParticipants === 0) {
      // Mark session as inactive after a delay (handled by cleanup job)
      await prisma.collaborationSession.update({
        where: { id: sessionId },
        data: { lastActivityAt: new Date() },
      });
    }

    logger.info({ sessionId, userId }, 'User left collaboration session');
  }

  async getSession(sessionId: string): Promise<CollaborationSessionData> {
    const session = await prisma.collaborationSession.findUnique({
      where: { id: sessionId },
      include: {
        participants: {
          include: {
            user: {
              select: { username: true, displayName: true, avatarUrl: true },
            },
          },
        },
      },
    });

    if (!session) {
      throw Errors.notFound('Collaboration session not found');
    }

    return {
      id: session.id,
      resourceType: session.resourceType as CollaborationResourceType,
      resourceId: session.resourceId,
      isActive: session.isActive,
      participants: session.participants.map(p => this.mapParticipant(p)),
      createdAt: session.createdAt,
      lastActivityAt: session.lastActivityAt,
    };
  }

  async updateCursor(userId: string, input: UpdateCursorInput): Promise<void> {
    const participant = await prisma.collaborationParticipant.findFirst({
      where: {
        sessionId: input.sessionId,
        userId,
      },
    });

    if (!participant) {
      throw Errors.forbidden('Not a participant in this session');
    }

    await prisma.collaborationParticipant.update({
      where: { id: participant.id },
      data: {
        cursorPosition: input.position as unknown as Prisma.JsonObject,
        lastSeenAt: new Date(),
      },
    });
  }

  async applyChange(userId: string, input: ApplyChangeInput): Promise<Change> {
    const participant = await prisma.collaborationParticipant.findFirst({
      where: {
        sessionId: input.sessionId,
        userId,
      },
    });

    if (!participant) {
      throw Errors.forbidden('Not a participant in this session');
    }

    if (!participant.canEdit) {
      throw Errors.forbidden('You do not have edit permissions');
    }

    // Check for conflicts
    const conflict = await this.checkConflict(input);
    if (conflict.hasConflict && conflict.strategy === 'reject') {
      throw Errors.validation('Conflict detected: please sync and try again');
    }

    // Apply the change
    const change = await prisma.collaborationChange.create({
      data: {
        sessionId: input.sessionId,
        userId,
        changeType: input.changeType,
        path: input.path,
        oldValue: input.oldValue ? (input.oldValue as Prisma.InputJsonValue) : Prisma.JsonNull,
        newValue: conflict.hasConflict && conflict.resolvedValue 
          ? (conflict.resolvedValue as Prisma.InputJsonValue)
          : input.newValue ? (input.newValue as Prisma.InputJsonValue) : Prisma.JsonNull,
      },
    });

    // Update session activity
    await prisma.collaborationSession.update({
      where: { id: input.sessionId },
      data: { lastActivityAt: new Date() },
    });

    logger.info(
      { sessionId: input.sessionId, changeId: change.id, changeType: input.changeType },
      'Change applied'
    );

    return {
      id: change.id,
      sessionId: change.sessionId,
      userId: change.userId,
      changeType: change.changeType as ChangeType,
      path: change.path,
      oldValue: change.oldValue as unknown,
      newValue: change.newValue as unknown,
      timestamp: change.timestamp,
    };
  }

  async getChanges(
    sessionId: string,
    options: { since?: Date; limit?: number } = {}
  ): Promise<Change[]> {
    const { since, limit = 100 } = options;

    const where: Prisma.CollaborationChangeWhereInput = { sessionId };
    if (since) {
      where.timestamp = { gt: since };
    }

    const changes = await prisma.collaborationChange.findMany({
      where,
      orderBy: { timestamp: 'asc' },
      take: limit,
    });

    return changes.map(c => ({
      id: c.id,
      sessionId: c.sessionId,
      userId: c.userId,
      changeType: c.changeType as ChangeType,
      path: c.path,
      oldValue: c.oldValue as unknown,
      newValue: c.newValue as unknown,
      timestamp: c.timestamp,
    }));
  }

  async cleanupInactiveSessions(): Promise<number> {
    const threshold = new Date(Date.now() - 30 * 60 * 1000); // 30 minutes

    const result = await prisma.collaborationSession.updateMany({
      where: {
        isActive: true,
        lastActivityAt: { lt: threshold },
      },
      data: {
        isActive: false,
      },
    });

    if (result.count > 0) {
      logger.info({ count: result.count }, 'Cleaned up inactive collaboration sessions');
    }

    return result.count;
  }

  private async verifyResourceAccess(
    userId: string,
    resourceType: CollaborationResourceType,
    resourceId: string
  ): Promise<void> {
    switch (resourceType) {
      case 'SKILL': {
        const skill = await prisma.skill.findUnique({
          where: { id: resourceId },
        });
        if (!skill) {
          throw Errors.notFound('Skill not found');
        }
        if (skill.isPrivate && skill.authorId !== userId) {
          // Check organization membership for org skills
          if (skill.organizationId) {
            const membership = await prisma.organizationMember.findUnique({
              where: {
                organizationId_userId: {
                  organizationId: skill.organizationId,
                  userId,
                },
              },
            });
            if (!membership) {
              throw Errors.forbidden('You do not have access to this skill');
            }
          } else {
            throw Errors.forbidden('You do not have access to this skill');
          }
        }
        break;
      }
      case 'COMPOSED_SKILL': {
        const composed = await prisma.composedSkill.findUnique({
          where: { id: resourceId },
        });
        if (!composed) {
          throw Errors.notFound('Composed skill not found');
        }
        if (!composed.isPublished && composed.authorId !== userId) {
          throw Errors.forbidden('You do not have access to this composed skill');
        }
        break;
      }
      default:
        // Allow access for other resource types
        break;
    }
  }

  private async checkConflict(input: ApplyChangeInput): Promise<ConflictResolution> {
    // Get the most recent change to the same path
    const recentChange = await prisma.collaborationChange.findFirst({
      where: {
        sessionId: input.sessionId,
        path: input.path,
      },
      orderBy: { timestamp: 'desc' },
    });

    if (!recentChange) {
      return { hasConflict: false, strategy: 'last_write_wins' };
    }

    // Check if our old value matches the current value
    const currentValue = recentChange.newValue;
    
    if (JSON.stringify(input.oldValue) !== JSON.stringify(currentValue)) {
      // Conflict detected - use last write wins for now
      return {
        hasConflict: true,
        strategy: 'last_write_wins',
        resolvedValue: input.newValue,
      };
    }

    return { hasConflict: false, strategy: 'last_write_wins' };
  }

  private mapParticipant(p: {
    id: string;
    sessionId: string;
    userId: string;
    cursorPosition: Prisma.JsonValue;
    cursorColor: string;
    isOnline: boolean;
    lastSeenAt: Date;
    canEdit: boolean;
    user: { username: string; displayName: string; avatarUrl: string | null };
  }): Participant {
    return {
      id: p.id,
      sessionId: p.sessionId,
      userId: p.userId,
      username: p.user.username,
      displayName: p.user.displayName,
      avatarUrl: p.user.avatarUrl || undefined,
      cursorPosition: p.cursorPosition as unknown as CursorPosition | undefined,
      cursorColor: p.cursorColor,
      isOnline: p.isOnline,
      lastSeenAt: p.lastSeenAt,
      canEdit: p.canEdit,
    };
  }
}

export const collaborationService = new CollaborationService();
