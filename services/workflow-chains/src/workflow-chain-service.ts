import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import { workflowChainValidator } from './validator';
import { workflowChainExecutor, SkillExecutor, ExecutionContext } from './executor';
import {
  WorkflowChainDefinition,
  WorkflowChainDefinitionSchema,
  CreateWorkflowChainInput,
  UpdateWorkflowChainInput,
  ExecuteChainInput,
  ForkChainInput,
  CreateFromTemplateInput,
  ValidationResult,
  ChainExecutionResult,
  ChainAnalytics,
  ChainTemplateCategory,
  ChainTemplate,
} from './types';

const logger = createChildLogger('workflow-chain-service');

export interface WorkflowChainSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  category: string | null;
  isValid: boolean;
  isPublished: boolean;
  isTemplate: boolean;
  executionCount: number;
  successRate: number;
  avgDurationMs: number | null;
  nodeCount: number;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    username: string;
    displayName: string;
  };
  tags: string[];
}

export interface WorkflowChainDetail extends WorkflowChainSummary {
  definition: WorkflowChainDefinition;
  validationErrors: ValidationResult['errors'] | null;
  forkCount: number;
  organization?: {
    id: string;
    slug: string;
    displayName: string;
  };
}

export class WorkflowChainService {
  private skillExecutor: SkillExecutor;

  constructor(skillExecutor?: SkillExecutor) {
    this.skillExecutor = skillExecutor || this.createDefaultSkillExecutor();
  }

  // ============================================================================
  // CRUD Operations
  // ============================================================================

