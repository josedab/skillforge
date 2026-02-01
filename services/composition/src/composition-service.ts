import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import { compositionValidator } from './validator';
import { compositionExecutor, ToolExecutor } from './executor';
import {
  CompositionDefinition,
  CompositionDefinitionSchema,
  CreateComposedSkillInput,
  UpdateComposedSkillInput,
  ExecuteCompositionInput,
  ValidationResult,
  CompositionExecutionResult,
} from './types';

const logger = createChildLogger('composition-service');

export interface ComposedSkillSummary {
  id: string;
  name: string;
  slug: string;
  description: string;
  isValid: boolean;
  isPublished: boolean;
  executionCount: number;
  createdAt: Date;
  updatedAt: Date;
  author: {
    username: string;
    displayName: string;
  };
}

export interface ComposedSkillDetail extends ComposedSkillSummary {
  definition: CompositionDefinition;
  validationErrors: ValidationResult['errors'] | null;
  avgExecutionMs: number | null;
  organization?: {
    slug: string;
    displayName: string;
  };
}

export class CompositionService {
  private toolExecutor: ToolExecutor;

  constructor(toolExecutor?: ToolExecutor) {
    this.toolExecutor = toolExecutor || this.createDefaultToolExecutor();
  }

  async listComposedSkills(options: {
    page?: number;
    limit?: number;
    authorId?: string;
    organizationId?: string;
    includeUnpublished?: boolean;
  } = {}): Promise<{ composedSkills: ComposedSkillSummary[]; total: number }> {
    const { page = 1, limit = 20, authorId, organizationId, includeUnpublished = false } = options;

    const where: Prisma.ComposedSkillWhereInput = {};

    if (!includeUnpublished) {
      where.isPublished = true;
    }

    if (authorId) {
      where.authorId = authorId;
    }

    if (organizationId) {
      where.organizationId = organizationId;
    }

    const [composedSkills, total] = await Promise.all([
      prisma.composedSkill.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          author: {
            select: { username: true, displayName: true },
          },
        },
      }),
      prisma.composedSkill.count({ where }),
    ]);

    return {
      composedSkills: composedSkills.map(cs => ({
        id: cs.id,
        name: cs.name,
        slug: cs.slug,
        description: cs.description,
        isValid: cs.isValid,
        isPublished: cs.isPublished,
        executionCount: cs.executionCount,
        createdAt: cs.createdAt,
        updatedAt: cs.updatedAt,
        author: {
          username: cs.author.username,
          displayName: cs.author.displayName,
        },
      })),
      total,
    };
  }

  async getComposedSkill(idOrSlug: string, userId?: string): Promise<ComposedSkillDetail> {
    const composedSkill = await prisma.composedSkill.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: {
        author: {
          select: { id: true, username: true, displayName: true },
        },
        organization: {
          select: { slug: true, displayName: true },
        },
      },
    });

    if (!composedSkill) {
      throw Errors.notFound('Composed skill not found');
    }

    // Check access for unpublished skills
    if (!composedSkill.isPublished) {
      if (!userId || (composedSkill.authorId !== userId)) {
        throw Errors.forbidden('You do not have access to this composed skill');
      }
    }

    return {
      id: composedSkill.id,
      name: composedSkill.name,
      slug: composedSkill.slug,
      description: composedSkill.description,
      definition: composedSkill.definition as unknown as CompositionDefinition,
      isValid: composedSkill.isValid,
      isPublished: composedSkill.isPublished,
      executionCount: composedSkill.executionCount,
      avgExecutionMs: composedSkill.avgExecutionMs,
      validationErrors: composedSkill.validationErrors as ValidationResult['errors'] | null,
      createdAt: composedSkill.createdAt,
      updatedAt: composedSkill.updatedAt,
      author: {
        username: composedSkill.author.username,
        displayName: composedSkill.author.displayName,
      },
      organization: composedSkill.organization ? {
        slug: composedSkill.organization.slug,
        displayName: composedSkill.organization.displayName,
      } : undefined,
    };
  }

  async createComposedSkill(authorId: string, input: CreateComposedSkillInput): Promise<{ id: string; slug: string }> {
    // Parse and validate definition
    const definition = CompositionDefinitionSchema.parse(input.definition);

    // Validate the composition
    const validation = compositionValidator.validate(definition);

    // Generate slug
    const slug = this.generateSlug(input.name);

    // Check for slug collision
    const existing = await prisma.composedSkill.findUnique({ where: { slug } });
    if (existing) {
      throw Errors.validation(`A composed skill with slug "${slug}" already exists`);
    }

    const composedSkill = await prisma.composedSkill.create({
      data: {
        name: input.name,
        slug,
        description: input.description,
        definition: definition as unknown as Prisma.JsonObject,
        isValid: validation.isValid,
        validationErrors: validation.errors.length > 0 
          ? validation.errors as unknown as Prisma.InputJsonValue
          : Prisma.JsonNull,
        authorId,
        organizationId: input.organizationId,
      },
    });

    logger.info({ composedSkillId: composedSkill.id, authorId }, 'Composed skill created');

    return { id: composedSkill.id, slug: composedSkill.slug };
  }

  async updateComposedSkill(
    idOrSlug: string,
    userId: string,
    input: UpdateComposedSkillInput
  ): Promise<{ id: string; isValid: boolean }> {
    const existing = await prisma.composedSkill.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Composed skill not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to update this composed skill');
    }

    const updates: Prisma.ComposedSkillUpdateInput = {};

    if (input.name) {
      updates.name = input.name;
    }

    if (input.description) {
      updates.description = input.description;
    }

    if (input.definition) {
      const definition = CompositionDefinitionSchema.parse(input.definition);
      const validation = compositionValidator.validate(definition);
      
      updates.definition = definition as unknown as Prisma.JsonObject;
      updates.isValid = validation.isValid;
      updates.validationErrors = validation.errors.length > 0
        ? validation.errors as unknown as Prisma.InputJsonValue
        : Prisma.JsonNull;
    }

    const updated = await prisma.composedSkill.update({
      where: { id: existing.id },
      data: updates,
    });

    logger.info({ composedSkillId: updated.id }, 'Composed skill updated');

    return { id: updated.id, isValid: updated.isValid };
  }

  async deleteComposedSkill(idOrSlug: string, userId: string): Promise<void> {
    const existing = await prisma.composedSkill.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Composed skill not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to delete this composed skill');
    }

    await prisma.composedSkill.delete({ where: { id: existing.id } });

    logger.info({ composedSkillId: existing.id }, 'Composed skill deleted');
  }

  async publishComposedSkill(idOrSlug: string, userId: string): Promise<{ id: string; publishedAt: Date }> {
    const existing = await prisma.composedSkill.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Composed skill not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to publish this composed skill');
    }

    if (!existing.isValid) {
      throw Errors.validation('Cannot publish an invalid composed skill. Fix validation errors first.');
    }

    const updated = await prisma.composedSkill.update({
      where: { id: existing.id },
      data: {
        isPublished: true,
        publishedAt: new Date(),
      },
    });

    logger.info({ composedSkillId: updated.id }, 'Composed skill published');

    return { id: updated.id, publishedAt: updated.publishedAt! };
  }

  async validateComposition(definition: CompositionDefinition): Promise<ValidationResult> {
    const parsed = CompositionDefinitionSchema.parse(definition);
    return compositionValidator.validate(parsed);
  }

  async executeComposition(
    userId: string | undefined,
    input: ExecuteCompositionInput
  ): Promise<CompositionExecutionResult> {
    const composedSkill = await prisma.composedSkill.findUnique({
      where: { id: input.composedSkillId },
    });

    if (!composedSkill) {
      throw Errors.notFound('Composed skill not found');
    }

    if (!composedSkill.isValid) {
      throw Errors.validation('Cannot execute an invalid composed skill');
    }

    const definition = composedSkill.definition as unknown as CompositionDefinition;
    const startTime = Date.now();

    // Create execution record
    const execution = await prisma.compositionExecution.create({
      data: {
        composedSkillId: composedSkill.id,
        userId,
        status: 'RUNNING',
        input: input.input as Prisma.JsonObject,
        startedAt: new Date(),
      },
    });

    try {
      const result = await compositionExecutor.execute(definition, input.input, {
        composedSkillId: composedSkill.id,
        input: input.input,
        dryRun: input.dryRun || false,
        toolExecutor: this.toolExecutor,
      });

      const durationMs = Date.now() - startTime;

      // Update execution record
      await prisma.compositionExecution.update({
        where: { id: execution.id },
        data: {
          status: result.status === 'completed' ? 'COMPLETED' : 'FAILED',
          output: result.output as Prisma.JsonObject | undefined,
          nodeExecutions: result.nodeExecutions as unknown as Prisma.JsonArray,
          completedAt: new Date(),
          durationMs,
          errorMessage: result.error,
        },
      });

      // Update skill stats
      await this.updateExecutionStats(composedSkill.id, durationMs);

      return result;
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      await prisma.compositionExecution.update({
        where: { id: execution.id },
        data: {
          status: 'FAILED',
          completedAt: new Date(),
          durationMs,
          errorMessage,
        },
      });

      throw error;
    }
  }

  async getExecutionHistory(
    composedSkillId: string,
    options: { page?: number; limit?: number } = {}
  ): Promise<{
    executions: Array<{
      id: string;
      status: string;
      durationMs: number | null;
      createdAt: Date;
      completedAt: Date | null;
    }>;
    total: number;
  }> {
    const { page = 1, limit = 20 } = options;

    const [executions, total] = await Promise.all([
      prisma.compositionExecution.findMany({
        where: { composedSkillId },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          durationMs: true,
          createdAt: true,
          completedAt: true,
        },
      }),
      prisma.compositionExecution.count({ where: { composedSkillId } }),
    ]);

    return {
      executions: executions.map(e => ({
        id: e.id,
        status: e.status,
        durationMs: e.durationMs,
        createdAt: e.createdAt,
        completedAt: e.completedAt,
      })),
      total,
    };
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 64);
  }

  private async updateExecutionStats(composedSkillId: string, durationMs: number): Promise<void> {
    const skill = await prisma.composedSkill.findUnique({
      where: { id: composedSkillId },
      select: { executionCount: true, avgExecutionMs: true },
    });

    if (!skill) return;

    const newCount = skill.executionCount + 1;
    const currentAvg = skill.avgExecutionMs || 0;
    const newAvg = Math.round(((currentAvg * skill.executionCount) + durationMs) / newCount);

    await prisma.composedSkill.update({
      where: { id: composedSkillId },
      data: {
        executionCount: newCount,
        avgExecutionMs: newAvg,
      },
    });
  }

  private createDefaultToolExecutor(): ToolExecutor {
    return {
      execute: async (skillId, toolName, params) => {
        logger.warn({ skillId, toolName }, 'Using default tool executor (no-op)');
        return { _executed: false, skillId, toolName, params };
      },
    };
  }
}

export const compositionService = new CompositionService();
