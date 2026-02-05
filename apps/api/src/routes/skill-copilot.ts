import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { skillCopilotService } from '@skillforge/skill-copilot';
import { authenticate, optionalAuth } from '../middleware/auth';

const startConversationSchema = z.object({
  title: z.string().max(200).optional(),
  initialMessage: z.string().max(2000).optional(),
});

const sendMessageSchema = z.object({
  message: z.string().min(1).max(5000),
});

const generateCodeSchema = z.object({
  type: z.enum(['FULL_SKILL', 'TOOL', 'MANIFEST', 'TESTS', 'DOCUMENTATION']),
  instructions: z.string().max(2000).optional(),
});

const refineCodeSchema = z.object({
  currentCode: z.string(),
  feedback: z.string().min(1).max(2000),
});

const createFromTemplateSchema = z.object({
  templateId: z.string(),
  customizations: z.object({
    name: z.string().optional(),
    description: z.string().optional(),
    variables: z.record(z.unknown()).optional(),
  }).optional(),
});

export async function skillCopilotRoutes(app: FastifyInstance): Promise<void> {
  // ============================================================================
  // Conversations
  // ============================================================================

  // Start a new conversation
  app.post('/conversations', {
    preHandler: authenticate,
    schema: {
      description: 'Start a new skill copilot conversation',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = startConversationSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await skillCopilotService.startConversation({
      userId,
      title: body.title,
      initialMessage: body.initialMessage,
    });

    return reply.status(201).send(result);
  });

  // List conversations
  app.get('/conversations', {
    preHandler: authenticate,
    schema: {
      description: 'List skill copilot conversations',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
        },
      },
    },
  }, async (request) => {
    const { page, limit } = request.query as { page?: number; limit?: number };
    const userId = request.user!.id;

    return skillCopilotService.listConversations(userId, { page, limit });
  });

  // Get a conversation
  app.get('/conversations/:conversationId', {
    preHandler: authenticate,
    schema: {
      description: 'Get a skill copilot conversation',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
        },
        required: ['conversationId'],
      },
    },
  }, async (request) => {
    const { conversationId } = request.params as { conversationId: string };
    const userId = request.user!.id;

    return skillCopilotService.getConversation(conversationId, userId);
  });

  // Delete a conversation
  app.delete('/conversations/:conversationId', {
    preHandler: authenticate,
    schema: {
      description: 'Delete a skill copilot conversation',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
        },
        required: ['conversationId'],
      },
    },
  }, async (request, reply) => {
    const { conversationId } = request.params as { conversationId: string };
    const userId = request.user!.id;

    await skillCopilotService.deleteConversation(conversationId, userId);

    return reply.status(204).send();
  });

  // ============================================================================
  // Messages
  // ============================================================================

  // Send a message
  app.post('/conversations/:conversationId/messages', {
    preHandler: authenticate,
    schema: {
      description: 'Send a message in a skill copilot conversation',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
        },
        required: ['conversationId'],
      },
    },
  }, async (request) => {
    const { conversationId } = request.params as { conversationId: string };
    const body = sendMessageSchema.parse(request.body);
    const userId = request.user!.id;

    return skillCopilotService.sendMessage({
      conversationId,
      userId,
      message: body.message,
    });
  });

  // ============================================================================
  // Suggestions
  // ============================================================================

  // Get suggestions
  app.get('/conversations/:conversationId/suggestions', {
    preHandler: authenticate,
    schema: {
      description: 'Get suggestions for the current conversation state',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
        },
        required: ['conversationId'],
      },
      querystring: {
        type: 'object',
        properties: {
          context: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { conversationId } = request.params as { conversationId: string };
    const { context } = request.query as { context?: string };
    const userId = request.user!.id;

    return skillCopilotService.getSuggestions({
      conversationId,
      userId,
      context,
    });
  });

  // Apply a suggestion
  app.post('/conversations/:conversationId/suggestions/:suggestionId/apply', {
    preHandler: authenticate,
    schema: {
      description: 'Apply a suggestion in the conversation',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
          suggestionId: { type: 'string' },
        },
        required: ['conversationId', 'suggestionId'],
      },
    },
  }, async (request) => {
    const { conversationId, suggestionId } = request.params as { conversationId: string; suggestionId: string };
    const userId = request.user!.id;

    return skillCopilotService.applySuggestion(conversationId, userId, suggestionId);
  });

  // ============================================================================
  // Code Generation
  // ============================================================================

  // Generate code
  app.post('/conversations/:conversationId/generate', {
    preHandler: authenticate,
    schema: {
      description: 'Generate code for the skill being built',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
        },
        required: ['conversationId'],
      },
    },
  }, async (request) => {
    const { conversationId } = request.params as { conversationId: string };
    const body = generateCodeSchema.parse(request.body);
    const userId = request.user!.id;

    return skillCopilotService.generateCode({
      conversationId,
      userId,
      type: body.type,
      instructions: body.instructions,
    });
  });

  // Refine code
  app.post('/conversations/:conversationId/refine', {
    preHandler: authenticate,
    schema: {
      description: 'Refine generated code based on feedback',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          conversationId: { type: 'string' },
        },
        required: ['conversationId'],
      },
    },
  }, async (request) => {
    const { conversationId } = request.params as { conversationId: string };
    const body = refineCodeSchema.parse(request.body);
    const userId = request.user!.id;

    return skillCopilotService.refineCode({
      conversationId,
      userId,
      currentCode: body.currentCode,
      feedback: body.feedback,
    });
  });

  // ============================================================================
  // Templates
  // ============================================================================

  // List templates
  app.get('/templates', {
    schema: {
      description: 'List available skill templates',
      tags: ['Skill Copilot'],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
          category: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { page, limit, category } = request.query as {
      page?: number;
      limit?: number;
      category?: string;
    };

    return skillCopilotService.listTemplates({ page, limit, category });
  });

  // Create from template
  app.post('/from-template', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new skill from a template',
      tags: ['Skill Copilot'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = createFromTemplateSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await skillCopilotService.createFromTemplate({
      userId,
      templateId: body.templateId,
      customizations: body.customizations,
    });

    return reply.status(201).send(result);
  });
}