  async listChains(options: {
    page?: number;
    limit?: number;
    authorId?: string;
    organizationId?: string;
    category?: string;
    isTemplate?: boolean;
    includeUnpublished?: boolean;
    search?: string;
    tags?: string[];
  } = {}): Promise<{ chains: WorkflowChainSummary[]; total: number }> {
    const {
      page = 1,
      limit = 20,
      authorId,
      organizationId,
      category,
      isTemplate,
      includeUnpublished = false,
      search,
      tags,
    } = options;

    const where: Prisma.WorkflowChainWhereInput = {};

    if (!includeUnpublished) {
      where.isPublished = true;
    }

    if (authorId) {
      where.authorId = authorId;
    }

    if (organizationId) {
      where.organizationId = organizationId;
    }

    if (category) {
      where.category = category;
    }

    if (isTemplate !== undefined) {
      where.isTemplate = isTemplate;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (tags && tags.length > 0) {
      where.tags = { hasSome: tags };
    }

    const [chains, total] = await Promise.all([
      prisma.workflowChain.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          author: {
            select: { id: true, username: true, displayName: true },
          },
        },
      }),
      prisma.workflowChain.count({ where }),
    ]);

    return {
      chains: chains.map(chain => ({
        id: chain.id,
        name: chain.name,
        slug: chain.slug,
        description: chain.description,
        category: chain.category,
        isValid: chain.isValid,
        isPublished: chain.isPublished,
        isTemplate: chain.isTemplate,
        executionCount: chain.executionCount,
        successRate: chain.executionCount > 0
          ? (chain.successCount / chain.executionCount) * 100
          : 0,
        avgDurationMs: chain.avgDurationMs,
        nodeCount: chain.nodeCount,
        createdAt: chain.createdAt,
        updatedAt: chain.updatedAt,
        author: {
          id: chain.author.id,
          username: chain.author.username,
          displayName: chain.author.displayName,
        },
        tags: chain.tags,
      })),
      total,
    };
  }

  async getChain(idOrSlug: string, userId?: string): Promise<WorkflowChainDetail> {
    const chain = await prisma.workflowChain.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
      include: {
        author: {
          select: { id: true, username: true, displayName: true },
        },
        organization: {
          select: { id: true, slug: true, displayName: true },
        },
        _count: {
          select: { forks: true },
        },
      },
    });

    if (!chain) {
      throw Errors.notFound('Workflow chain not found');
    }

    if (!chain.isPublished && (!userId || chain.authorId !== userId)) {
      throw Errors.forbidden('You do not have access to this workflow chain');
    }

    return {
      id: chain.id,
      name: chain.name,
      slug: chain.slug,
      description: chain.description,
      category: chain.category,
      definition: chain.definition as unknown as WorkflowChainDefinition,
      isValid: chain.isValid,
      isPublished: chain.isPublished,
      isTemplate: chain.isTemplate,
      executionCount: chain.executionCount,
      successRate: chain.executionCount > 0
        ? (chain.successCount / chain.executionCount) * 100
        : 0,
      avgDurationMs: chain.avgDurationMs,
      nodeCount: chain.nodeCount,
      validationErrors: chain.validationErrors as ValidationResult['errors'] | null,
      forkCount: chain._count.forks,
      createdAt: chain.createdAt,
      updatedAt: chain.updatedAt,
      author: {
        id: chain.author.id,
        username: chain.author.username,
        displayName: chain.author.displayName,
      },
      organization: chain.organization ? {
        id: chain.organization.id,
        slug: chain.organization.slug,
        displayName: chain.organization.displayName,
      } : undefined,
      tags: chain.tags,
    };
  }

  async createChain(authorId: string, input: CreateWorkflowChainInput): Promise<{ id: string; slug: string }> {
    const definition = WorkflowChainDefinitionSchema.parse(input.definition);
    const validation = workflowChainValidator.validate(definition);

    const slug = this.generateSlug(input.name);

    const existing = await prisma.workflowChain.findUnique({ where: { slug } });
    if (existing) {
      throw Errors.validation(`A workflow chain with slug "${slug}" already exists`);
    }

    const chain = await prisma.workflowChain.create({
      data: {
        name: input.name,
        slug,
        description: input.description || definition.metadata.description,
        category: input.templateCategory || definition.metadata.category,
        definition: definition as unknown as Prisma.JsonObject,
        isValid: validation.isValid,
        validationErrors: validation.errors.length > 0
          ? validation.errors as unknown as Prisma.InputJsonValue
          : Prisma.JsonNull,
        isTemplate: input.isTemplate || false,
        nodeCount: definition.nodes.length,
        tags: definition.metadata.tags || [],
        authorId,
        organizationId: input.organizationId,
      },
    });

    logger.info({ chainId: chain.id, authorId }, 'Workflow chain created');

    return { id: chain.id, slug: chain.slug };
  }

  async updateChain(
    idOrSlug: string,
    userId: string,
    input: UpdateWorkflowChainInput
  ): Promise<{ id: string; isValid: boolean }> {
    const existing = await prisma.workflowChain.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Workflow chain not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to update this workflow chain');
    }

    const updates: Prisma.WorkflowChainUpdateInput = {};

    if (input.name) {
      updates.name = input.name;
    }

    if (input.description !== undefined) {
      updates.description = input.description;
    }

    if (input.definition) {
      const definition = WorkflowChainDefinitionSchema.parse(input.definition);
      const validation = workflowChainValidator.validate(definition);

      updates.definition = definition as unknown as Prisma.JsonObject;
      updates.isValid = validation.isValid;
      updates.validationErrors = validation.errors.length > 0
        ? validation.errors as unknown as Prisma.InputJsonValue
        : Prisma.JsonNull;
      updates.nodeCount = definition.nodes.length;
      updates.tags = definition.metadata.tags || [];
      updates.category = definition.metadata.category;
    }

    const updated = await prisma.workflowChain.update({
      where: { id: existing.id },
      data: updates,
    });

    logger.info({ chainId: updated.id }, 'Workflow chain updated');

    return { id: updated.id, isValid: updated.isValid };
  }

  async deleteChain(idOrSlug: string, userId: string): Promise<void> {
    const existing = await prisma.workflowChain.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Workflow chain not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to delete this workflow chain');
    }

    await prisma.workflowChain.delete({ where: { id: existing.id } });

    logger.info({ chainId: existing.id }, 'Workflow chain deleted');
  }

  async publishChain(idOrSlug: string, userId: string): Promise<{ id: string; publishedAt: Date }> {
    const existing = await prisma.workflowChain.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Workflow chain not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to publish this workflow chain');
    }

    if (!existing.isValid) {
      throw Errors.validation('Cannot publish an invalid workflow chain. Fix validation errors first.');
    }

    const updated = await prisma.workflowChain.update({
      where: { id: existing.id },
      data: {
        isPublished: true,
        publishedAt: new Date(),
      },
    });

    logger.info({ chainId: updated.id }, 'Workflow chain published');

    return { id: updated.id, publishedAt: updated.publishedAt! };
  }

  // ============================================================================
  // Fork and Template Operations
  // ============================================================================

  async forkChain(userId: string, input: ForkChainInput): Promise<{ id: string; slug: string }> {
    const source = await prisma.workflowChain.findFirst({
      where: {
        OR: [{ id: input.sourceChainId }, { slug: input.sourceChainId }],
      },
    });

    if (!source) {
      throw Errors.notFound('Source workflow chain not found');
    }

    if (!source.isPublished && source.authorId !== userId) {
      throw Errors.forbidden('You cannot fork a private workflow chain');
    }

    const slug = this.generateSlug(input.name);

    const existing = await prisma.workflowChain.findUnique({ where: { slug } });
    if (existing) {
      throw Errors.validation(`A workflow chain with slug "${slug}" already exists`);
    }

    const fork = await prisma.workflowChain.create({
      data: {
        name: input.name,
        slug,
        description: input.description || source.description,
        category: source.category,
        definition: source.definition as Prisma.JsonObject,
        isValid: source.isValid,
        validationErrors: source.validationErrors,
        nodeCount: source.nodeCount,
        tags: source.tags,
        authorId: userId,
        forkedFromId: source.id,
      },
    });

    logger.info({ chainId: fork.id, sourceChainId: source.id, authorId: userId }, 'Workflow chain forked');

    return { id: fork.id, slug: fork.slug };
  }

  async createFromTemplate(userId: string, input: CreateFromTemplateInput): Promise<{ id: string; slug: string }> {
    const template = await prisma.workflowChain.findFirst({
      where: {
        OR: [{ id: input.templateId }, { slug: input.templateId }],
        isTemplate: true,
        isPublished: true,
      },
    });

    if (!template) {
      throw Errors.notFound('Template not found');
    }

    let definition = template.definition as unknown as WorkflowChainDefinition;

    // Apply customizations
    if (input.customizations) {
      definition = this.applyCustomizations(definition, input.customizations);
    }

    const validation = workflowChainValidator.validate(definition);
    const slug = this.generateSlug(input.name);

    const existing = await prisma.workflowChain.findUnique({ where: { slug } });
    if (existing) {
      throw Errors.validation(`A workflow chain with slug "${slug}" already exists`);
    }

    const chain = await prisma.workflowChain.create({
      data: {
        name: input.name,
        slug,
        description: input.description || template.description,
        category: template.category,
        definition: definition as unknown as Prisma.JsonObject,
        isValid: validation.isValid,
        validationErrors: validation.errors.length > 0
          ? validation.errors as unknown as Prisma.InputJsonValue
          : Prisma.JsonNull,
        nodeCount: definition.nodes.length,
        tags: definition.metadata.tags || [],
        authorId: userId,
        createdFromTemplateId: template.id,
      },
    });

    // Increment template usage count
    await prisma.workflowChain.update({
      where: { id: template.id },
      data: { templateUsageCount: { increment: 1 } },
    });

    logger.info({ chainId: chain.id, templateId: template.id, authorId: userId }, 'Workflow chain created from template');

    return { id: chain.id, slug: chain.slug };
  }

  async listTemplates(options: {
    page?: number;
    limit?: number;
    category?: ChainTemplateCategory;
    search?: string;
  } = {}): Promise<{ templates: ChainTemplate[]; total: number }> {
    const { page = 1, limit = 20, category, search } = options;

    const where: Prisma.WorkflowChainWhereInput = {
      isTemplate: true,
      isPublished: true,
    };

    if (category) {
      where.category = category;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [templates, total] = await Promise.all([
      prisma.workflowChain.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { templateUsageCount: 'desc' },
      }),
      prisma.workflowChain.count({ where }),
    ]);

    return {
      templates: templates.map(t => ({
        id: t.id,
        name: t.name,
        description: t.description || '',
        category: (t.category as ChainTemplateCategory) || 'CUSTOM',
        definition: t.definition as unknown as WorkflowChainDefinition,
        tags: t.tags,
        requiredSkills: [],
        complexity: 'INTERMEDIATE' as const,
        usageCount: t.templateUsageCount,
      })),
      total,
    };
  }

  // ============================================================================
  // Execution
  // ============================================================================

  async executeChain(
    userId: string | undefined,
    input: ExecuteChainInput
  ): Promise<ChainExecutionResult> {
    const chain = await prisma.workflowChain.findUnique({
      where: { id: input.chainId },
    });

    if (!chain) {
      throw Errors.notFound('Workflow chain not found');
    }

    if (!chain.isValid) {
      throw Errors.validation('Cannot execute an invalid workflow chain');
    }

    const definition = chain.definition as unknown as WorkflowChainDefinition;
    const startTime = Date.now();

    // Create execution record
    const execution = await prisma.workflowChainExecution.create({
      data: {
        chainId: chain.id,
        triggeredBy: input.triggeredBy || 'MANUAL',
        parentExecutionId: input.parentExecutionId,
        userId,
        status: 'RUNNING',
        input: input.input as Prisma.JsonObject,
        startedAt: new Date(),
      },
    });

    const context: ExecutionContext = {
      chainId: chain.id,
      executionId: execution.id,
      input: input.input,
      variables: new Map(),
      nodeOutputs: new Map(),
      dryRun: input.dryRun || false,
      skillExecutor: this.skillExecutor,
      onNodeStart: async (nodeId) => {
        await prisma.workflowChainExecution.update({
          where: { id: execution.id },
          data: { currentNodeId: nodeId },
        });
      },
      onNodeComplete: async (nodeId, result) => {
        logger.debug({ executionId: execution.id, nodeId, status: result.status }, 'Node completed');
      },
    };

    try {
      const result = await workflowChainExecutor.execute(definition, context);
      const durationMs = Date.now() - startTime;

      await prisma.workflowChainExecution.update({
        where: { id: execution.id },
        data: {
          status: result.status,
          output: result.output as Prisma.JsonObject | undefined,
          nodeExecutions: result.nodeExecutions as unknown as Prisma.JsonArray,
          completedAt: new Date(),
          durationMs,
          errorMessage: result.error?.message,
          errorNodeId: result.error?.nodeId,
        },
      });

      await this.updateExecutionStats(chain.id, result.status === 'COMPLETED', durationMs);

      return result;
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      await prisma.workflowChainExecution.update({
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

  async getExecution(executionId: string, userId?: string): Promise<ChainExecutionResult> {
    const execution = await prisma.workflowChainExecution.findUnique({
      where: { id: executionId },
      include: {
        chain: {
          select: { authorId: true },
        },
      },
    });

    if (!execution) {
      throw Errors.notFound('Execution not found');
    }

    // Check access
    if (execution.userId !== userId && execution.chain.authorId !== userId) {
      throw Errors.forbidden('You do not have access to this execution');
    }

    return {
      executionId: execution.id,
      chainId: execution.chainId,
      status: execution.status as ChainExecutionResult['status'],
      startedAt: execution.startedAt.toISOString(),
      completedAt: execution.completedAt?.toISOString(),
      durationMs: execution.durationMs || undefined,
      input: execution.input as Record<string, unknown>,
      output: execution.output as Record<string, unknown> | undefined,
      nodeExecutions: execution.nodeExecutions as unknown as ChainExecutionResult['nodeExecutions'],
      error: execution.errorMessage ? {
        nodeId: execution.errorNodeId || undefined,
        code: 'EXECUTION_ERROR',
        message: execution.errorMessage,
      } : undefined,
    };
  }

  async listExecutions(
    chainId: string,
    options: { page?: number; limit?: number; status?: string } = {}
  ): Promise<{
    executions: Array<{
      id: string;
      status: string;
      triggeredBy: string;
      durationMs: number | null;
      createdAt: Date;
      completedAt: Date | null;
    }>;
    total: number;
  }> {
    const { page = 1, limit = 20, status } = options;

    const where: Prisma.WorkflowChainExecutionWhereInput = { chainId };
    if (status) {
      where.status = status;
    }

    const [executions, total] = await Promise.all([
      prisma.workflowChainExecution.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          triggeredBy: true,
          durationMs: true,
          createdAt: true,
          completedAt: true,
        },
      }),
      prisma.workflowChainExecution.count({ where }),
    ]);

    return { executions, total };
  }

  // ============================================================================
  // Analytics
  // ============================================================================

  async getAnalytics(chainId: string): Promise<ChainAnalytics> {
    const chain = await prisma.workflowChain.findUnique({
      where: { id: chainId },
      select: {
        executionCount: true,
        successCount: true,
        failureCount: true,
        avgDurationMs: true,
      },
    });

    if (!chain) {
      throw Errors.notFound('Workflow chain not found');
    }

    // Get percentile durations
    const durations = await prisma.workflowChainExecution.findMany({
      where: { chainId, status: 'COMPLETED', durationMs: { not: null } },
      select: { durationMs: true },
      orderBy: { durationMs: 'asc' },
      take: 1000,
    });

    const durationValues = durations.map(d => d.durationMs!).sort((a, b) => a - b);
    const p50 = this.percentile(durationValues, 50);
    const p90 = this.percentile(durationValues, 90);
    const p99 = this.percentile(durationValues, 99);

    // Get failure reasons
    const failureReasons = await prisma.workflowChainExecution.groupBy({
      by: ['errorMessage'],
      where: { chainId, status: 'FAILED', errorMessage: { not: null } },
      _count: true,
      orderBy: { _count: { errorMessage: 'desc' } },
      take: 10,
    });

    // Get execution trend (last 30 days)
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const executions = await prisma.workflowChainExecution.findMany({
      where: { chainId, createdAt: { gte: thirtyDaysAgo } },
      select: { createdAt: true, status: true },
    });

    const trendMap = new Map<string, { executions: number; successful: number }>();
    for (const exec of executions) {
      const date = exec.createdAt.toISOString().split('T')[0];
      const entry = trendMap.get(date) || { executions: 0, successful: 0 };
      entry.executions++;
      if (exec.status === 'COMPLETED') entry.successful++;
      trendMap.set(date, entry);
    }

    const executionTrend = Array.from(trendMap.entries())
      .map(([date, data]) => ({
        date,
        executions: data.executions,
        successRate: data.executions > 0 ? (data.successful / data.executions) * 100 : 0,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    return {
      chainId,
      totalExecutions: chain.executionCount,
      successRate: chain.executionCount > 0
        ? (chain.successCount / chain.executionCount) * 100
        : 0,
      avgDurationMs: chain.avgDurationMs || 0,
      p50DurationMs: p50,
      p90DurationMs: p90,
      p99DurationMs: p99,
      failureReasons: failureReasons.map(f => ({
        reason: f.errorMessage || 'Unknown',
        count: f._count,
      })),
      nodeStats: [],
      executionTrend,
    };
  }

  // ============================================================================
  // Validation
  // ============================================================================

  async validateDefinition(definition: WorkflowChainDefinition): Promise<ValidationResult> {
    const parsed = WorkflowChainDefinitionSchema.parse(definition);
    return workflowChainValidator.validate(parsed);
  }

  // ============================================================================
  // Helpers
  // ============================================================================

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 64);
  }

  private async updateExecutionStats(chainId: string, success: boolean, durationMs: number): Promise<void> {
    const chain = await prisma.workflowChain.findUnique({
      where: { id: chainId },
      select: { executionCount: true, successCount: true, failureCount: true, avgDurationMs: true },
    });

    if (!chain) return;

    const newExecutionCount = chain.executionCount + 1;
    const newSuccessCount = success ? chain.successCount + 1 : chain.successCount;
    const newFailureCount = success ? chain.failureCount : chain.failureCount + 1;
    const currentAvg = chain.avgDurationMs || 0;
    const newAvgDuration = Math.round(
      ((currentAvg * chain.executionCount) + durationMs) / newExecutionCount
    );

    await prisma.workflowChain.update({
      where: { id: chainId },
      data: {
        executionCount: newExecutionCount,
        successCount: newSuccessCount,
        failureCount: newFailureCount,
        avgDurationMs: newAvgDuration,
      },
    });
  }

  private applyCustomizations(
    definition: WorkflowChainDefinition,
    customizations: { variables?: Record<string, unknown>; skillMappings?: Record<string, string> }
  ): WorkflowChainDefinition {
    const result = JSON.parse(JSON.stringify(definition)) as WorkflowChainDefinition;

    // Apply variable customizations
    if (customizations.variables) {
      for (const [name, value] of Object.entries(customizations.variables)) {
        if (result.variables[name]) {
          result.variables[name].defaultValue = value;
        }
      }
    }

    // Apply skill mappings
    if (customizations.skillMappings) {
      for (const node of result.nodes) {
        if (node.type === 'SKILL' && node.skillConfig) {
          const mapping = customizations.skillMappings[node.skillConfig.skillId];
          if (mapping) {
            node.skillConfig.skillId = mapping;
          }
        }
      }
    }

    return result;
  }

  private percentile(arr: number[], p: number): number {
    if (arr.length === 0) return 0;
    const index = Math.ceil((p / 100) * arr.length) - 1;
    return arr[Math.max(0, Math.min(index, arr.length - 1))];
  }

  private createDefaultSkillExecutor(): SkillExecutor {
    return {
      execute: async (skillId, toolName, params) => {
        logger.warn({ skillId, toolName }, 'Using default skill executor (no-op)');
        return { _executed: false, skillId, toolName, params };
      },
    };
  }
}

export const workflowChainService = new WorkflowChainService();
