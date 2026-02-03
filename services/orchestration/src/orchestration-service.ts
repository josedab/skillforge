import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import cronParser from 'cron-parser';

import { workflowValidator } from './validator';
import { workflowExecutor, SkillExecutor, ExecutionContext } from './executor';
import {
  WorkflowDefinition,
  WorkflowDefinitionSchema,
  CreateWorkflowInput,
  UpdateWorkflowInput,
  ExecuteWorkflowInput,
  CreateScheduleInput,
  ValidationResult,
  WorkflowExecutionResult,
  WorkflowStats,
} from './types';

const logger = createChildLogger('orchestration-service');

export interface WorkflowSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isValid: boolean;
  isPublished: boolean;
  executionCount: number;
  successRate: number;
  avgDurationMs: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface WorkflowDetail extends WorkflowSummary {
  definition: WorkflowDefinition;
  validationErrors: ValidationResult['errors'] | null;
  retryPolicy: unknown;
  timeoutMs: number;
  circuitBreaker: unknown;
  totalCostUsd: number | null;
}

export interface ScheduleSummary {
  id: string;
  name: string;
  cronExpression: string;
  timezone: string;
  isActive: boolean;
  lastRunAt: Date | null;
  nextRunAt: Date | null;
  runCount: number;
}

export class OrchestrationService {
  private skillExecutor: SkillExecutor;

  constructor(skillExecutor?: SkillExecutor) {
    this.skillExecutor = skillExecutor || this.createDefaultSkillExecutor();
  }

  // ============================================================================
  // Workflow CRUD
  // ============================================================================

  async listWorkflows(options: {
    page?: number;
    limit?: number;
    authorId?: string;
    organizationId?: string;
    includeUnpublished?: boolean;
  } = {}): Promise<{ workflows: WorkflowSummary[]; total: number }> {
    const { page = 1, limit = 20, authorId, organizationId, includeUnpublished = false } = options;

    const where: Prisma.WorkflowWhereInput = {};

    if (!includeUnpublished) {
      where.isPublished = true;
    }
    if (authorId) {
      where.authorId = authorId;
    }
    if (organizationId) {
      where.organizationId = organizationId;
    }

    const [workflows, total] = await Promise.all([
      prisma.workflow.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.workflow.count({ where }),
    ]);

    return {
      workflows: workflows.map(w => ({
        id: w.id,
        name: w.name,
        slug: w.slug,
        description: w.description,
        isValid: w.isValid,
        isPublished: w.isPublished,
        executionCount: w.executionCount,
        successRate: w.executionCount > 0 
          ? (w.successCount / w.executionCount) * 100 
          : 0,
        avgDurationMs: w.avgDurationMs,
        createdAt: w.createdAt,
        updatedAt: w.updatedAt,
      })),
      total,
    };
  }

  async getWorkflow(idOrSlug: string, userId?: string): Promise<WorkflowDetail> {
    const workflow = await prisma.workflow.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!workflow) {
      throw Errors.notFound('Workflow not found');
    }

    if (!workflow.isPublished) {
      if (!userId || workflow.authorId !== userId) {
        throw Errors.forbidden('You do not have access to this workflow');
      }
    }

