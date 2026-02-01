import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { Errors } from '@skillforge/shared/errors';
import { registryService } from '@skillforge/registry-service';
import { publisherService } from '@skillforge/publisher-service';
import { storageService } from '@skillforge/storage-service';
import { authenticate, optionalAuth } from '../middleware/auth';

// Validation schemas
const skillNameSchema = z.string().regex(/^@[\w-]+\/[\w-]+$/, 'Invalid skill name format');

const listSkillsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  category: z.string().optional(),
  sort: z.enum(['downloads', 'rating', 'newest', 'name']).default('downloads'),
});

const createSkillBodySchema = z.object({
  name: skillNameSchema,
  description: z.string().min(10).max(500),
  longDescription: z.string().max(10000).optional(),
  category: z.enum([
    'INTEGRATIONS', 'ANALYSIS', 'CODE_GENERATION', 'DOCUMENTATION',
    'TESTING', 'DEVOPS', 'DATA', 'SECURITY', 'OTHER'
  ]),
  keywords: z.array(z.string()).max(10).default([]),
  repository: z.string().url().optional(),
  documentation: z.string().url().optional(),
  license: z.string().default('MIT'),
  isPrivate: z.boolean().default(false),
});

export async function skillRoutes(app: FastifyInstance): Promise<void> {
  // List skills
  app.get('/', {
    preHandler: optionalAuth,
    schema: {
      description: 'List all public skills',
      tags: ['Skills'],
      querystring: {
        type: 'object',
        properties: {
          page: { type: 'integer', default: 1 },
          limit: { type: 'integer', default: 20 },
          category: { type: 'string' },
          sort: { type: 'string', enum: ['downloads', 'rating', 'newest', 'name'] },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            skills: { type: 'array' },
            pagination: {
              type: 'object',
              properties: {
                page: { type: 'integer' },
                limit: { type: 'integer' },
                total: { type: 'integer' },
                totalPages: { type: 'integer' },
              },
            },
          },
        },
      },
    },
  }, async (request) => {
    const query = listSkillsQuerySchema.parse(request.query);
    
    const result = await registryService.listSkills({
      page: query.page,
      limit: query.limit,
      category: query.category as never,
      sort: query.sort,
      includePrivate: false,
    });

    return {
      skills: result.skills,
      pagination: result.pagination,
    };
  });

  // Get skill by name
  app.get('/:name', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get a skill by name',
      tags: ['Skills'],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };
    const decodedName = decodeURIComponent(name);
    
    // Validate name format
    const validatedName = skillNameSchema.safeParse(decodedName);
    if (!validatedName.success) {
      throw Errors.invalidInput('name', 'Invalid skill name format. Expected @namespace/package-name');
    }

    const skill = await registryService.getSkill(decodedName);
    if (!skill) {
      throw Errors.skillNotFound(decodedName);
    }

    return skill;
  });

  // Get skill versions
  app.get('/:name/versions', {
    preHandler: optionalAuth,
    schema: {
      description: 'Get all versions of a skill',
      tags: ['Skills'],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };
    const decodedName = decodeURIComponent(name);
    
    // Get skill with versions included
    const skill = await registryService.getSkill(decodedName);
    
    return {
      skill: decodedName,
      versions: skill.versions,
    };
  });

  // Create a new skill (authenticated)
  app.post('/', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new skill',
      tags: ['Skills'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      body: {
        type: 'object',
        required: ['name', 'description', 'category'],
        properties: {
          name: { type: 'string' },
          description: { type: 'string' },
          longDescription: { type: 'string' },
          category: { type: 'string' },
          keywords: { type: 'array', items: { type: 'string' } },
          repository: { type: 'string' },
          documentation: { type: 'string' },
          license: { type: 'string' },
          isPrivate: { type: 'boolean' },
        },
      },
    },
  }, async (request, reply) => {
    const body = createSkillBodySchema.parse(request.body);
    const user = request.user!;

    const skill = await registryService.createSkill(user.id, {
      name: body.name,
      description: body.description,
      longDescription: body.longDescription,
      category: body.category as never,
      keywords: body.keywords,
      repository: body.repository,
      documentation: body.documentation,
      license: body.license,
      isPrivate: body.isPrivate,
    });

    return reply.status(201).send({
      message: 'Skill created successfully',
      skill,
    });
  });

  // Publish a skill version
  app.post('/:name/publish', {
    preHandler: authenticate,
    schema: {
      description: 'Publish a new version of a skill',
      tags: ['Skills'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
      consumes: ['multipart/form-data'],
    },
  }, async (request, reply) => {
    const user = request.user!;
    const file = await (request as unknown as { file: () => Promise<{ toBuffer: () => Promise<Buffer> }> }).file();
    
    if (!file) {
      throw Errors.validation('Package file is required');
    }

    const packageBuffer = await file.toBuffer();
    
    const result = await publisherService.publish({
      packageBuffer,
      userId: user.id,
      changelog: (request.body as { changelog?: string })?.changelog,
    });

    return reply.status(201).send({
      message: 'Skill published successfully',
      ...result,
    });
  });

  // Download skill package
  app.get('/:name/:version/download', {
    preHandler: optionalAuth,
    schema: {
      description: 'Download a skill package',
      tags: ['Skills'],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          version: { type: 'string' },
        },
        required: ['name', 'version'],
      },
    },
  }, async (request) => {
    const { name, version } = request.params as { name: string; version: string };
    const decodedName = decodeURIComponent(name);
    
    // Get the download URL from storage
    const downloadUrl = await storageService.getPackageUrl(decodedName, version);
    
    return {
      name: decodedName,
      version,
      downloadUrl,
    };
  });

  // Deprecate a skill
  app.post('/:name/deprecate', {
    preHandler: authenticate,
    schema: {
      description: 'Mark a skill as deprecated',
      tags: ['Skills'],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
      body: {
        type: 'object',
        properties: {
          message: { type: 'string', maxLength: 1000 },
          alternative: { type: 'string', description: 'Name of alternative skill' },
        },
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };
    const { message, alternative } = request.body as { message?: string; alternative?: string };
    const decodedName = decodeURIComponent(name);
    const userId = request.user?.id;

    const skill = await registryService.getSkill(decodedName);
    
    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    if (skill.authorId !== userId) {
      throw Errors.forbidden('Only the skill author can deprecate it');
    }

    // Build deprecation message
    let deprecationMessage = message || 'This skill has been deprecated.';
    if (alternative) {
      deprecationMessage += ` Consider using ${alternative} instead.`;
    }

    const updated = await registryService.updateSkill(decodedName, {
      isDeprecated: true,
      deprecationMessage,
    });

    return {
      message: 'Skill deprecated successfully',
      skill: {
        name: updated.name,
        isDeprecated: updated.isDeprecated,
        deprecationMessage: updated.deprecationMessage,
      },
    };
  });

  // Undeprecate a skill
  app.post('/:name/undeprecate', {
    preHandler: authenticate,
    schema: {
      description: 'Remove deprecation from a skill',
      tags: ['Skills'],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };
    const decodedName = decodeURIComponent(name);
    const userId = request.user?.id;

    const skill = await registryService.getSkill(decodedName);
    
    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    if (skill.authorId !== userId) {
      throw Errors.forbidden('Only the skill author can undeprecate it');
    }

    const updated = await registryService.updateSkill(decodedName, {
      isDeprecated: false,
      deprecationMessage: null,
    });

    return {
      message: 'Skill undeprecated successfully',
      skill: {
        name: updated.name,
        isDeprecated: updated.isDeprecated,
      },
    };
  });

  // Deprecate a specific version
  app.post('/:name/versions/:version/deprecate', {
    preHandler: authenticate,
    schema: {
      description: 'Mark a specific version as deprecated',
      tags: ['Skills'],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          version: { type: 'string' },
        },
        required: ['name', 'version'],
      },
      body: {
        type: 'object',
        properties: {
          message: { type: 'string' },
          recommendedVersion: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { name, version } = request.params as { name: string; version: string };
    const { message, recommendedVersion } = request.body as { message?: string; recommendedVersion?: string };
    const decodedName = decodeURIComponent(name);
    const userId = request.user?.id;

    const skill = await registryService.getSkill(decodedName);
    
    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    if (skill.authorId !== userId) {
      throw Errors.forbidden('Only the skill author can deprecate versions');
    }

    const updated = await registryService.deprecateVersion(decodedName, version, {
      message,
      recommendedVersion,
    });

    return {
      message: 'Version deprecated successfully',
      version: updated,
    };
  });

  // Get migration path for deprecated skill
  app.get('/:name/migration-path', {
    schema: {
      description: 'Get migration suggestions for a deprecated skill',
      tags: ['Skills'],
      params: {
        type: 'object',
        properties: {
          name: { type: 'string' },
        },
        required: ['name'],
      },
    },
  }, async (request) => {
    const { name } = request.params as { name: string };
    const decodedName = decodeURIComponent(name);

    const skill = await registryService.getSkill(decodedName);
    
    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    // Parse alternative from deprecation message if present
    let suggestedAlternative: string | null = null;
    if (skill.deprecationMessage) {
      const match = skill.deprecationMessage.match(/Consider using (@[\w-]+\/[\w-]+) instead/);
      if (match) {
        suggestedAlternative = match[1];
      }
    }

    // Find similar skills in the same category
    const similarSkills = await registryService.findSimilarSkills(decodedName, 5);

    return {
      skill: {
        name: skill.name,
        isDeprecated: skill.isDeprecated,
        deprecationMessage: skill.deprecationMessage,
      },
      migration: {
        suggestedAlternative,
        similarSkills: similarSkills.map(s => ({
          name: s.name,
          description: s.description,
          downloadCount: s.downloadCount,
          avgRating: s.avgRating,
        })),
      },
    };
  });
}
