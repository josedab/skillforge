import { z } from 'zod';

// ============================================================================
// Enums
// ============================================================================

export type ProjectStatus = 'ACTIVE' | 'ARCHIVED' | 'DELETED';
export type CollaboratorRole = 'OWNER' | 'EDITOR' | 'VIEWER';
export type FileType = 'FILE' | 'DIRECTORY';
export type ChangeType = 'INSERT' | 'DELETE' | 'REPLACE';
export type CommentStatus = 'ACTIVE' | 'RESOLVED' | 'DELETED';

// ============================================================================
// Project
// ============================================================================

export interface IDEProject {
  id: string;
  skillId: string;
  name: string;
  description?: string;
  status: ProjectStatus;
  ownerId: string;
  settings: ProjectSettings;
  lastActivityAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProjectSettings {
  theme: 'light' | 'dark' | 'system';
  tabSize: number;
  insertSpaces: boolean;
  wordWrap: boolean;
  minimap: boolean;
  fontSize: number;
  fontFamily: string;
  autoSave: boolean;
  autoSaveDelay: number;
  formatOnSave: boolean;
  linting: boolean;
  typeChecking: boolean;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  theme: 'dark',
  tabSize: 2,
  insertSpaces: true,
  wordWrap: true,
  minimap: true,
  fontSize: 14,
  fontFamily: 'JetBrains Mono, Fira Code, monospace',
  autoSave: true,
  autoSaveDelay: 1000,
  formatOnSave: true,
  linting: true,
  typeChecking: true,
};

// ============================================================================
// Collaborators
// ============================================================================

export interface Collaborator {
  id: string;
  projectId: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  role: CollaboratorRole;
  isOnline: boolean;
  lastSeenAt: Date;
  joinedAt: Date;
}

export interface Invitation {
  id: string;
  projectId: string;
  email: string;
  role: CollaboratorRole;
  invitedById: string;
  expiresAt: Date;
  createdAt: Date;
}

// ============================================================================
// Files
// ============================================================================

export interface FileTreeNode {
  path: string;
  name: string;
  type: FileType;
  size?: number;
  language?: string;
  children?: FileTreeNode[];
  isOpen?: boolean;
  isModified?: boolean;
}

export interface FileContent {
  path: string;
  content: string;
  language: string;
  encoding: string;
  size: number;
  lastModified: Date;
  version: number;
}

export interface FileChange {
  id: string;
  projectId: string;
  path: string;
  userId: string;
  changeType: ChangeType;
  position: { line: number; column: number };
  oldContent?: string;
  newContent?: string;
  timestamp: Date;
  version: number;
}

// ============================================================================
// Real-time Collaboration
// ============================================================================

export interface CursorPosition {
  userId: string;
  username: string;
  color: string;
  file: string;
  line: number;
  column: number;
  selection?: {
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
  };
  timestamp: Date;
}

export interface Awareness {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  color: string;
  currentFile?: string;
  cursor?: CursorPosition;
  isTyping: boolean;
  lastActivity: Date;
}

export interface Operation {
  type: 'insert' | 'delete' | 'retain';
  position: number;
  text?: string;
  length?: number;
}

export interface DocumentUpdate {
  projectId: string;
  file: string;
  userId: string;
  operations: Operation[];
  baseVersion: number;
  timestamp: Date;
}

// ============================================================================
// Comments & Discussions
// ============================================================================

export interface Comment {
  id: string;
  projectId: string;
  file: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  content: string;
  line?: number;
  startLine?: number;
  endLine?: number;
  status: CommentStatus;
  parentId?: string;
  replies?: Comment[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CommentThread {
  id: string;
  projectId: string;
  file: string;
  line: number;
  startLine: number;
  endLine: number;
  isResolved: boolean;
  comments: Comment[];
  createdAt: Date;
  updatedAt: Date;
}

// ============================================================================
// Terminal & Console
// ============================================================================

export interface TerminalSession {
  id: string;
  projectId: string;
  userId: string;
  name: string;
  cwd: string;
  isActive: boolean;
  createdAt: Date;
}

export interface TerminalOutput {
  sessionId: string;
  type: 'stdout' | 'stderr' | 'stdin' | 'system';
  content: string;
  timestamp: Date;
}

export interface ConsoleEntry {
  id: string;
  projectId: string;
  level: 'log' | 'info' | 'warn' | 'error' | 'debug';
  message: string;
  data?: unknown;
  source?: string;
  timestamp: Date;
}

// ============================================================================
// Git Integration
// ============================================================================

export interface GitStatus {
  branch: string;
  ahead: number;
  behind: number;
  staged: GitFileStatus[];
  unstaged: GitFileStatus[];
  untracked: string[];
}

export interface GitFileStatus {
  path: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed' | 'copied';
  oldPath?: string;
}

export interface GitCommit {
  sha: string;
  message: string;
  author: string;
  authorEmail: string;
  date: Date;
  parentShas: string[];
}

export interface GitBranch {
  name: string;
  isRemote: boolean;
  isCurrent: boolean;
  lastCommit?: GitCommit;
}

// ============================================================================
// AI Assistance
// ============================================================================

export interface AICompletion {
  id: string;
  text: string;
  displayText: string;
  range: {
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
  };
  confidence: number;
  source: 'copilot' | 'local' | 'snippet';
}

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  codeBlocks?: Array<{
    language: string;
    code: string;
    file?: string;
  }>;
  timestamp: Date;
}

export interface AIAssistantContext {
  projectId: string;
  currentFile?: string;
  selection?: string;
  diagnostics?: string[];
  recentChanges?: FileChange[];
}

// ============================================================================
// Diagnostics
// ============================================================================

export interface Diagnostic {
  file: string;
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  severity: 'error' | 'warning' | 'info' | 'hint';
  message: string;
  source: string;
  code?: string | number;
  relatedInformation?: Array<{
    file: string;
    line: number;
    message: string;
  }>;
}

// ============================================================================
// Input Schemas
// ============================================================================

export const CreateProjectInputSchema = z.object({
  skillId: z.string(),
  name: z.string().min(1).max(100),
  description: z.string().max(500).optional(),
  settings: z.object({
    theme: z.enum(['light', 'dark', 'system']).optional(),
    tabSize: z.number().min(1).max(8).optional(),
    insertSpaces: z.boolean().optional(),
    wordWrap: z.boolean().optional(),
    minimap: z.boolean().optional(),
    fontSize: z.number().min(8).max(32).optional(),
    fontFamily: z.string().optional(),
    autoSave: z.boolean().optional(),
    autoSaveDelay: z.number().min(100).max(10000).optional(),
    formatOnSave: z.boolean().optional(),
    linting: z.boolean().optional(),
    typeChecking: z.boolean().optional(),
  }).optional(),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const InviteCollaboratorInputSchema = z.object({
  projectId: z.string(),
  email: z.string().email(),
  role: z.enum(['EDITOR', 'VIEWER']),
});
export type InviteCollaboratorInput = z.infer<typeof InviteCollaboratorInputSchema>;

export const UpdateCursorInputSchema = z.object({
  projectId: z.string(),
  file: z.string(),
  line: z.number().min(1),
  column: z.number().min(1),
  selection: z.object({
    startLine: z.number(),
    startColumn: z.number(),
    endLine: z.number(),
    endColumn: z.number(),
  }).optional(),
});
export type UpdateCursorInput = z.infer<typeof UpdateCursorInputSchema>;

export const CreateCommentInputSchema = z.object({
  projectId: z.string(),
  file: z.string(),
  content: z.string().min(1).max(5000),
  line: z.number().optional(),
  startLine: z.number().optional(),
  endLine: z.number().optional(),
  parentId: z.string().optional(),
});
export type CreateCommentInput = z.infer<typeof CreateCommentInputSchema>;

export const ApplyDocumentUpdateInputSchema = z.object({
  projectId: z.string(),
  file: z.string(),
  operations: z.array(z.object({
    type: z.enum(['insert', 'delete', 'retain']),
    position: z.number(),
    text: z.string().optional(),
    length: z.number().optional(),
  })),
  baseVersion: z.number(),
});
export type ApplyDocumentUpdateInput = z.infer<typeof ApplyDocumentUpdateInputSchema>;

export const GetCompletionsInputSchema = z.object({
  projectId: z.string(),
  file: z.string(),
  line: z.number(),
  column: z.number(),
  prefix: z.string().optional(),
});
export type GetCompletionsInput = z.infer<typeof GetCompletionsInputSchema>;

// ============================================================================
// Color Generation for Collaborators
// ============================================================================

export const COLLABORATOR_COLORS = [
  '#F87171', // red
  '#FB923C', // orange
  '#FBBF24', // amber
  '#A3E635', // lime
  '#4ADE80', // green
  '#2DD4BF', // teal
  '#38BDF8', // sky
  '#818CF8', // indigo
  '#A78BFA', // violet
  '#F472B6', // pink
];

export function getCollaboratorColor(index: number): string {
  return COLLABORATOR_COLORS[index % COLLABORATOR_COLORS.length];
}
