import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { skillPortabilityService } from '@skillforge/skill-portability';
import { authenticate } from '../middleware/auth';

const platformSchema = z.enum([
  'SKILLFORGE',
  'GITHUB_COPILOT',
  'OPENAI_GPT',
  'CLAUDE_MCP',
  'GEMINI',
  'LANGCHAIN',
  'SEMANTIC_KERNEL',
]);

const importSkillSchema = z.object({
  source: z.union([
    z.string(),
    z.object({ url: z.string().url() }),
    z.object({ fileContent: z.string(), fileName: z.string() }),
  ]),
  sourcePlatform: platformSchema.optional(),
  targetPlatform: platformSchema.default('SKILLFORGE'),
  options: z.object({
    preserveComments: z.boolean().optional(),
    includeExamples: z.boolean().optional(),
    strictMode: z.boolean().optional(),
  }).optional(),
});

const exportSkillSchema = z.object({
  skillId: z.string().uuid(),
  targetPlatforms: z.array(platformSchema).min(1).max(7),
  options: z.object({
    preserveComments: z.boolean().optional(),
    minify: z.boolean().optional(),
    includeExamples: z.boolean().optional(),
    strictMode: z.boolean().optional(),
  }).optional(),
});

const detectPlatformSchema = z.object({
  content: z.string().min(1).max(1000000),
});

const transpileSchema = z.object({
  usf: z.object({
    usfVersion: z.string(),
    id: z.string(),
    name: z.string(),
    version: z.string(),
    description: z.string(),
    sourcePlatform: platformSchema,
    sourceVersion: z.string(),
    tools: z.array(z.unknown()),
  }).passthrough(),
  targetPlatform: platformSchema,
  options: z.object({
    preserveComments: z.boolean().optional(),
    minify: z.boolean().optional(),
    includeExamples: z.boolean().optional(),
    strictMode: z.boolean().optional(),
  }).optional(),
});

const compatibilitySchema = z.object({
  sourcePlatform: platformSchema,
  targetPlatform: platformSchema,
});

