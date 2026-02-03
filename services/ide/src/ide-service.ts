import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';

import {
  ProjectStatus,
  CollaboratorRole,
  ChangeType,
  CommentStatus,
  IDEProject,
  ProjectSettings,
  Collaborator,
  Invitation,
  FileTreeNode,
  FileContent,
  FileChange,
  CursorPosition,
  Awareness,
  DocumentUpdate,
  Comment,
  CommentThread,
  TerminalSession,
  ConsoleEntry,
  GitStatus,
  AICompletion,
  AIChatMessage,
  Diagnostic,
  CreateProjectInput,
  InviteCollaboratorInput,
  UpdateCursorInput,
  CreateCommentInput,
  ApplyDocumentUpdateInput,
  GetCompletionsInput,
  DEFAULT_PROJECT_SETTINGS,
  getCollaboratorColor,
} from './types';

const logger = createChildLogger('ide-service');

// In-memory stores for real-time data
const awarenessStore = new Map<string, Map<string, Awareness>>();
const documentVersions = new Map<string, Map<string, number>>();
const activeSessions = new Map<string, Set<string>>();

export class IDEService {
  // ============================================================================
  // Project Management
  // ============================================================================

  async createProject(userId: string, input: CreateProjectInput): Promise<IDEProject> {
    // Verify skill exists
    const skill = await prisma.skill.findUnique({
      where: { id: input.skillId },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    const settings: ProjectSettings = {
      ...DEFAULT_PROJECT_SETTINGS,
      ...input.settings,
    };

    const project = await prisma.iDEProject.create({
      data: {
        skillId: input.skillId,
        name: input.name,
        description: input.description,
        ownerId: userId,
        status: 'ACTIVE',
        settings: settings as unknown as Prisma.JsonObject,
        collaborators: {
          create: {
            userId,
            role: 'OWNER',
          },
        },
      },
    });

    logger.info({ projectId: project.id, skillId: input.skillId }, 'IDE project created');

    return this.mapProject(project);
  }

  async getProject(projectId: string, userId: string): Promise<IDEProject> {
    const project = await prisma.iDEProject.findUnique({
      where: { id: projectId },
      include: {
        collaborators: {
          where: { userId },
        },
      },
    });

    if (!project) {
      throw Errors.notFound('Project not found');
    }

    if (project.collaborators.length === 0) {
      throw Errors.forbidden('You do not have access to this project');
    }

    return this.mapProject(project);
  }

  async getUserProjects(userId: string): Promise<IDEProject[]> {
    const projects = await prisma.iDEProject.findMany({
      where: {
        collaborators: {
          some: { userId },
        },
        status: { not: 'DELETED' },
      },
      orderBy: { lastActivityAt: 'desc' },
    });

    return projects.map(p => this.mapProject(p));
  }

  async updateProjectSettings(
    projectId: string,
    userId: string,
    settings: Partial<ProjectSettings>
  ): Promise<IDEProject> {
    const project = await this.getProject(projectId, userId);

    const newSettings: ProjectSettings = {
      ...project.settings,
      ...settings,
    };

    const updated = await prisma.iDEProject.update({
      where: { id: projectId },
      data: {
        settings: newSettings as unknown as Prisma.JsonObject,
        lastActivityAt: new Date(),
      },
    });

    return this.mapProject(updated);
  }

  async archiveProject(projectId: string, userId: string): Promise<void> {
    const project = await this.getProject(projectId, userId);

    // Only owner can archive
    if (project.ownerId !== userId) {
      throw Errors.forbidden('Only the owner can archive a project');
    }

    await prisma.iDEProject.update({
      where: { id: projectId },
      data: { status: 'ARCHIVED' },
    });

    logger.info({ projectId }, 'Project archived');
  }

  // ============================================================================
  // Collaborators
  // ============================================================================

  async getCollaborators(projectId: string, userId: string): Promise<Collaborator[]> {
    await this.getProject(projectId, userId); // Verify access

    const collaborators = await prisma.iDECollaborator.findMany({
      where: { projectId },
      include: {
        user: {
          select: { id: true, username: true, displayName: true, avatarUrl: true },
        },
      },
    });

    const awareness = awarenessStore.get(projectId);

    return collaborators.map((c, index) => ({
      id: c.id,
      projectId: c.projectId,
      userId: c.userId,
      username: c.user.username,
      displayName: c.user.displayName,
      avatarUrl: c.user.avatarUrl || undefined,
      role: c.role as CollaboratorRole,
      isOnline: awareness?.has(c.userId) || false,
      lastSeenAt: awareness?.get(c.userId)?.lastActivity || c.lastSeenAt,
      joinedAt: c.createdAt,
    }));
  }

  async inviteCollaborator(
    userId: string,
    input: InviteCollaboratorInput
  ): Promise<Invitation> {
    const project = await this.getProject(input.projectId, userId);

    // Only owner/editor can invite
    const collaborator = await prisma.iDECollaborator.findFirst({
      where: { projectId: input.projectId, userId },
    });

    if (!collaborator || collaborator.role === 'VIEWER') {
      throw Errors.forbidden('You do not have permission to invite collaborators');
    }

    // Check if user is already a collaborator
    const targetUser = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (targetUser) {
      const existing = await prisma.iDECollaborator.findFirst({
        where: { projectId: input.projectId, userId: targetUser.id },
      });

      if (existing) {
        throw Errors.conflict('User is already a collaborator');
      }
    }

    // Create invitation (would send email in production)
    const invitation: Invitation = {
      id: uuidv4(),
      projectId: input.projectId,
      email: input.email,
      role: input.role,
      invitedById: userId,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      createdAt: new Date(),
    };

    logger.info({
      projectId: input.projectId,
      email: input.email,
      role: input.role,
    }, 'Collaborator invited');

    return invitation;
  }

  async removeCollaborator(
    projectId: string,
    userId: string,
    targetUserId: string
  ): Promise<void> {
    const project = await this.getProject(projectId, userId);

    // Owner cannot be removed
    if (targetUserId === project.ownerId) {
      throw Errors.validation('Cannot remove the project owner');
    }

    // Only owner can remove others, or user can remove themselves
    if (userId !== project.ownerId && userId !== targetUserId) {
      throw Errors.forbidden('You do not have permission to remove this collaborator');
    }

    await prisma.iDECollaborator.deleteMany({
      where: { projectId, userId: targetUserId },
    });

    // Remove from awareness
    awarenessStore.get(projectId)?.delete(targetUserId);

    logger.info({ projectId, targetUserId }, 'Collaborator removed');
  }

  // ============================================================================
  // Real-time Collaboration
  // ============================================================================

  async joinSession(projectId: string, userId: string): Promise<Awareness> {
    await this.getProject(projectId, userId);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, displayName: true, avatarUrl: true },
    });

