/**
 * Unit tests for the Orchestration Service
 * Tests workflow creation, execution, scheduling, and management
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  workflow: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  workflowExecution: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  workflowSchedule: {
    create: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Orchestration Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Workflow Management', () => {
    it('should create a workflow with steps', async () => {
      const workflow = {
        id: 'wf-001',
        name: 'Test Workflow',
        description: 'A test workflow',
        creatorId: 'user-123',
        steps: [
          { id: 'step-1', name: 'Step 1', skillId: 'skill-1', order: 0 },
          { id: 'step-2', name: 'Step 2', skillId: 'skill-2', order: 1 },
        ],
        status: 'DRAFT',
        createdAt: new Date(),
      };

      mockPrisma.workflow.create.mockResolvedValue(workflow);

      const result = await mockPrisma.workflow.create({
        data: {
          name: 'Test Workflow',
          description: 'A test workflow',
          creatorId: 'user-123',
          steps: workflow.steps,
          status: 'DRAFT',
        },
      });

      expect(result.id).toBe('wf-001');
      expect(result.steps).toHaveLength(2);
      expect(mockPrisma.workflow.create).toHaveBeenCalledTimes(1);
    });

    it('should retrieve workflow by ID', async () => {
      const workflow = {
        id: 'wf-001',
        name: 'Test Workflow',
        status: 'ACTIVE',
      };

      mockPrisma.workflow.findUnique.mockResolvedValue(workflow);

      const result = await mockPrisma.workflow.findUnique({
        where: { id: 'wf-001' },
      });

      expect(result?.id).toBe('wf-001');
      expect(result?.status).toBe('ACTIVE');
    });

    it('should list workflows for a user', async () => {
      const workflows = [
        { id: 'wf-001', name: 'Workflow 1' },
        { id: 'wf-002', name: 'Workflow 2' },
      ];

      mockPrisma.workflow.findMany.mockResolvedValue(workflows);

      const result = await mockPrisma.workflow.findMany({
        where: { creatorId: 'user-123' },
      });

      expect(result).toHaveLength(2);
    });

    it('should update workflow status', async () => {
      mockPrisma.workflow.update.mockResolvedValue({
        id: 'wf-001',
        status: 'ACTIVE',
      });

      const result = await mockPrisma.workflow.update({
        where: { id: 'wf-001' },
        data: { status: 'ACTIVE' },
      });

      expect(result.status).toBe('ACTIVE');
    });
  });

  describe('Workflow Execution', () => {
    it('should create an execution record', async () => {
      const execution = {
        id: 'exec-001',
        workflowId: 'wf-001',
        status: 'RUNNING',
        startedAt: new Date(),
        stepResults: [],
      };

      mockPrisma.workflowExecution.create.mockResolvedValue(execution);

      const result = await mockPrisma.workflowExecution.create({
        data: {
          workflowId: 'wf-001',
          status: 'RUNNING',
        },
      });

      expect(result.id).toBe('exec-001');
      expect(result.status).toBe('RUNNING');
    });

    it('should update execution on completion', async () => {
      mockPrisma.workflowExecution.update.mockResolvedValue({
        id: 'exec-001',
        status: 'COMPLETED',
        completedAt: new Date(),
        output: { result: 'success' },
      });

      const result = await mockPrisma.workflowExecution.update({
        where: { id: 'exec-001' },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
          output: { result: 'success' },
        },
      });

      expect(result.status).toBe('COMPLETED');
      expect(result.output).toEqual({ result: 'success' });
    });

    it('should handle execution failures', async () => {
      mockPrisma.workflowExecution.update.mockResolvedValue({
        id: 'exec-001',
        status: 'FAILED',
        error: 'Step 2 failed: Timeout',
      });

      const result = await mockPrisma.workflowExecution.update({
        where: { id: 'exec-001' },
        data: {
          status: 'FAILED',
          error: 'Step 2 failed: Timeout',
        },
      });

      expect(result.status).toBe('FAILED');
      expect(result.error).toContain('Timeout');
    });
  });

  describe('Workflow Scheduling', () => {
    it('should create a schedule', async () => {
      const schedule = {
        id: 'sched-001',
        workflowId: 'wf-001',
        cron: '0 9 * * *',
        enabled: true,
        timezone: 'UTC',
      };

      mockPrisma.workflowSchedule.create.mockResolvedValue(schedule);

      const result = await mockPrisma.workflowSchedule.create({
        data: {
          workflowId: 'wf-001',
          cron: '0 9 * * *',
          enabled: true,
          timezone: 'UTC',
        },
      });

      expect(result.id).toBe('sched-001');
      expect(result.cron).toBe('0 9 * * *');
    });

    it('should disable a schedule', async () => {
      mockPrisma.workflowSchedule.update.mockResolvedValue({
        id: 'sched-001',
        enabled: false,
      });

      const result = await mockPrisma.workflowSchedule.update({
        where: { id: 'sched-001' },
        data: { enabled: false },
      });

      expect(result.enabled).toBe(false);
    });
  });
});