export async function skillPortabilityRoutes(app: FastifyInstance): Promise<void> {
  // ============================================================================
  // Import Operations
  // ============================================================================

  // Import a skill from another platform
  app.post('/import', {
    preHandler: authenticate,
    schema: {
      description: 'Import a skill from another platform',
      tags: ['Skill Portability'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request, reply) => {
    const body = importSkillSchema.parse(request.body);
    const userId = request.user!.id;

    const result = await skillPortabilityService.importSkill(body, userId);

    if (!result.success) {
      return reply.status(400).send({
        success: false,
        errors: result.errors,
        warnings: result.warnings,
      });
    }

    return reply.status(201).send(result);
  });

  // Detect platform of content
  app.post('/detect-platform', {
    schema: {
      description: 'Detect the platform format of skill content',
      tags: ['Skill Portability'],
    },
  }, async (request) => {
    const { content } = detectPlatformSchema.parse(request.body);

    return skillPortabilityService.detectPlatform(content);
  });

  // ============================================================================
  // Export Operations
  // ============================================================================

  // Export a skill to multiple platforms
  app.post('/export', {
    preHandler: authenticate,
    schema: {
      description: 'Export a skill to multiple platforms',
      tags: ['Skill Portability'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  }, async (request) => {
    const body = exportSkillSchema.parse(request.body);
    const userId = request.user!.id;

    return skillPortabilityService.exportSkill(body, userId);
  });

  // Export a skill to a specific platform
  app.get('/skills/:skillId/export/:platform', {
    preHandler: authenticate,
    schema: {
      description: 'Export a skill to a specific platform format',
      tags: ['Skill Portability'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      params: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
          platform: { type: 'string' },
        },
        required: ['skillId', 'platform'],
      },
    },
  }, async (request, reply) => {
    const { skillId, platform } = request.params as { skillId: string; platform: string };
    const userId = request.user!.id;

    const validatedPlatform = platformSchema.parse(platform);

    const result = await skillPortabilityService.exportSkill(
      { skillId, targetPlatforms: [validatedPlatform] },
      userId
    );

    const platformResult = result.exports[validatedPlatform];

    if (!platformResult.success) {
      return reply.status(400).send({
        success: false,
        errors: platformResult.warnings.filter(w => w.severity === 'error'),
        warnings: platformResult.warnings.filter(w => w.severity !== 'error'),
      });
    }

    return {
      platform: validatedPlatform,
      output: platformResult.output,
      outputFormat: platformResult.outputFormat,
      metadata: platformResult.metadata,
    };
  });

  // ============================================================================
  // Transpilation
  // ============================================================================

  // Transpile USF to target platform
  app.post('/transpile', {
    schema: {
      description: 'Transpile a Universal Skill Format (USF) skill to a target platform',
      tags: ['Skill Portability'],
    },
  }, async (request, reply) => {
    const { usf, targetPlatform, options } = transpileSchema.parse(request.body);

    const result = await skillPortabilityService.transpile(usf as any, {
      targetPlatform,
      ...options,
    });

    if (!result.success) {
      return reply.status(400).send({
        success: false,
        errors: result.warnings.filter(w => w.severity === 'error'),
        warnings: result.warnings.filter(w => w.severity !== 'error'),
      });
    }

    return result;
  });

  // ============================================================================
  // Compatibility
  // ============================================================================

  // Check compatibility between platforms
  app.get('/compatibility', {
    schema: {
      description: 'Check compatibility between source and target platforms',
      tags: ['Skill Portability'],
      querystring: {
        type: 'object',
        properties: {
          source: { type: 'string' },
          target: { type: 'string' },
        },
        required: ['source', 'target'],
      },
    },
  }, async (request) => {
    const { source, target } = request.query as { source: string; target: string };

    const sourcePlatform = platformSchema.parse(source);
    const targetPlatform = platformSchema.parse(target);

    return skillPortabilityService.checkCompatibility(sourcePlatform, targetPlatform);
  });

  // Get all supported platforms
  app.get('/platforms', {
    schema: {
      description: 'Get list of supported platforms for skill portability',
      tags: ['Skill Portability'],
    },
  }, async () => {
    const platforms = skillPortabilityService.getSupportedPlatforms();

    return {
      platforms: platforms.map(platform => ({
        id: platform,
        name: getPlatformDisplayName(platform),
        description: getPlatformDescription(platform),
      })),
    };
  });

  // Get compatibility matrix
  app.get('/compatibility-matrix', {
    schema: {
      description: 'Get full compatibility matrix between all platforms',
      tags: ['Skill Portability'],
    },
  }, async () => {
    const platforms = skillPortabilityService.getSupportedPlatforms();
    const matrix: Record<string, Record<string, number>> = {};

    for (const source of platforms) {
      matrix[source] = {};
      for (const target of platforms) {
        if (source === target) {
          matrix[source][target] = 100;
        } else {
          const compatibility = skillPortabilityService.checkCompatibility(source, target);
          matrix[source][target] = compatibility.overallCompatibility;
        }
      }
    }

    return { matrix };
  });
}

function getPlatformDisplayName(platform: string): string {
  const names: Record<string, string> = {
    SKILLFORGE: 'SkillForge',
    GITHUB_COPILOT: 'GitHub Copilot',
    OPENAI_GPT: 'OpenAI GPT',
    CLAUDE_MCP: 'Claude MCP',
    GEMINI: 'Google Gemini',
    LANGCHAIN: 'LangChain',
    SEMANTIC_KERNEL: 'Semantic Kernel',
  };
  return names[platform] || platform;
}

function getPlatformDescription(platform: string): string {
  const descriptions: Record<string, string> = {
    SKILLFORGE: 'Native SkillForge format with full feature support',
    GITHUB_COPILOT: 'GitHub Copilot Extensions using function calling',
    OPENAI_GPT: 'OpenAI GPT Actions and function calling format',
    CLAUDE_MCP: 'Claude Model Context Protocol (MCP) for tool integration',
    GEMINI: 'Google Gemini function declarations',
    LANGCHAIN: 'LangChain Tools for Python/JS applications',
    SEMANTIC_KERNEL: 'Microsoft Semantic Kernel plugins for .NET',
  };
  return descriptions[platform] || '';
}
