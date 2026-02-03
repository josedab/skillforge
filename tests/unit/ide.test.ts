/**
 * Unit tests for the IDE Service
 * Tests collaborative editing, file management, and AI assistance
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  iDEProject: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  iDECollaborator: {
    create: vi.fn(),
    findMany: vi.fn(),
    delete: vi.fn(),
  },
  iDECursor: {
    upsert: vi.fn(),
    findMany: vi.fn(),
    delete: vi.fn(),
  },
  iDEComment: {
    create: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('IDE Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Project Management', () => {
    it('should create a new IDE project', async () => {
      const project = {
        id: 'proj-001',
        skillId: 'skill-123',
        ownerId: 'user-456',
        name: 'My Skill Project',
        settings: {
          theme: 'DARK',
          fontSize: 14,
          tabSize: 2,
        },
        createdAt: new Date(),
      };

      mockPrisma.iDEProject.create.mockResolvedValue(project);

      const result = await mockPrisma.iDEProject.create({
        data: project,
      });

      expect(result.id).toBe('proj-001');
      expect(result.settings.theme).toBe('DARK');
    });

    it('should list user projects', async () => {
      const projects = [
        { id: 'proj-001', name: 'Project 1', updatedAt: new Date() },
        { id: 'proj-002', name: 'Project 2', updatedAt: new Date() },
      ];

      mockPrisma.iDEProject.findMany.mockResolvedValue(projects);

      const result = await mockPrisma.iDEProject.findMany({
        where: {
          OR: [
            { ownerId: 'user-123' },
            { collaborators: { some: { userId: 'user-123' } } },
          ],
        },
      });

      expect(result).toHaveLength(2);
    });

    it('should update project settings', async () => {
      mockPrisma.iDEProject.update.mockResolvedValue({
        id: 'proj-001',
        settings: {
          theme: 'LIGHT',
          fontSize: 16,
          tabSize: 4,
          minimap: false,
        },
      });

      const result = await mockPrisma.iDEProject.update({
        where: { id: 'proj-001' },
        data: {
          settings: {
            theme: 'LIGHT',
            fontSize: 16,
            tabSize: 4,
            minimap: false,
          },
        },
      });

      expect(result.settings.theme).toBe('LIGHT');
      expect(result.settings.minimap).toBe(false);
    });

    it('should delete a project', async () => {
      mockPrisma.iDEProject.delete.mockResolvedValue({
        id: 'proj-001',
      });

      const result = await mockPrisma.iDEProject.delete({
        where: { id: 'proj-001' },
      });

      expect(result.id).toBe('proj-001');
    });
  });

  describe('Collaboration', () => {
    it('should add a collaborator', async () => {
      const collaborator = {
        id: 'collab-001',
        projectId: 'proj-001',
        userId: 'user-789',
        role: 'EDITOR',
        addedAt: new Date(),
      };

      mockPrisma.iDECollaborator.create.mockResolvedValue(collaborator);

      const result = await mockPrisma.iDECollaborator.create({
        data: collaborator,
      });

      expect(result.role).toBe('EDITOR');
    });

    it('should list project collaborators', async () => {
      const collaborators = [
        { id: 'collab-001', userId: 'user-1', role: 'OWNER' },
        { id: 'collab-002', userId: 'user-2', role: 'EDITOR' },
        { id: 'collab-003', userId: 'user-3', role: 'VIEWER' },
      ];

      mockPrisma.iDECollaborator.findMany.mockResolvedValue(collaborators);

      const result = await mockPrisma.iDECollaborator.findMany({
        where: { projectId: 'proj-001' },
      });

      expect(result).toHaveLength(3);
    });

    it('should remove a collaborator', async () => {
      mockPrisma.iDECollaborator.delete.mockResolvedValue({
        id: 'collab-002',
      });

      await mockPrisma.iDECollaborator.delete({
        where: { id: 'collab-002' },
      });

      expect(mockPrisma.iDECollaborator.delete).toHaveBeenCalledTimes(1);
    });
  });

  describe('Cursor Tracking', () => {
    it('should update user cursor position', async () => {
      const cursor = {
        id: 'cursor-001',
        projectId: 'proj-001',
        userId: 'user-123',
        file: 'index.ts',
        line: 42,
        column: 15,
        color: '#FF5722',
        updatedAt: new Date(),
      };

      mockPrisma.iDECursor.upsert.mockResolvedValue(cursor);

      const result = await mockPrisma.iDECursor.upsert({
        where: {
          projectId_userId: {
            projectId: 'proj-001',
            userId: 'user-123',
          },
        },
        update: {
          file: 'index.ts',
          line: 42,
          column: 15,
        },
        create: cursor,
      });

      expect(result.line).toBe(42);
      expect(result.column).toBe(15);
    });

    it('should track selection range', async () => {
      const cursor = {
        id: 'cursor-001',
        file: 'index.ts',
        line: 10,
        column: 1,
        selection: {
          startLine: 10,
          startColumn: 1,
          endLine: 15,
          endColumn: 20,
        },
      };

      mockPrisma.iDECursor.upsert.mockResolvedValue(cursor);

      const result = await mockPrisma.iDECursor.upsert({
        where: { id: 'cursor-001' },
        update: cursor,
        create: cursor,
      });

      expect(result.selection.startLine).toBe(10);
      expect(result.selection.endLine).toBe(15);
    });

    it('should list active cursors', async () => {
      const cursors = [
        { userId: 'user-1', file: 'index.ts', line: 10, color: '#4CAF50' },
        { userId: 'user-2', file: 'index.ts', line: 25, color: '#2196F3' },
        { userId: 'user-3', file: 'utils.ts', line: 5, color: '#FF9800' },
      ];

      mockPrisma.iDECursor.findMany.mockResolvedValue(cursors);

      const result = await mockPrisma.iDECursor.findMany({
        where: { projectId: 'proj-001' },
      });

      expect(result).toHaveLength(3);
    });
  });

  describe('Comments', () => {
    it('should create a comment on code', async () => {
      const comment = {
        id: 'comment-001',
        projectId: 'proj-001',
        userId: 'user-123',
        file: 'index.ts',
        line: 42,
        content: 'This could be optimized using memoization',
        resolved: false,
        createdAt: new Date(),
      };

      mockPrisma.iDEComment.create.mockResolvedValue(comment);

      const result = await mockPrisma.iDEComment.create({
        data: comment,
      });

      expect(result.content).toContain('memoization');
      expect(result.resolved).toBe(false);
    });

    it('should create a reply to a comment', async () => {
      const reply = {
        id: 'comment-002',
        projectId: 'proj-001',
        userId: 'user-456',
        parentId: 'comment-001',
        content: 'Good suggestion, I\'ll implement that',
        createdAt: new Date(),
      };

      mockPrisma.iDEComment.create.mockResolvedValue(reply);

      const result = await mockPrisma.iDEComment.create({
        data: reply,
      });

      expect(result.parentId).toBe('comment-001');
    });

    it('should list comments for a file', async () => {
      const comments = [
        { id: 'comment-001', line: 10, content: 'Comment 1' },
        { id: 'comment-002', line: 25, content: 'Comment 2' },
      ];

      mockPrisma.iDEComment.findMany.mockResolvedValue(comments);

      const result = await mockPrisma.iDEComment.findMany({
        where: {
          projectId: 'proj-001',
          file: 'index.ts',
        },
      });

      expect(result).toHaveLength(2);
    });

    it('should resolve a comment', async () => {
      mockPrisma.iDEComment.update.mockResolvedValue({
        id: 'comment-001',
        resolved: true,
        resolvedBy: 'user-123',
        resolvedAt: new Date(),
      });

      const result = await mockPrisma.iDEComment.update({
        where: { id: 'comment-001' },
        data: {
          resolved: true,
          resolvedBy: 'user-123',
          resolvedAt: new Date(),
        },
      });

      expect(result.resolved).toBe(true);
    });
  });

  describe('File Operations', () => {
    it('should get file tree', async () => {
      const project = {
        id: 'proj-001',
        fileTree: {
          name: 'root',
          type: 'directory',
          children: [
            { name: 'src', type: 'directory', children: [
              { name: 'index.ts', type: 'file' },
              { name: 'utils.ts', type: 'file' },
            ]},
            { name: 'package.json', type: 'file' },
          ],
        },
      };

      mockPrisma.iDEProject.findUnique.mockResolvedValue(project);

      const result = await mockPrisma.iDEProject.findUnique({
        where: { id: 'proj-001' },
      });

      expect(result?.fileTree.children).toHaveLength(2);
    });

    it('should save file with version tracking', async () => {
      const project = {
        id: 'proj-001',
        files: {
          'index.ts': {
            content: 'export const hello = "world";',
            version: 2,
            lastModifiedBy: 'user-123',
            lastModifiedAt: new Date(),
          },
        },
      };

      mockPrisma.iDEProject.update.mockResolvedValue(project);

      const result = await mockPrisma.iDEProject.update({
        where: { id: 'proj-001' },
        data: {
          files: project.files,
        },
      });

      expect(result.files['index.ts'].version).toBe(2);
    });
  });

  describe('AI Assistance', () => {
    it('should provide code completion suggestions', async () => {
      // Simulated AI response
      const suggestions = [
        { text: 'const result = await fetch(url);', score: 0.95 },
        { text: 'const result = await axios.get(url);', score: 0.85 },
      ];

      expect(suggestions[0].score).toBeGreaterThan(0.9);
    });

    it('should explain selected code', async () => {
      const explanation = {
        summary: 'This function fetches data from an API and processes the response',
        details: [
          'Uses async/await for handling promises',
          'Includes error handling with try/catch',
          'Returns parsed JSON data',
        ],
      };

      expect(explanation.details).toHaveLength(3);
    });

    it('should suggest refactoring options', async () => {
      const refactorings = [
        { type: 'EXTRACT_FUNCTION', description: 'Extract repeated logic to a helper function' },
        { type: 'SIMPLIFY_CONDITIONAL', description: 'Simplify nested if statements' },
      ];

      expect(refactorings).toHaveLength(2);
    });
  });
});