    if (!user) {
      throw Errors.notFound('User not found');
    }

    // Initialize stores
    if (!awarenessStore.has(projectId)) {
      awarenessStore.set(projectId, new Map());
    }
    if (!activeSessions.has(projectId)) {
      activeSessions.set(projectId, new Set());
    }

    const collaborators = awarenessStore.get(projectId)!;
    const index = collaborators.size;

    const awareness: Awareness = {
      userId: user.id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
      color: getCollaboratorColor(index),
      isTyping: false,
      lastActivity: new Date(),
    };

    collaborators.set(userId, awareness);
    activeSessions.get(projectId)!.add(userId);

    // Update last seen
    await prisma.iDECollaborator.updateMany({
      where: { projectId, userId },
      data: { lastSeenAt: new Date() },
    });

    logger.debug({ projectId, userId }, 'User joined session');

    return awareness;
  }

  async leaveSession(projectId: string, userId: string): Promise<void> {
    awarenessStore.get(projectId)?.delete(userId);
    activeSessions.get(projectId)?.delete(userId);

    // Update last seen
    await prisma.iDECollaborator.updateMany({
      where: { projectId, userId },
      data: { lastSeenAt: new Date() },
    });

    logger.debug({ projectId, userId }, 'User left session');
  }

  async getAwareness(projectId: string, userId: string): Promise<Awareness[]> {
    await this.getProject(projectId, userId);

    const collaborators = awarenessStore.get(projectId);
    return collaborators ? Array.from(collaborators.values()) : [];
  }

  async updateCursor(userId: string, input: UpdateCursorInput): Promise<CursorPosition> {
    const awareness = awarenessStore.get(input.projectId)?.get(userId);

    if (!awareness) {
      throw Errors.validation('User not in session');
    }

    const cursor: CursorPosition = {
      userId,
      username: awareness.username,
      color: awareness.color,
      file: input.file,
      line: input.line,
      column: input.column,
      selection: input.selection,
      timestamp: new Date(),
    };

    awareness.cursor = cursor;
    awareness.currentFile = input.file;
    awareness.lastActivity = new Date();

    // Store cursor position
    await prisma.iDECursor.upsert({
      where: {
        projectId_userId: {
          projectId: input.projectId,
          userId,
        },
      },
      create: {
        projectId: input.projectId,
        userId,
        file: input.file,
        line: input.line,
        column: input.column,
        selection: input.selection as unknown as Prisma.JsonObject,
        color: awareness.color,
      },
      update: {
        file: input.file,
        line: input.line,
        column: input.column,
        selection: input.selection as unknown as Prisma.JsonObject,
      },
    });

    return cursor;
  }

  async setTypingStatus(projectId: string, userId: string, isTyping: boolean): Promise<void> {
    const awareness = awarenessStore.get(projectId)?.get(userId);

    if (awareness) {
      awareness.isTyping = isTyping;
      awareness.lastActivity = new Date();
    }
  }

  // ============================================================================
  // Document Operations
  // ============================================================================

  async getFile(projectId: string, userId: string, path: string): Promise<FileContent> {
    await this.getProject(projectId, userId);

    // In production, fetch from file system or storage
    // For now, return mock content
    const content = `// File: ${path}\nconsole.log("Hello from ${path}");`;

    // Initialize version tracking
    if (!documentVersions.has(projectId)) {
      documentVersions.set(projectId, new Map());
    }
    if (!documentVersions.get(projectId)!.has(path)) {
      documentVersions.get(projectId)!.set(path, 1);
    }

    return {
      path,
      content,
      language: this.getLanguageFromPath(path),
      encoding: 'utf-8',
      size: content.length,
      lastModified: new Date(),
      version: documentVersions.get(projectId)!.get(path)!,
    };
  }

  async getFileTree(projectId: string, userId: string): Promise<FileTreeNode[]> {
    await this.getProject(projectId, userId);

    // In production, fetch from file system
    // Mock file tree
    return [
      {
        path: 'src',
        name: 'src',
        type: 'DIRECTORY',
        children: [
          { path: 'src/index.ts', name: 'index.ts', type: 'FILE', language: 'typescript', size: 1024 },
          { path: 'src/types.ts', name: 'types.ts', type: 'FILE', language: 'typescript', size: 512 },
          { path: 'src/utils.ts', name: 'utils.ts', type: 'FILE', language: 'typescript', size: 768 },
        ],
      },
      { path: 'package.json', name: 'package.json', type: 'FILE', language: 'json', size: 256 },
      { path: 'tsconfig.json', name: 'tsconfig.json', type: 'FILE', language: 'json', size: 128 },
      { path: 'README.md', name: 'README.md', type: 'FILE', language: 'markdown', size: 2048 },
    ];
  }

  async applyDocumentUpdate(userId: string, input: ApplyDocumentUpdateInput): Promise<{
    version: number;
    success: boolean;
  }> {
    await this.getProject(input.projectId, userId);

    if (!documentVersions.has(input.projectId)) {
      documentVersions.set(input.projectId, new Map());
    }
    const versions = documentVersions.get(input.projectId)!;

    const currentVersion = versions.get(input.file) || 0;

    // Check for version conflict
    if (input.baseVersion !== currentVersion) {
      return { version: currentVersion, success: false };
    }

    // Apply operations (in production, use OT or CRDT)
    const newVersion = currentVersion + 1;
    versions.set(input.file, newVersion);

    // Update project activity
    await prisma.iDEProject.update({
      where: { id: input.projectId },
      data: { lastActivityAt: new Date() },
    });

    return { version: newVersion, success: true };
  }

  async saveFile(projectId: string, userId: string, path: string, content: string): Promise<void> {
    await this.getProject(projectId, userId);

    // In production, save to file system
    logger.debug({ projectId, path }, 'File saved');

    await prisma.iDEProject.update({
      where: { id: projectId },
      data: { lastActivityAt: new Date() },
    });
  }

  // ============================================================================
  // Comments
  // ============================================================================

  async createComment(userId: string, input: CreateCommentInput): Promise<Comment> {
    await this.getProject(input.projectId, userId);

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, displayName: true, avatarUrl: true },
    });

    if (!user) {
      throw Errors.notFound('User not found');
    }

    const comment = await prisma.iDEComment.create({
      data: {
        projectId: input.projectId,
        userId,
        file: input.file,
        content: input.content,
        line: input.line,
        startLine: input.startLine || input.line,
        endLine: input.endLine || input.line,
        parentId: input.parentId,
        status: 'ACTIVE',
      },
    });

    logger.debug({ projectId: input.projectId, commentId: comment.id }, 'Comment created');

    return {
      id: comment.id,
      projectId: comment.projectId,
      file: comment.file,
      userId: comment.userId,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
      content: comment.content,
      line: comment.line || undefined,
      startLine: comment.startLine || undefined,
      endLine: comment.endLine || undefined,
      status: comment.status as CommentStatus,
      parentId: comment.parentId || undefined,
      createdAt: comment.createdAt,
      updatedAt: comment.updatedAt,
    };
  }

  async getFileComments(projectId: string, userId: string, file: string): Promise<Comment[]> {
    await this.getProject(projectId, userId);

    const comments = await prisma.iDEComment.findMany({
      where: {
        projectId,
        file,
        status: { not: 'DELETED' },
        parentId: null, // Top-level comments only
      },
      include: {
        user: {
          select: { username: true, displayName: true, avatarUrl: true },
        },
        replies: {
          where: { status: { not: 'DELETED' } },
          include: {
            user: {
              select: { username: true, displayName: true, avatarUrl: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { line: 'asc' },
    });

    return comments.map(c => this.mapComment(c));
  }

  async resolveComment(projectId: string, userId: string, commentId: string): Promise<void> {
    await this.getProject(projectId, userId);

    await prisma.iDEComment.update({
      where: { id: commentId },
      data: { status: 'RESOLVED' },
    });

    logger.debug({ commentId }, 'Comment resolved');
  }

  async deleteComment(projectId: string, userId: string, commentId: string): Promise<void> {
    await this.getProject(projectId, userId);

    const comment = await prisma.iDEComment.findUnique({
      where: { id: commentId },
    });

    if (!comment) {
      throw Errors.notFound('Comment not found');
    }

    // Only author can delete
    if (comment.userId !== userId) {
      throw Errors.forbidden('You can only delete your own comments');
    }

    await prisma.iDEComment.update({
      where: { id: commentId },
      data: { status: 'DELETED' },
    });

    logger.debug({ commentId }, 'Comment deleted');
  }

  // ============================================================================
  // AI Assistance
  // ============================================================================

  async getCompletions(userId: string, input: GetCompletionsInput): Promise<AICompletion[]> {
    await this.getProject(input.projectId, userId);

    // In production, call Copilot API or local model
    // Mock completions
    const completions: AICompletion[] = [
      {
        id: uuidv4(),
        text: 'console.log("Hello, World!");',
        displayText: 'console.log("Hello, World!");',
        range: {
          startLine: input.line,
          startColumn: input.column,
          endLine: input.line,
          endColumn: input.column,
        },
        confidence: 0.95,
        source: 'copilot',
      },
    ];

    return completions;
  }

  async askAI(
    projectId: string,
    userId: string,
    message: string,
    context?: { file?: string; selection?: string }
  ): Promise<AIChatMessage> {
    await this.getProject(projectId, userId);

    // In production, call LLM API with context
    const response: AIChatMessage = {
      id: uuidv4(),
      role: 'assistant',
      content: `I can help you with that! Based on your question about "${message.substring(0, 50)}...", here are some suggestions:

1. Consider breaking down the problem into smaller functions
2. Use TypeScript's type system to catch errors early
3. Add unit tests for critical logic`,
      codeBlocks: context?.selection ? [
        {
          language: 'typescript',
          code: `// Refactored version\n${context.selection}`,
          file: context.file,
        },
      ] : undefined,
      timestamp: new Date(),
    };

    return response;
  }

  // ============================================================================
  // Diagnostics
  // ============================================================================

  async getDiagnostics(projectId: string, userId: string, file: string): Promise<Diagnostic[]> {
    await this.getProject(projectId, userId);

    // In production, run TypeScript compiler, ESLint, etc.
    // Mock diagnostics
    return [
      {
        file,
        line: 10,
        column: 5,
        severity: 'warning',
        message: "Variable 'x' is declared but never used",
        source: 'typescript',
        code: 6133,
      },
    ];
  }

  // ============================================================================
  // Git Operations (Mock)
  // ============================================================================

  async getGitStatus(projectId: string, userId: string): Promise<GitStatus> {
    await this.getProject(projectId, userId);

    // In production, use isomorphic-git or call git CLI
    return {
      branch: 'main',
      ahead: 0,
      behind: 0,
      staged: [],
      unstaged: [
        { path: 'src/index.ts', status: 'modified' },
      ],
      untracked: ['src/newfile.ts'],
    };
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private mapProject(record: {
    id: string;
    skillId: string;
    name: string;
    description: string | null;
    status: string;
    ownerId: string;
    settings: Prisma.JsonValue;
    lastActivityAt: Date;
    createdAt: Date;
    updatedAt: Date;
  }): IDEProject {
    return {
      id: record.id,
      skillId: record.skillId,
      name: record.name,
      description: record.description || undefined,
      status: record.status as ProjectStatus,
      ownerId: record.ownerId,
      settings: (record.settings as ProjectSettings) || DEFAULT_PROJECT_SETTINGS,
      lastActivityAt: record.lastActivityAt,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private mapComment(record: {
    id: string;
    projectId: string;
    file: string;
    userId: string;
    user: { username: string; displayName: string; avatarUrl: string | null };
    content: string;
    line: number | null;
    startLine: number | null;
    endLine: number | null;
    status: string;
    parentId: string | null;
    replies?: Array<{
      id: string;
      projectId: string;
      file: string;
      userId: string;
      user: { username: string; displayName: string; avatarUrl: string | null };
      content: string;
      line: number | null;
      startLine: number | null;
      endLine: number | null;
      status: string;
      parentId: string | null;
      createdAt: Date;
      updatedAt: Date;
    }>;
    createdAt: Date;
    updatedAt: Date;
  }): Comment {
    return {
      id: record.id,
      projectId: record.projectId,
      file: record.file,
      userId: record.userId,
      username: record.user.username,
      displayName: record.user.displayName,
      avatarUrl: record.user.avatarUrl || undefined,
      content: record.content,
      line: record.line || undefined,
      startLine: record.startLine || undefined,
      endLine: record.endLine || undefined,
      status: record.status as CommentStatus,
      parentId: record.parentId || undefined,
      replies: record.replies?.map(r => ({
        id: r.id,
        projectId: r.projectId,
        file: r.file,
        userId: r.userId,
        username: r.user.username,
        displayName: r.user.displayName,
        avatarUrl: r.user.avatarUrl || undefined,
        content: r.content,
        line: r.line || undefined,
        startLine: r.startLine || undefined,
        endLine: r.endLine || undefined,
        status: r.status as CommentStatus,
        parentId: r.parentId || undefined,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      })),
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private getLanguageFromPath(path: string): string {
    const ext = path.split('.').pop()?.toLowerCase() || '';
    const languageMap: Record<string, string> = {
      ts: 'typescript',
      tsx: 'typescriptreact',
      js: 'javascript',
      jsx: 'javascriptreact',
      json: 'json',
      md: 'markdown',
      css: 'css',
      scss: 'scss',
      html: 'html',
      py: 'python',
      rs: 'rust',
      go: 'go',
      java: 'java',
      yaml: 'yaml',
      yml: 'yaml',
    };
    return languageMap[ext] || 'plaintext';
  }
}

export const ideService = new IDEService();