    return {
      id: workflow.id,
      name: workflow.name,
      slug: workflow.slug,
      description: workflow.description,
      definition: workflow.definition as unknown as WorkflowDefinition,
      isValid: workflow.isValid,
      isPublished: workflow.isPublished,
      executionCount: workflow.executionCount,
      successRate: workflow.executionCount > 0 
        ? (workflow.successCount / workflow.executionCount) * 100 
        : 0,
      avgDurationMs: workflow.avgDurationMs,
      validationErrors: workflow.validationErrors as ValidationResult['errors'] | null,
      retryPolicy: workflow.retryPolicy,
      timeoutMs: workflow.timeoutMs,
      circuitBreaker: workflow.circuitBreaker,
      totalCostUsd: workflow.totalCostUsd ? Number(workflow.totalCostUsd) : null,
      createdAt: workflow.createdAt,
      updatedAt: workflow.updatedAt,
    };
  }

  async createWorkflow(authorId: string, input: CreateWorkflowInput): Promise<{ id: string; slug: string }> {
    const definition = WorkflowDefinitionSchema.parse(input.definition);
    const validation = workflowValidator.validate(definition);

    const slug = this.generateSlug(input.name);

    const existing = await prisma.workflow.findUnique({ where: { slug } });
    if (existing) {
      throw Errors.validation(`A workflow with slug "${slug}" already exists`);
    }

    const workflow = await prisma.workflow.create({
      data: {
        name: input.name,
        slug,
        description: input.description,
        definition: definition as unknown as Prisma.JsonObject,
        isValid: validation.isValid,
        validationErrors: validation.errors.length > 0
          ? validation.errors as unknown as Prisma.InputJsonValue
          : Prisma.JsonNull,
        timeoutMs: definition.timeoutMs,
        retryPolicy: definition.retryPolicy 
          ? definition.retryPolicy as unknown as Prisma.JsonObject
          : Prisma.JsonNull,
        circuitBreaker: definition.circuitBreaker
          ? definition.circuitBreaker as unknown as Prisma.JsonObject
          : Prisma.JsonNull,
        authorId,
        organizationId: input.organizationId,
      },
    });

    logger.info({ workflowId: workflow.id, authorId }, 'Workflow created');

    return { id: workflow.id, slug: workflow.slug };
  }

  async updateWorkflow(
    idOrSlug: string,
    userId: string,
    input: UpdateWorkflowInput
  ): Promise<{ id: string; isValid: boolean }> {
    const existing = await prisma.workflow.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Workflow not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to update this workflow');
    }

    const updates: Prisma.WorkflowUpdateInput = {};

    if (input.name) {
      updates.name = input.name;
    }

    if (input.description !== undefined) {
      updates.description = input.description;
    }

    if (input.timeoutMs) {
      updates.timeoutMs = input.timeoutMs;
    }

    if (input.retryPolicy) {
      updates.retryPolicy = input.retryPolicy as unknown as Prisma.JsonObject;
    }

    if (input.circuitBreaker) {
      updates.circuitBreaker = input.circuitBreaker as unknown as Prisma.JsonObject;
    }

    if (input.definition) {
      const definition = WorkflowDefinitionSchema.parse(input.definition);
      const validation = workflowValidator.validate(definition);
      
      updates.definition = definition as unknown as Prisma.JsonObject;
      updates.isValid = validation.isValid;
      updates.validationErrors = validation.errors.length > 0
        ? validation.errors as unknown as Prisma.InputJsonValue
        : Prisma.JsonNull;
    }

    const updated = await prisma.workflow.update({
      where: { id: existing.id },
      data: updates,
    });

    logger.info({ workflowId: updated.id }, 'Workflow updated');

    return { id: updated.id, isValid: updated.isValid };
  }

  async deleteWorkflow(idOrSlug: string, userId: string): Promise<void> {
    const existing = await prisma.workflow.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Workflow not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to delete this workflow');
    }

    await prisma.workflow.delete({ where: { id: existing.id } });

    logger.info({ workflowId: existing.id }, 'Workflow deleted');
  }

  async publishWorkflow(idOrSlug: string, userId: string): Promise<{ id: string; publishedAt: Date }> {
    const existing = await prisma.workflow.findFirst({
      where: {
        OR: [{ id: idOrSlug }, { slug: idOrSlug }],
      },
    });

    if (!existing) {
      throw Errors.notFound('Workflow not found');
    }

    if (existing.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to publish this workflow');
    }

    if (!existing.isValid) {
      throw Errors.validation('Cannot publish an invalid workflow. Fix validation errors first.');
    }

    const updated = await prisma.workflow.update({
      where: { id: existing.id },
      data: {
        isPublished: true,
        publishedAt: new Date(),
      },
    });

    logger.info({ workflowId: updated.id }, 'Workflow published');

    return { id: updated.id, publishedAt: updated.publishedAt! };
  }

  // ============================================================================
  // Workflow Execution
  // ============================================================================

  async executeWorkflow(
    userId: string | undefined,
    input: ExecuteWorkflowInput
  ): Promise<WorkflowExecutionResult> {
    const workflow = await prisma.workflow.findUnique({
      where: { id: input.workflowId },
    });

    if (!workflow) {
      throw Errors.notFound('Workflow not found');
    }

    if (!workflow.isValid) {
      throw Errors.validation('Cannot execute an invalid workflow');
    }

    const definition = workflow.definition as unknown as WorkflowDefinition;
    const startTime = Date.now();

    // Create execution record
    const execution = await prisma.workflowExecution.create({
      data: {
        workflowId: workflow.id,
        triggeredBy: input.triggeredBy || 'MANUAL',
        triggerData: input.triggerData 
          ? input.triggerData as unknown as Prisma.JsonObject
          : Prisma.JsonNull,
        userId,
        status: 'RUNNING',
        input: input.input as Prisma.JsonObject,
        startedAt: new Date(),
      },
    });

    const context: ExecutionContext = {
      workflowId: workflow.id,
      executionId: execution.id,
      input: input.input,
      variables: definition.variables,
      secrets: {}, // Would be populated from secret manager
      dryRun: input.dryRun || false,
      skillExecutor: this.skillExecutor,
      onStepComplete: async (stepId, stepResult) => {
        // Update execution with step progress
        await prisma.workflowExecution.update({
          where: { id: execution.id },
          data: { currentStep: stepId },
        });
      },
    };

    try {
      const result = await workflowExecutor.execute(definition, context);

      const durationMs = Date.now() - startTime;

      // Update execution record
      await prisma.workflowExecution.update({
        where: { id: execution.id },
        data: {
          status: this.mapResultStatus(result.status),
          output: result.output as Prisma.JsonObject | undefined,
          stepExecutions: result.stepExecutions as unknown as Prisma.JsonArray,
          completedAt: new Date(),
          durationMs,
          errorMessage: result.error,
          errorStepId: result.errorStepId,
        },
      });

      // Update workflow stats
      await this.updateWorkflowStats(workflow.id, result.status === 'COMPLETED', durationMs);

      return result;
    } catch (error) {
      const durationMs = Date.now() - startTime;
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      await prisma.workflowExecution.update({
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
    workflowId: string,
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

    const where: Prisma.WorkflowExecutionWhereInput = { workflowId };
    if (status) {
      where.status = status as Prisma.EnumWorkflowExecutionStatusFilter;
    }

    const [executions, total] = await Promise.all([
      prisma.workflowExecution.findMany({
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
      prisma.workflowExecution.count({ where }),
    ]);

    return { executions, total };
  }

  async getWorkflowStats(workflowId: string): Promise<WorkflowStats> {
    const workflow = await prisma.workflow.findUnique({
      where: { id: workflowId },
      select: {
        executionCount: true,
        successCount: true,
        failureCount: true,
        avgDurationMs: true,
      },
    });

    if (!workflow) {
      throw Errors.notFound('Workflow not found');
    }

    // Get failure reasons
    const failedExecutions = await prisma.workflowExecution.groupBy({
      by: ['errorMessage'],
      where: {
        workflowId,
        status: 'FAILED',
        errorMessage: { not: null },
      },
      _count: true,
      orderBy: { _count: { errorMessage: 'desc' } },
      take: 10,
    });

    return {
      totalExecutions: workflow.executionCount,
      successRate: workflow.executionCount > 0
        ? (workflow.successCount / workflow.executionCount) * 100
        : 0,
      avgDurationMs: workflow.avgDurationMs || 0,
      failureReasons: failedExecutions.map(f => ({
        reason: f.errorMessage || 'Unknown',
        count: f._count,
      })),
    };
  }

  // ============================================================================
  // Schedules
  // ============================================================================

  async createSchedule(userId: string, input: CreateScheduleInput): Promise<{ id: string }> {
    const workflow = await prisma.workflow.findUnique({
      where: { id: input.workflowId },
    });

    if (!workflow) {
      throw Errors.notFound('Workflow not found');
    }

    if (workflow.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to schedule this workflow');
    }

    // Validate cron expression
    let nextRunAt: Date;
    try {
      const interval = cronParser.parseExpression(input.cronExpression, {
        tz: input.timezone || 'UTC',
      });
      nextRunAt = interval.next().toDate();
    } catch {
      throw Errors.validation('Invalid cron expression');
    }

    const schedule = await prisma.workflowSchedule.create({
      data: {
        workflowId: input.workflowId,
        name: input.name,
        cronExpression: input.cronExpression,
        timezone: input.timezone || 'UTC',
        defaultInput: input.defaultInput 
          ? input.defaultInput as unknown as Prisma.JsonObject
          : {},
        nextRunAt,
      },
    });

    logger.info({ scheduleId: schedule.id, workflowId: input.workflowId }, 'Schedule created');

    return { id: schedule.id };
  }

  async listSchedules(workflowId: string): Promise<ScheduleSummary[]> {
    const schedules = await prisma.workflowSchedule.findMany({
      where: { workflowId },
      orderBy: { createdAt: 'desc' },
    });

    return schedules.map(s => ({
      id: s.id,
      name: s.name,
      cronExpression: s.cronExpression,
      timezone: s.timezone,
      isActive: s.isActive,
      lastRunAt: s.lastRunAt,
      nextRunAt: s.nextRunAt,
      runCount: s.runCount,
    }));
  }

  async toggleSchedule(scheduleId: string, userId: string, isActive: boolean): Promise<void> {
    const schedule = await prisma.workflowSchedule.findUnique({
      where: { id: scheduleId },
      include: { workflow: true },
    });

    if (!schedule) {
      throw Errors.notFound('Schedule not found');
    }

    if (schedule.workflow.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to modify this schedule');
    }

    let nextRunAt: Date | null = null;
    if (isActive) {
      try {
        const interval = cronParser.parseExpression(schedule.cronExpression, {
          tz: schedule.timezone,
        });
        nextRunAt = interval.next().toDate();
      } catch {
        throw Errors.validation('Invalid cron expression');
      }
    }

    await prisma.workflowSchedule.update({
      where: { id: scheduleId },
      data: { isActive, nextRunAt },
    });

    logger.info({ scheduleId, isActive }, 'Schedule toggled');
  }

  async deleteSchedule(scheduleId: string, userId: string): Promise<void> {
    const schedule = await prisma.workflowSchedule.findUnique({
      where: { id: scheduleId },
      include: { workflow: true },
    });

    if (!schedule) {
      throw Errors.notFound('Schedule not found');
    }

    if (schedule.workflow.authorId !== userId) {
      throw Errors.forbidden('You do not have permission to delete this schedule');
    }

    await prisma.workflowSchedule.delete({ where: { id: scheduleId } });

    logger.info({ scheduleId }, 'Schedule deleted');
  }

  // ============================================================================
  // Validation
  // ============================================================================

  async validateWorkflow(definition: WorkflowDefinition): Promise<ValidationResult> {
    const parsed = WorkflowDefinitionSchema.parse(definition);
    return workflowValidator.validate(parsed);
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

  private mapResultStatus(status: string): 'PENDING' | 'QUEUED' | 'RUNNING' | 'PAUSED' | 'WAITING_FOR_INPUT' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'TIMED_OUT' {
    const mapping: Record<string, 'PENDING' | 'QUEUED' | 'RUNNING' | 'PAUSED' | 'WAITING_FOR_INPUT' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'TIMED_OUT'> = {
      'PENDING': 'PENDING',
      'RUNNING': 'RUNNING',
      'PAUSED': 'PAUSED',
      'COMPLETED': 'COMPLETED',
      'FAILED': 'FAILED',
      'CANCELLED': 'CANCELLED',
      'TIMED_OUT': 'TIMED_OUT',
    };
    return mapping[status] || 'FAILED';
  }

  private async updateWorkflowStats(workflowId: string, success: boolean, durationMs: number): Promise<void> {
    const workflow = await prisma.workflow.findUnique({
      where: { id: workflowId },
      select: { executionCount: true, successCount: true, failureCount: true, avgDurationMs: true },
    });

    if (!workflow) return;

    const newExecutionCount = workflow.executionCount + 1;
    const newSuccessCount = success ? workflow.successCount + 1 : workflow.successCount;
    const newFailureCount = success ? workflow.failureCount : workflow.failureCount + 1;
    const currentAvg = workflow.avgDurationMs || 0;
    const newAvgDuration = Math.round(
      ((currentAvg * workflow.executionCount) + durationMs) / newExecutionCount
    );

    await prisma.workflow.update({
      where: { id: workflowId },
      data: {
        executionCount: newExecutionCount,
        successCount: newSuccessCount,
        failureCount: newFailureCount,
        avgDurationMs: newAvgDuration,
      },
    });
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

export const orchestrationService = new OrchestrationService();
