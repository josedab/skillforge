import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  visualBuilderService,
  GenerateCodeInputSchema,
  VisualSkillSchema,
} from '@skillforge/visual-builder-service';

type GenerateCodeOptions = z.infer<typeof GenerateCodeInputSchema>['options'];

export async function visualBuilderRoutes(app: FastifyInstance): Promise<void> {
  // ============================================================================
  // Visual Skill CRUD
  // ============================================================================

  // Save a visual skill definition
  app.post('/visual-skills', {
    schema: {
      description: 'Save a visual skill definition',
      tags: ['Visual Builder'],
      body: {
        type: 'object',
        properties: {
          skill: { type: 'object' },
        },
        required: ['skill'],
      },
    },
  }, async (request, reply) => {
    const { skill } = request.body as { skill: unknown };
    const userId = (request as { userId?: string }).userId || 'anonymous';
    
    const validatedSkill = VisualSkillSchema.parse(skill);
    const result = await visualBuilderService.saveVisualSkill({
      userId,
      skill: validatedSkill,
    });
    
    return reply.status(201).send(result);
  });

  // List visual skills for current user
  app.get('/visual-skills', {
    schema: {
      description: 'List visual skill definitions for the current user',
      tags: ['Visual Builder'],
    },
  }, async (request) => {
    const userId = (request as { userId?: string }).userId || 'anonymous';
    return visualBuilderService.listVisualSkills(userId);
  });

  // Get a visual skill definition
  app.get('/visual-skills/:id', {
    schema: {
      description: 'Get a visual skill definition',
      tags: ['Visual Builder'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const skill = await visualBuilderService.getVisualSkill(id);
    
    if (!skill) {
      return reply.status(404).send({ error: 'Visual skill not found' });
    }
    
    return skill;
  });

  // Delete a visual skill definition
  app.delete('/visual-skills/:id', {
    schema: {
      description: 'Delete a visual skill definition',
      tags: ['Visual Builder'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = (request as { userId?: string }).userId || 'anonymous';
    
    await visualBuilderService.deleteVisualSkill(id, userId);
    return reply.status(204).send();
  });

  // ============================================================================
  // Code Generation
  // ============================================================================

  // Generate code from visual skill
  app.post('/visual-skills/:id/generate', {
    schema: {
      description: 'Generate TypeScript code from a visual skill definition',
      tags: ['Visual Builder'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
      body: {
        type: 'object',
        properties: {
          options: {
            type: 'object',
            properties: {
              format: { type: 'string', enum: ['typescript', 'javascript'] },
              includeTests: { type: 'boolean' },
              includeTypes: { type: 'boolean' },
            },
          },
        },
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { options } = request.body as { options?: GenerateCodeOptions };
    
    const skill = await visualBuilderService.getVisualSkill(id);
    if (!skill) {
      return reply.status(404).send({ error: 'Visual skill not found' });
    }
    
    const result = await visualBuilderService.generateCode({
      skill,
      options,
    });
    
    return result;
  });

  // Generate code from inline skill definition (no save)
  app.post('/visual-skills/generate-preview', {
    schema: {
      description: 'Generate code preview from inline visual skill definition',
      tags: ['Visual Builder'],
      body: {
        type: 'object',
        properties: {
          skill: { type: 'object' },
          options: { type: 'object' },
        },
        required: ['skill'],
      },
    },
  }, async (request) => {
    const { skill, options } = request.body as { skill: unknown; options?: GenerateCodeOptions };
    
    const validatedSkill = VisualSkillSchema.parse(skill);
    const result = await visualBuilderService.generateCode({
      skill: validatedSkill,
      options,
    });
    
    return result;
  });

  // ============================================================================
  // Publishing
  // ============================================================================

  // Publish visual skill as a full skill package
  app.post('/visual-skills/:id/publish', {
    schema: {
      description: 'Publish a visual skill as a full skill package',
      tags: ['Visual Builder'],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const userId = (request as { userId?: string }).userId || 'anonymous';
    
    const result = await visualBuilderService.publishVisualSkill(id, userId);
    return reply.status(201).send(result);
  });
}
