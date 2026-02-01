import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { externalServices } from '@skillforge/shared/circuit-breaker';

import { promptBuilder } from './prompt-builder';
import { codeParser } from './code-parser';
import { AIProviderFactory, AIProvider, AIProviderConfig } from './providers';
import type {
  GenerationRequest,
  GenerationResult,
  GeneratedSkill,
  GenerationComplexity,
  GenerationFeedback,
} from './types';

const logger = createChildLogger('ai-generation-service');

export class AIGenerationService {
  private aiProvider: AIProvider;

  constructor(providerConfig?: AIProviderConfig) {
    if (providerConfig) {
      this.aiProvider = AIProviderFactory.getProvider(providerConfig);
    } else {
      this.aiProvider = AIProviderFactory.getDefaultProvider();
    }
    
    logger.info({ provider: this.aiProvider.name }, 'AI Generation Service initialized');
  }

  setProvider(config: AIProviderConfig): void {
    this.aiProvider = AIProviderFactory.getProvider(config);
    logger.info({ provider: this.aiProvider.name }, 'AI provider changed');
  }

  getProviderInfo(): { name: string; available: boolean } {
    return {
      name: this.aiProvider.name,
      available: this.aiProvider.isAvailable(),
    };
  }

  listAvailableProviders() {
    return AIProviderFactory.listAvailableProviders();
  }

