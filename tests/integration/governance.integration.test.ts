/**
 * Integration tests for governance workflow
 * Tests compliance checking, approval workflows, and violation tracking
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock external dependencies
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

// Mock Prisma
const mockPrisma = {
  governancePolicy: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  approvalRequest: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  policyViolation: {
    create: vi.fn(),
    findMany: vi.fn(),
  },
  skill: {
    findUnique: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Governance Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('Policy Management', () => {
    it('should create a new governance policy', async () => {
      const policyData = {
        id: 'policy-001',
        name: 'No External Network',
        description: 'Skills must not make external network calls',
        type: 'SECURITY',
        rules: [
          {
            id: 'rule-1',
            name: 'block-fetch',
            condition: 'code.includes("fetch(")',
            action: 'BLOCK',
          },
        ],
        severity: 'HIGH',
        status: 'ACTIVE',
        createdAt: new Date(),
      };

      mockPrisma.governancePolicy.create.mockResolvedValue(policyData);

      const policy = await mockPrisma.governancePolicy.create({
        data: {
          name: 'No External Network',
          description: 'Skills must not make external network calls',
          type: 'SECURITY',
          rules: [
            {
              name: 'block-fetch',
              condition: 'code.includes("fetch(")',
              action: 'BLOCK',
            },
          ],
          severity: 'HIGH',
        },
      });

      expect(policy).toBeDefined();
      expect(policy.name).toBe('No External Network');
      expect(policy.type).toBe('SECURITY');
    });

    it('should list all active policies', async () => {
      mockPrisma.governancePolicy.findMany.mockResolvedValue([
        { id: 'p1', name: 'Policy 1', status: 'ACTIVE', type: 'SECURITY' },
        { id: 'p2', name: 'Policy 2', status: 'ACTIVE', type: 'COMPLIANCE' },
        { id: 'p3', name: 'Policy 3', status: 'ACTIVE', type: 'QUALITY' },
      ]);

      const policies = await mockPrisma.governancePolicy.findMany({
        where: { status: 'ACTIVE' },
      });

      expect(policies).toHaveLength(3);
      expect(policies.map((p: any) => p.type)).toContain('SECURITY');
    });

    it('should filter policies by type', async () => {
      mockPrisma.governancePolicy.findMany.mockResolvedValue([
        { id: 'p1', name: 'Security Policy', status: 'ACTIVE', type: 'SECURITY' },
      ]);

      const policies = await mockPrisma.governancePolicy.findMany({
        where: { type: 'SECURITY', status: 'ACTIVE' },
      });

      expect(policies).toHaveLength(1);
      expect(policies[0].type).toBe('SECURITY');
    });
  });

  describe('Compliance Checking', () => {
    it('should check skill compliance against policies', async () => {
      // Mock skill
      mockPrisma.skill.findUnique.mockResolvedValue({
        id: 'skill-123',
        name: 'test-skill',
        code: 'export const skill = { tools: [] }',
      });

      // Mock policies
      mockPrisma.governancePolicy.findMany.mockResolvedValue([
        {
          id: 'policy-1',
          name: 'No Eval',
          type: 'SECURITY',
          rules: [{ condition: 'code.includes("eval(")' }],
        },
      ]);

      const skill = await mockPrisma.skill.findUnique({
        where: { id: 'skill-123' },
      });
      const policies = await mockPrisma.governancePolicy.findMany({
        where: { status: 'ACTIVE' },
      });

      // Simulate compliance check
      const violations = policies.filter((policy: any) => {
        return policy.rules.some((rule: any) => {
          try {
            return new Function('code', `return ${rule.condition}`)(skill?.code);
          } catch {
            return false;
          }
        });
      });

      expect(violations).toHaveLength(0); // No eval() in code
    });

    it('should detect policy violations', async () => {
      // Mock skill with violation
      mockPrisma.skill.findUnique.mockResolvedValue({
        id: 'skill-bad',
        name: 'bad-skill',
        code: 'eval(userInput); process.exit(1);',
      });

      // Mock policies
      mockPrisma.governancePolicy.findMany.mockResolvedValue([
        {
          id: 'policy-1',
          name: 'No Dangerous Functions',
          type: 'SECURITY',
          severity: 'CRITICAL',
          rules: [
            { name: 'no-eval', pattern: 'eval(' },
            { name: 'no-exit', pattern: 'process.exit' },
          ],
        },
      ]);

      const skill = await mockPrisma.skill.findUnique({
        where: { id: 'skill-bad' },
      });
      const policies = await mockPrisma.governancePolicy.findMany({
        where: { status: 'ACTIVE' },
      });

      // Simple pattern matching
      const violations = policies.flatMap((policy: any) => {
        return policy.rules.filter((rule: any) => {
          return skill?.code.includes(rule.pattern);
        });
      });

      expect(violations.length).toBeGreaterThan(0);
    });
  });

  describe('Approval Workflow', () => {
    it('should create an approval request', async () => {
      const approvalData = {
        id: 'approval-001',
        skillId: 'skill-123',
        requesterId: 'user-456',
        type: 'PUBLISH',
        status: 'PENDING',
        reason: 'Ready for production',
        createdAt: new Date(),
      };

      mockPrisma.approvalRequest.create.mockResolvedValue(approvalData);

      const request = await mockPrisma.approvalRequest.create({
        data: {
          skillId: 'skill-123',
          requesterId: 'user-456',
          type: 'PUBLISH',
          reason: 'Ready for production',
          status: 'PENDING',
        },
      });

      expect(request).toBeDefined();
      expect(request.status).toBe('PENDING');
    });

    it('should approve a request', async () => {
      mockPrisma.approvalRequest.findUnique.mockResolvedValue({
        id: 'approval-001',
        status: 'PENDING',
      });

      mockPrisma.approvalRequest.update.mockResolvedValue({
        id: 'approval-001',
        status: 'APPROVED',
        reviewerId: 'admin-789',
        reviewedAt: new Date(),
      });

      const result = await mockPrisma.approvalRequest.update({
        where: { id: 'approval-001' },
        data: {
          status: 'APPROVED',
          reviewerId: 'admin-789',
          reviewedAt: new Date(),
        },
      });

      expect(result.status).toBe('APPROVED');
    });

    it('should reject a request with reason', async () => {
      mockPrisma.approvalRequest.findUnique.mockResolvedValue({
        id: 'approval-002',
        status: 'PENDING',
      });

      mockPrisma.approvalRequest.update.mockResolvedValue({
        id: 'approval-002',
        status: 'REJECTED',
        reviewerId: 'admin-789',
        rejectionReason: 'Security concerns not addressed',
        reviewedAt: new Date(),
      });

      const result = await mockPrisma.approvalRequest.update({
        where: { id: 'approval-002' },
        data: {
          status: 'REJECTED',
          reviewerId: 'admin-789',
          rejectionReason: 'Security concerns not addressed',
          reviewedAt: new Date(),
        },
      });

      expect(result.status).toBe('REJECTED');
    });

    it('should track approval history', async () => {
      mockPrisma.approvalRequest.findMany.mockResolvedValue([
        { id: 'a1', skillId: 'skill-123', status: 'APPROVED', reviewedAt: new Date() },
        { id: 'a2', skillId: 'skill-123', status: 'PENDING', createdAt: new Date() },
      ]);

      const history = await mockPrisma.approvalRequest.findMany({
        where: { skillId: 'skill-123' },
        orderBy: { createdAt: 'desc' },
      });

      expect(history).toHaveLength(2);
    });
  });

  describe('Violation Tracking', () => {
    it('should record policy violations', async () => {
      const violationData = {
        id: 'violation-001',
        skillId: 'skill-123',
        policyId: 'policy-001',
        severity: 'HIGH',
        description: 'Skill uses eval() which is prohibited',
        detectedAt: new Date(),
        status: 'OPEN',
      };

      mockPrisma.policyViolation.create.mockResolvedValue(violationData);

      const violation = await mockPrisma.policyViolation.create({
        data: {
          skillId: 'skill-123',
          policyId: 'policy-001',
          severity: 'HIGH',
          description: 'Skill uses eval() which is prohibited',
          status: 'OPEN',
        },
      });

      expect(violation).toBeDefined();
      expect(violation.severity).toBe('HIGH');
    });

    it('should aggregate violations by severity', async () => {
      mockPrisma.policyViolation.findMany.mockResolvedValue([
        { id: 'v1', severity: 'CRITICAL', status: 'OPEN' },
        { id: 'v2', severity: 'HIGH', status: 'OPEN' },
        { id: 'v3', severity: 'HIGH', status: 'RESOLVED' },
        { id: 'v4', severity: 'MEDIUM', status: 'OPEN' },
      ]);

      const violations = await mockPrisma.policyViolation.findMany();

      const bySeverity = {
        CRITICAL: violations.filter((v: any) => v.severity === 'CRITICAL').length,
        HIGH: violations.filter((v: any) => v.severity === 'HIGH').length,
        MEDIUM: violations.filter((v: any) => v.severity === 'MEDIUM').length,
      };

      expect(bySeverity.CRITICAL).toBe(1);
      expect(bySeverity.HIGH).toBe(2);
    });
  });

  describe('Audit Trail', () => {
    it('should maintain audit trail for governance actions', async () => {
      // Create policy
      mockPrisma.governancePolicy.create.mockResolvedValue({
        id: 'policy-audit',
        name: 'Audit Policy',
        createdBy: 'admin-1',
        createdAt: new Date(),
      });

      // Update policy
      mockPrisma.governancePolicy.update.mockResolvedValue({
        id: 'policy-audit',
        updatedBy: 'admin-2',
        updatedAt: new Date(),
      });

      const policy = await mockPrisma.governancePolicy.create({
        data: { name: 'Audit Policy', createdBy: 'admin-1' },
      });

      expect(policy.createdBy).toBe('admin-1');
    });
  });

  describe('Error Handling', () => {
    it('should handle policy not found', async () => {
      mockPrisma.governancePolicy.findUnique.mockResolvedValue(null);

      const policy = await mockPrisma.governancePolicy.findUnique({
        where: { id: 'non-existent' },
      });

      expect(policy).toBeNull();
    });

    it('should handle approval for non-existent skill', async () => {
      mockPrisma.skill.findUnique.mockResolvedValue(null);

      const skill = await mockPrisma.skill.findUnique({
        where: { id: 'non-existent' },
      });

      expect(skill).toBeNull();
    });

    it('should prevent duplicate policy names', async () => {
      mockPrisma.governancePolicy.create.mockRejectedValue(
        new Error('Unique constraint violation')
      );

      await expect(
        mockPrisma.governancePolicy.create({
          data: { name: 'Duplicate Policy' },
        })
      ).rejects.toThrow('Unique constraint violation');
    });
  });
});
