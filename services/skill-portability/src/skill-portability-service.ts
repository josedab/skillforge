import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import {
  Platform,
  USFSkill,
  TranspilationOptions,
  TranspilationResult,
  ImportRequest,
  ExportRequest,
  ExportResult,
  PlatformCompatibility,
  FeatureCompatibility,
} from './types';
import { platformDetector } from './platform-detector';
import { usfConverter } from './usf-converter';
import {
  openaiTranspiler,
  claudeMCPTranspiler,
  geminiTranspiler,
  githubCopilotTranspiler,
  langchainTranspiler,
  semanticKernelTranspiler,
  BaseTranspiler,
} from './transpilers';

const logger = createChildLogger('skill-portability-service');

/**
 * Service for cross-platform skill portability
 */
export class SkillPortabilityService {
  private transpilers: Map<Platform, BaseTranspiler>;

  constructor() {
    this.transpilers = new Map([
      ['OPENAI_GPT', openaiTranspiler],
      ['CLAUDE_MCP', claudeMCPTranspiler],
      ['GEMINI', geminiTranspiler],
      ['GITHUB_COPILOT', githubCopilotTranspiler],
      ['LANGCHAIN', langchainTranspiler],
      ['SEMANTIC_KERNEL', semanticKernelTranspiler],
    ]);
  }

  // ============================================================================
  // Import Operations
  // ============================================================================

  /**
   * Import a skill from another platform
   */
  async importSkill(request: ImportRequest, userId: string): Promise<{
    success: boolean;
    skillId?: string;
    usf?: USFSkill;
    errors: string[];
    warnings: string[];
  }> {
    logger.info({ userId, sourcePlatform: request.sourcePlatform }, 'Importing skill');

    try {
      // Get content
      const content = await this.resolveContent(request.source);

      // Convert to USF
      const conversionResult = usfConverter.convert(content, request.sourcePlatform);

      if (!conversionResult.success || !conversionResult.skill) {
        return {
          success: false,
          errors: conversionResult.errors,
          warnings: conversionResult.warnings,
        };
      }

      // If target is SKILLFORGE, create the skill in database
      if (request.targetPlatform === 'SKILLFORGE') {
        const skill = await this.createSkillFromUSF(conversionResult.skill, userId);

        return {
          success: true,
          skillId: skill.id,
          usf: conversionResult.skill,
          errors: [],
          warnings: conversionResult.warnings,
        };
      }

      // Otherwise, transpile to target platform
      const transpileResult = await this.transpile(
        conversionResult.skill,
        { targetPlatform: request.targetPlatform, ...request.options }
      );

      return {
        success: transpileResult.success,
        usf: conversionResult.skill,
        errors: transpileResult.warnings.filter(w => w.severity === 'error').map(w => w.message),
        warnings: [
          ...conversionResult.warnings,
          ...transpileResult.warnings.filter(w => w.severity !== 'error').map(w => w.message),
        ],
      };
    } catch (error) {
      logger.error({ error }, 'Import failed');
      return {
        success: false,
        errors: [`Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`],
        warnings: [],
      };
    }
  }

  /**
   * Detect the platform of provided content
   */
  detectPlatform(content: string): {
    platform: Platform | null;
    confidence: number;
    indicators: string[];
  } {
    const result = platformDetector.detect(content);

    if (!result) {
      return { platform: null, confidence: 0, indicators: [] };
    }

    return {
      platform: result.platform,
      confidence: result.confidence,
      indicators: result.indicators,
    };
  }

  // ============================================================================
  // Export Operations
  // ============================================================================

