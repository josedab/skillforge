import { z } from 'zod';

export const CollaborationResourceTypeSchema = z.enum(['SKILL', 'COMPOSED_SKILL', 'DOCUMENTATION']);
export const ChangeTypeSchema = z.enum(['INSERT', 'UPDATE', 'DELETE', 'MOVE']);

export type CollaborationResourceType = z.infer<typeof CollaborationResourceTypeSchema>;
export type ChangeType = z.infer<typeof ChangeTypeSchema>;

export interface CursorPosition {
  file: string;
  line: number;
  column: number;
}

export interface Participant {
  id: string;
  sessionId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  cursorPosition?: CursorPosition;
  cursorColor: string;
  isOnline: boolean;
  lastSeenAt: Date;
  canEdit: boolean;
}

export interface CollaborationSessionData {
  id: string;
  resourceType: CollaborationResourceType;
  resourceId: string;
  isActive: boolean;
  participants: Participant[];
  createdAt: Date;
  lastActivityAt: Date;
}

export interface Change {
  id: string;
  sessionId: string;
  userId: string;
  changeType: ChangeType;
  path: string;
  oldValue?: unknown;
  newValue?: unknown;
  timestamp: Date;
}

export interface JoinSessionInput {
  resourceType: CollaborationResourceType;
  resourceId: string;
  canEdit?: boolean;
}

export interface UpdateCursorInput {
  sessionId: string;
  position: CursorPosition;
}

export interface ApplyChangeInput {
  sessionId: string;
  changeType: ChangeType;
  path: string;
  oldValue?: unknown;
  newValue?: unknown;
}

// WebSocket message types
export type WSMessageType =
  | 'join'
  | 'leave'
  | 'cursor_move'
  | 'change'
  | 'sync_request'
  | 'sync_response'
  | 'participant_joined'
  | 'participant_left'
  | 'participant_cursor'
  | 'change_applied'
  | 'error';

export interface WSMessage {
  type: WSMessageType;
  payload: unknown;
  timestamp: Date;
}

export interface WSJoinMessage {
  type: 'join';
  payload: {
    resourceType: CollaborationResourceType;
    resourceId: string;
    userId: string;
  };
}

export interface WSCursorMessage {
  type: 'cursor_move';
  payload: {
    sessionId: string;
    position: CursorPosition;
  };
}

export interface WSChangeMessage {
  type: 'change';
  payload: ApplyChangeInput;
}

// Conflict resolution
export interface ConflictResolution {
  hasConflict: boolean;
  resolvedValue?: unknown;
  strategy: 'last_write_wins' | 'merge' | 'reject';
}

// Color palette for cursors
export const CURSOR_COLORS = [
  '#3B82F6', // Blue
  '#10B981', // Green
  '#F59E0B', // Amber
  '#EF4444', // Red
  '#8B5CF6', // Purple
  '#EC4899', // Pink
  '#06B6D4', // Cyan
  '#F97316', // Orange
];