  async generateSkill(request: GenerationRequest): Promise<GenerationResult> {
    const complexity: GenerationComplexity = request.complexity || 'STANDARD';

    // Create generation request record
    const generationRecord = await prisma.skillGenerationRequest.create({
      data: {
        userId: request.userId,
        prompt: request.prompt,
        context: request.context as Prisma.JsonObject | undefined,
        targetFramework: request.targetFramework || 'skillforge',
        complexity,
        status: 'GENERATING',
      },
    });

    logger.info(
      { requestId: generationRecord.id, userId: request.userId, complexity },
      'Starting skill generation'
    );

    try {
      // Build the prompt
      const fullPrompt = promptBuilder.buildPrompt(
        request.prompt,
        complexity,
        request.context
      );

      // Build system prompt for skill generation
      const systemPrompt = this.buildSystemPrompt(complexity);

      // Call AI provider with circuit breaker protection
      const circuitBreaker = this.aiProvider.name.toLowerCase().includes('openai') 
        ? externalServices.openai 
        : externalServices.anthropic;
      
      const aiResponse = await circuitBreaker.execute(
        () => this.aiProvider.generate(fullPrompt, systemPrompt)
      );

      // Parse the generated output
      const parsed = codeParser.parseGeneratedOutput(aiResponse.content);

      if (parsed.errors.length > 0 || !parsed.manifest || !parsed.sourceCode) {
        throw Errors.internal(`Generation parsing failed: ${parsed.errors.join(', ')}`);
      }

      const generatedSkill: GeneratedSkill = {
        manifest: parsed.manifest,
        sourceCode: parsed.sourceCode,
        tests: parsed.tests,
        documentation: parsed.documentation,
      };

      // Validate the generated skill
      const validation = codeParser.validateGeneratedSkill(generatedSkill);
      if (!validation.valid) {
        throw Errors.validation(`Generated skill validation failed`, { errors: validation.errors });
      }

      // Update record with success
      await prisma.skillGenerationRequest.update({
        where: { id: generationRecord.id },
        data: {
          status: 'COMPLETED',
          generatedCode: generatedSkill.sourceCode,
          generatedManifest: generatedSkill.manifest as unknown as Prisma.JsonObject,
          modelUsed: aiResponse.model,
          tokensUsed: aiResponse.tokensUsed.total,
          completedAt: new Date(),
        },
      });

      logger.info(
        { requestId: generationRecord.id, tokensUsed: aiResponse.tokensUsed.total },
        'Skill generation completed successfully'
      );

      return {
        id: generationRecord.id,
        status: 'COMPLETED',
        generatedSkill,
        tokensUsed: aiResponse.tokensUsed.total,
        modelUsed: aiResponse.model,
        createdAt: generationRecord.createdAt,
        completedAt: new Date(),
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      // Update record with failure
      await prisma.skillGenerationRequest.update({
        where: { id: generationRecord.id },
        data: {
          status: 'FAILED',
          completedAt: new Date(),
        },
      });

      logger.error(
        { requestId: generationRecord.id, error: errorMessage },
        'Skill generation failed'
      );

      return {
        id: generationRecord.id,
        status: 'FAILED',
        error: errorMessage,
        createdAt: generationRecord.createdAt,
        completedAt: new Date(),
      };
    }
  }

  async getGenerationResult(requestId: string, userId: string): Promise<GenerationResult> {
    const record = await prisma.skillGenerationRequest.findUnique({
      where: { id: requestId },
    });

    if (!record) {
      throw Errors.notFound('Generation request not found');
    }

    if (record.userId !== userId) {
      throw Errors.forbidden('You do not have access to this generation request');
    }

    const result: GenerationResult = {
      id: record.id,
      status: record.status as GenerationResult['status'],
      createdAt: record.createdAt,
      completedAt: record.completedAt || undefined,
      tokensUsed: record.tokensUsed || undefined,
      modelUsed: record.modelUsed || undefined,
    };

    if (record.status === 'COMPLETED' && record.generatedCode && record.generatedManifest) {
      result.generatedSkill = {
        manifest: record.generatedManifest as unknown as GeneratedSkill['manifest'],
        sourceCode: record.generatedCode,
      };
    }

    return result;
  }

  async listGenerationHistory(
    userId: string,
    options: { page?: number; limit?: number } = {}
  ): Promise<{
    requests: Array<{
      id: string;
      prompt: string;
      complexity: string;
      status: string;
      createdAt: Date;
    }>;
    total: number;
  }> {
    const { page = 1, limit = 20 } = options;

    const [requests, total] = await Promise.all([
      prisma.skillGenerationRequest.findMany({
        where: { userId },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          prompt: true,
          complexity: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.skillGenerationRequest.count({ where: { userId } }),
    ]);

    return {
      requests: requests.map(r => ({
        id: r.id,
        prompt: r.prompt.substring(0, 100) + (r.prompt.length > 100 ? '...' : ''),
        complexity: r.complexity,
        status: r.status,
        createdAt: r.createdAt,
      })),
      total,
    };
  }

  async submitFeedback(
    requestId: string,
    userId: string,
    feedback: GenerationFeedback,
    comment?: string
  ): Promise<void> {
    const record = await prisma.skillGenerationRequest.findUnique({
      where: { id: requestId },
    });

    if (!record) {
      throw Errors.notFound('Generation request not found');
    }

    if (record.userId !== userId) {
      throw Errors.forbidden('You do not have access to this generation request');
    }

    await prisma.skillGenerationRequest.update({
      where: { id: requestId },
      data: {
        feedback,
        feedbackComment: comment,
      },
    });

    logger.info({ requestId, feedback }, 'Feedback submitted for generation request');
  }

  async regenerateWithFeedback(
    requestId: string,
    userId: string,
    additionalInstructions: string
  ): Promise<GenerationResult> {
    const original = await prisma.skillGenerationRequest.findUnique({
      where: { id: requestId },
    });

    if (!original) {
      throw Errors.notFound('Original generation request not found');
    }

    if (original.userId !== userId) {
      throw Errors.forbidden('You do not have access to this generation request');
    }

    // Create a new request with the additional instructions appended
    const enhancedPrompt = `${original.prompt}\n\nAdditional requirements:\n${additionalInstructions}`;

    return this.generateSkill({
      userId,
      prompt: enhancedPrompt,
      context: original.context as GenerationRequest['context'],
      targetFramework: original.targetFramework,
      complexity: original.complexity as GenerationComplexity,
    });
  }

  private buildSystemPrompt(complexity: GenerationComplexity): string {
    const basePrompt = `You are an expert software engineer specializing in creating SkillForge skills for GitHub Copilot agents.

Your task is to generate high-quality, production-ready skill code that follows best practices.

When generating skills:
1. Use TypeScript with proper type definitions
2. Follow the SkillForge SDK patterns exactly
3. Include comprehensive error handling
4. Add meaningful descriptions for all tools
5. Use Zod for parameter validation
6. Follow REST API best practices if integrating with APIs

Output Format:
- Start with a YAML manifest block (wrapped in \`\`\`yaml ... \`\`\`)
- Then provide TypeScript source code (wrapped in \`\`\`typescript ... \`\`\`)
- Optionally include tests if requested`;

    const complexityInstructions: Record<GenerationComplexity, string> = {
      SIMPLE: '\n\nGenerate a SIMPLE skill with 1-2 tools, basic functionality, and minimal complexity.',
      STANDARD: '\n\nGenerate a STANDARD skill with 3-5 tools, proper error handling, input validation, and good documentation.',
      ADVANCED: '\n\nGenerate an ADVANCED production-ready skill with comprehensive features, extensive error handling, caching, retries, detailed documentation, and test coverage.',
    };

    return basePrompt + complexityInstructions[complexity];
  }
}

export const aiGenerationService = new AIGenerationService();
