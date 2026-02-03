import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { ideService } from '@skillforge/ide';
import { authenticate } from '../middleware/auth';

// Validation schemas
const createProjectSchema = z.object({
  skillId: z.string(),
  name: z.string().min(1).max(200),
  settings: z.object({
    theme: z.enum(['DARK', 'LIGHT', 'SYSTEM']).default('SYSTEM'),
    fontSize: z.number().int().min(8).max(32).default(14),
    tabSize: z.number().int().min(1).max(8).default(2),
    minimap: z.boolean().default(true),
    wordWrap: z.boolean().default(true),
    formatOnSave: z.boolean().default(true),
    autoComplete: z.boolean().default(true),
    linting: z.boolean().default(true),
    gitIntegration: z.boolean().default(true),
  }).partial().optional(),
});

const updateProjectSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  settings: z.record(z.unknown()).optional(),
});

const addCollaboratorSchema = z.object({
  userId: z.string(),
  role: z.enum(['OWNER', 'EDITOR', 'VIEWER']).default('VIEWER'),
});

const updateCursorSchema = z.object({
  projectId: z.string(),
  file: z.string(),
  line: z.number().int().min(1),
  column: z.number().int().min(1),
  selection: z.object({
    startLine: z.number().int().min(1),
    startColumn: z.number().int().min(1),
    endLine: z.number().int().min(1),
    endColumn: z.number().int().min(1),
  }).optional(),
});

const saveFileSchema = z.object({
  file: z.string(),
  content: z.string(),
  version: z.number().int().optional(),
});

const createCommentSchema = z.object({
  file: z.string(),
  line: z.number().int().min(1),
  content: z.string().min(1).max(2000),
  parentId: z.string().optional(),
});

const updateCommentSchema = z.object({
  content: z.string().min(1).max(2000),
});

const executeCommandSchema = z.object({
  command: z.string(),
  args: z.array(z.string()).optional(),
  cwd: z.string().optional(),
});