  /**
   * Export a skill to multiple platforms
   */
  async exportSkill(request: ExportRequest, userId: string): Promise<ExportResult> {
    logger.info(
      { skillId: request.skillId, platforms: request.targetPlatforms },
      'Exporting skill'
    );

    // Get skill from database
    const skill = await prisma.skill.findFirst({
      where: {
        id: request.skillId,
        OR: [
          { creatorId: userId },
          { visibility: 'PUBLIC' },
        ],
      },
      include: {
        versions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!skill) {
      throw new Error('Skill not found or access denied');
    }

    // Convert to USF
    const usf = this.skillToUSF(skill);

    // Transpile to each target platform
    const exports: Record<string, TranspilationResult> = {};

    for (const platform of request.targetPlatforms) {
      if (platform === 'SKILLFORGE') {
        // No transpilation needed for native format
        exports[platform] = {
          success: true,
          output: usf,
          outputFormat: 'json',
          warnings: [],
          metadata: {
            sourcePlatform: 'SKILLFORGE',
            targetPlatform: 'SKILLFORGE',
            transpilationTime: 0,
            toolsTranspiled: usf.tools.length,
            toolsSkipped: 0,
            featuresLost: [],
          },
        };
      } else {
        exports[platform] = await this.transpile(usf, {
          targetPlatform: platform,
          ...request.options,
        });
      }
    }

    // Record export analytics
    await this.recordExportAnalytics(skill.id, request.targetPlatforms);

    return {
      skillId: skill.id,
      exports: exports as Record<Platform, TranspilationResult>,
    };
  }

  /**
   * Transpile a USF skill to a target platform
   */
  async transpile(
    skill: USFSkill,
    options: TranspilationOptions
  ): Promise<TranspilationResult> {
    const transpiler = this.transpilers.get(options.targetPlatform);

    if (!transpiler) {
      return {
        success: false,
        output: null,
        outputFormat: 'json',
        warnings: [{
          code: 'UNSUPPORTED_PLATFORM',
          message: `No transpiler available for platform: ${options.targetPlatform}`,
          severity: 'error',
        }],
        metadata: {
          sourcePlatform: skill.sourcePlatform,
          targetPlatform: options.targetPlatform,
          transpilationTime: 0,
          toolsTranspiled: 0,
          toolsSkipped: skill.tools.length,
          featuresLost: [],
        },
      };
    }

    return transpiler.transpile(skill, options);
  }

  // ============================================================================
  // Compatibility Checking
  // ============================================================================

  /**
   * Check compatibility between platforms
   */
  checkCompatibility(
    sourcePlatform: Platform,
    targetPlatform: Platform
  ): PlatformCompatibility {
    const features = this.getFeatureCompatibility(sourcePlatform, targetPlatform);

    const supportedCount = features.filter(f => f.supported).length;
    const overallCompatibility = Math.round((supportedCount / features.length) * 100);

    const warnings: string[] = [];
    const recommendations: string[] = [];

    for (const feature of features) {
      if (!feature.supported) {
        if (feature.workaround) {
          warnings.push(`${feature.feature}: ${feature.workaround}`);
        } else {
          warnings.push(`${feature.feature} is not supported`);
        }

        if (feature.alternatives && feature.alternatives.length > 0) {
          recommendations.push(
            `Consider using ${feature.alternatives.join(' or ')} instead of ${feature.feature}`
          );
        }
      }
    }

    return {
      sourcePlatform,
      targetPlatform,
      overallCompatibility,
      features,
      warnings,
      recommendations,
    };
  }

  /**
   * Get list of supported platforms
   */
  getSupportedPlatforms(): Platform[] {
    return [
      'SKILLFORGE',
      'GITHUB_COPILOT',
      'OPENAI_GPT',
      'CLAUDE_MCP',
      'GEMINI',
      'LANGCHAIN',
      'SEMANTIC_KERNEL',
    ];
  }

  // ============================================================================
  // Private Methods
  // ============================================================================

  private async resolveContent(source: ImportRequest['source']): Promise<string> {
    if (typeof source === 'string') {
      return source;
    }

    if ('url' in source) {
      const response = await fetch(source.url);
      if (!response.ok) {
        throw new Error(`Failed to fetch from URL: ${response.statusText}`);
      }
      return response.text();
    }

    if ('fileContent' in source) {
      return source.fileContent;
    }

    throw new Error('Invalid source format');
  }

  private async createSkillFromUSF(usf: USFSkill, userId: string): Promise<{ id: string }> {
    const skill = await prisma.skill.create({
      data: {
        name: usf.name,
        description: usf.description,
        creatorId: userId,
        visibility: 'PRIVATE',
        status: 'DRAFT',
        metadata: {
          importedFrom: usf.sourcePlatform,
          usfVersion: usf.usfVersion,
          originalId: usf.id,
        },
      },
    });

    // Create version with tool definitions
    await prisma.skillVersion.create({
      data: {
        skillId: skill.id,
        version: usf.version,
        manifest: JSON.stringify({
          tools: usf.tools,
          authentication: usf.authentication,
          runtime: usf.runtime,
          envVars: usf.envVars,
        }),
        changelog: `Imported from ${usf.sourcePlatform}`,
        status: 'DRAFT',
      },
    });

    logger.info({ skillId: skill.id, name: usf.name }, 'Created skill from USF');

    return { id: skill.id };
  }

  private skillToUSF(skill: Record<string, unknown>): USFSkill {
    const version = (skill.versions as Array<Record<string, unknown>>)?.[0];
    const manifest = version?.manifest
      ? (typeof version.manifest === 'string' ? JSON.parse(version.manifest) : version.manifest)
      : {};

    return {
      usfVersion: '1.0.0',
      id: skill.id as string,
      name: skill.name as string,
      version: (version?.version as string) || '1.0.0',
      description: (skill.description as string) || '',
      sourcePlatform: 'SKILLFORGE',
      sourceVersion: (version?.version as string) || '1.0.0',
      tools: manifest.tools || [],
      authentication: manifest.authentication,
      runtime: manifest.runtime,
      envVars: manifest.envVars,
      keywords: (skill.tags as string[]) || [],
    };
  }

  private getFeatureCompatibility(
    source: Platform,
    target: Platform
  ): FeatureCompatibility[] {
    // Define common features and their compatibility across platforms
    const featureMatrix: Record<string, Record<Platform, boolean | string>> = {
      'Tool definitions': {
        SKILLFORGE: true,
        GITHUB_COPILOT: true,
        OPENAI_GPT: true,
        CLAUDE_MCP: true,
        GEMINI: true,
        LANGCHAIN: true,
        SEMANTIC_KERNEL: true,
      },
      'Complex parameter types': {
        SKILLFORGE: true,
        GITHUB_COPILOT: true,
        OPENAI_GPT: true,
        CLAUDE_MCP: true,
        GEMINI: 'Limited to basic types',
        LANGCHAIN: true,
        SEMANTIC_KERNEL: 'Uses .NET types',
      },
      'Nested objects': {
        SKILLFORGE: true,
        GITHUB_COPILOT: true,
        OPENAI_GPT: true,
        CLAUDE_MCP: true,
        GEMINI: true,
        LANGCHAIN: true,
        SEMANTIC_KERNEL: true,
      },
      'Array parameters': {
        SKILLFORGE: true,
        GITHUB_COPILOT: true,
        OPENAI_GPT: true,
        CLAUDE_MCP: true,
        GEMINI: true,
        LANGCHAIN: true,
        SEMANTIC_KERNEL: true,
      },
      'Enum constraints': {
        SKILLFORGE: true,
        GITHUB_COPILOT: true,
        OPENAI_GPT: true,
        CLAUDE_MCP: true,
        GEMINI: 'String enums only',
        LANGCHAIN: true,
        SEMANTIC_KERNEL: true,
      },
      'Default values': {
        SKILLFORGE: true,
        GITHUB_COPILOT: true,
        OPENAI_GPT: true,
        CLAUDE_MCP: true,
        GEMINI: false,
        LANGCHAIN: true,
        SEMANTIC_KERNEL: true,
      },
      'Tool examples': {
        SKILLFORGE: true,
        GITHUB_COPILOT: false,
        OPENAI_GPT: false,
        CLAUDE_MCP: false,
        GEMINI: false,
        LANGCHAIN: false,
        SEMANTIC_KERNEL: false,
      },
      'Tool tags/categories': {
        SKILLFORGE: true,
        GITHUB_COPILOT: false,
        OPENAI_GPT: false,
        CLAUDE_MCP: false,
        GEMINI: false,
        LANGCHAIN: false,
        SEMANTIC_KERNEL: false,
      },
      'Deprecation markers': {
        SKILLFORGE: true,
        GITHUB_COPILOT: false,
        OPENAI_GPT: false,
        CLAUDE_MCP: false,
        GEMINI: false,
        LANGCHAIN: false,
        SEMANTIC_KERNEL: false,
      },
      'OAuth2 authentication': {
        SKILLFORGE: true,
        GITHUB_COPILOT: true,
        OPENAI_GPT: true,
        CLAUDE_MCP: 'Via server config',
        GEMINI: true,
        LANGCHAIN: true,
        SEMANTIC_KERNEL: true,
      },
      'Rate limiting config': {
        SKILLFORGE: true,
        GITHUB_COPILOT: false,
        OPENAI_GPT: false,
        CLAUDE_MCP: false,
        GEMINI: false,
        LANGCHAIN: false,
        SEMANTIC_KERNEL: false,
      },
    };

    const features: FeatureCompatibility[] = [];

    for (const [feature, compatibility] of Object.entries(featureMatrix)) {
      const sourceSupport = compatibility[source];
      const targetSupport = compatibility[target];

      const supported = sourceSupport === true && targetSupport === true;

      let workaround: string | undefined;
      if (typeof targetSupport === 'string') {
        workaround = targetSupport;
      }

      features.push({
        feature,
        supported,
        workaround,
      });
    }

    return features;
  }

  private async recordExportAnalytics(
    skillId: string,
    platforms: Platform[]
  ): Promise<void> {
    try {
      for (const platform of platforms) {
        await prisma.skillAnalytics.upsert({
          where: {
            skillId_date: {
              skillId,
              date: new Date().toISOString().split('T')[0],
            },
          },
          create: {
            skillId,
            date: new Date().toISOString().split('T')[0],
            exports: 1,
            metadata: { platforms: [platform] },
          },
          update: {
            exports: { increment: 1 },
          },
        });
      }
    } catch (error) {
      logger.warn({ error }, 'Failed to record export analytics');
    }
  }
}

export const skillPortabilityService = new SkillPortabilityService();