export async function ideRoutes(app: FastifyInstance): Promise<void> {
  // Create project
  app.post('/projects', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new IDE project',
      tags: ['IDE'],
    },
  }, async (request, reply) => {
    const body = createProjectSchema.parse(request.body);

    const project = await ideService.createProject({
      ...body,
      ownerId: request.user!.id,
    });

    reply.code(201);
    return project;
  });

  // List projects
  app.get('/projects', {
    preHandler: authenticate,
    schema: {
      description: 'List IDE projects for the current user',
      tags: ['IDE'],
    },
  }, async (request) => {
    const query = z.object({
      skillId: z.string().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(request.query);

    return ideService.listProjects(request.user!.id, query);
  });

  // Get project
  app.get('/projects/:projectId', {
    preHandler: authenticate,
    schema: {
      description: 'Get IDE project details',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };

    return ideService.getProject(projectId, request.user!.id);
  });

  // Update project
  app.patch('/projects/:projectId', {
    preHandler: authenticate,
    schema: {
      description: 'Update IDE project',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };
    const body = updateProjectSchema.parse(request.body);

    return ideService.updateProject(projectId, request.user!.id, body);
  });

  // Delete project
  app.delete('/projects/:projectId', {
    preHandler: authenticate,
    schema: {
      description: 'Delete IDE project',
      tags: ['IDE'],
    },
  }, async (request, reply) => {
    const { projectId } = request.params as { projectId: string };

    await ideService.deleteProject(projectId, request.user!.id);
    reply.code(204);
  });

  // Add collaborator
  app.post('/projects/:projectId/collaborators', {
    preHandler: authenticate,
    schema: {
      description: 'Add a collaborator to the project',
      tags: ['IDE'],
    },
  }, async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const body = addCollaboratorSchema.parse(request.body);

    const collaborator = await ideService.addCollaborator(projectId, request.user!.id, body);

    reply.code(201);
    return collaborator;
  });

  // List collaborators
  app.get('/projects/:projectId/collaborators', {
    preHandler: authenticate,
    schema: {
      description: 'List project collaborators',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };

    return ideService.listCollaborators(projectId, request.user!.id);
  });

  // Remove collaborator
  app.delete('/projects/:projectId/collaborators/:userId', {
    preHandler: authenticate,
    schema: {
      description: 'Remove a collaborator from the project',
      tags: ['IDE'],
    },
  }, async (request, reply) => {
    const { projectId, userId } = request.params as { projectId: string; userId: string };

    await ideService.removeCollaborator(projectId, request.user!.id, userId);
    reply.code(204);
  });

  // Update cursor position
  app.post('/projects/:projectId/cursor', {
    preHandler: authenticate,
    schema: {
      description: 'Update cursor position for collaboration',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };
    const body = updateCursorSchema.omit({ projectId: true }).parse(request.body);

    return ideService.updateCursor({
      projectId,
      userId: request.user!.id,
      ...body,
    });
  });

  // Get active cursors
  app.get('/projects/:projectId/cursors', {
    preHandler: authenticate,
    schema: {
      description: 'Get active cursors in the project',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };

    return ideService.getActiveCursors(projectId, request.user!.id);
  });

  // Save file
  app.post('/projects/:projectId/files', {
    preHandler: authenticate,
    schema: {
      description: 'Save a file in the project',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };
    const body = saveFileSchema.parse(request.body);

    return ideService.saveFile(projectId, request.user!.id, body);
  });

  // Get file content
  app.get('/projects/:projectId/files/*', {
    preHandler: authenticate,
    schema: {
      description: 'Get file content',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId, '*': filePath } = request.params as { projectId: string; '*': string };

    return ideService.getFile(projectId, request.user!.id, filePath);
  });

  // List files
  app.get('/projects/:projectId/tree', {
    preHandler: authenticate,
    schema: {
      description: 'Get file tree for the project',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };

    return ideService.getFileTree(projectId, request.user!.id);
  });

  // Create comment
  app.post('/projects/:projectId/comments', {
    preHandler: authenticate,
    schema: {
      description: 'Create a comment on code',
      tags: ['IDE'],
    },
  }, async (request, reply) => {
    const { projectId } = request.params as { projectId: string };
    const body = createCommentSchema.parse(request.body);

    const comment = await ideService.createComment(projectId, request.user!.id, body);

    reply.code(201);
    return comment;
  });

  // List comments
  app.get('/projects/:projectId/comments', {
    preHandler: authenticate,
    schema: {
      description: 'List comments in the project',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };
    const query = z.object({
      file: z.string().optional(),
      resolved: z.coerce.boolean().optional(),
    }).parse(request.query);

    return ideService.listComments(projectId, request.user!.id, query);
  });

  // Update comment
  app.patch('/projects/:projectId/comments/:commentId', {
    preHandler: authenticate,
    schema: {
      description: 'Update a comment',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId, commentId } = request.params as { projectId: string; commentId: string };
    const body = updateCommentSchema.parse(request.body);

    return ideService.updateComment(projectId, commentId, request.user!.id, body);
  });

  // Delete comment
  app.delete('/projects/:projectId/comments/:commentId', {
    preHandler: authenticate,
    schema: {
      description: 'Delete a comment',
      tags: ['IDE'],
    },
  }, async (request, reply) => {
    const { projectId, commentId } = request.params as { projectId: string; commentId: string };

    await ideService.deleteComment(projectId, commentId, request.user!.id);
    reply.code(204);
  });

  // Resolve comment
  app.post('/projects/:projectId/comments/:commentId/resolve', {
    preHandler: authenticate,
    schema: {
      description: 'Resolve a comment thread',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId, commentId } = request.params as { projectId: string; commentId: string };

    return ideService.resolveComment(projectId, commentId, request.user!.id);
  });

  // Execute command
  app.post('/projects/:projectId/terminal', {
    preHandler: authenticate,
    schema: {
      description: 'Execute a terminal command',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };
    const body = executeCommandSchema.parse(request.body);

    return ideService.executeCommand(projectId, request.user!.id, body);
  });

  // Get AI suggestions
  app.post('/projects/:projectId/ai-assist', {
    preHandler: authenticate,
    schema: {
      description: 'Get AI coding assistance',
      tags: ['IDE'],
    },
  }, async (request) => {
    const { projectId } = request.params as { projectId: string };
    const body = z.object({
      file: z.string(),
      line: z.number().int().min(1),
      prompt: z.string().optional(),
      type: z.enum(['COMPLETE', 'EXPLAIN', 'REFACTOR', 'DEBUG', 'DOCUMENT']).default('COMPLETE'),
    }).parse(request.body);

    return ideService.getAIAssist(projectId, request.user!.id, body);
  });
}
