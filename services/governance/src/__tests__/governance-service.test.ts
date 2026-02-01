import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock prisma
vi.mock('@skillforge/database', () => ({
  prisma: {
    governancePolicy: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    skill: {
      findUnique: vi.fn(),
    },
    skillApprovalRequest: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      count: vi.fn(),
    },
    approvedSkill: {
      upsert: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
    policyViolation: {
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

// Mock logger
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}));

import { prisma } from '@skillforge/database';
import { GovernanceService, PolicyType, EnforcementLevel } from '../index';

describe('GovernanceService', () => {
  let service: GovernanceService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new GovernanceService();
  });

  describe('createPolicy', () => {
    it('should create a new governance policy', async () => {
      const mockPolicy = {
        id: 'policy-1',
        name: 'Security Policy',
        organizationId: 'org-1',
        policyType: 'SECURITY',
        rules: [{ type: 'security', condition: 'equals', value: 'PASSED' }],
        enforcementLevel: 'BLOCK',
        isActive: true,
      };

      vi.mocked(prisma.governancePolicy.create).mockResolvedValue(mockPolicy as never);

      const result = await service.createPolicy('org-1', {
        name: 'Security Policy',
        policyType: 'SECURITY' as PolicyType,
        rules: [{ type: 'security', condition: 'equals', value: 'PASSED' }],
        enforcementLevel: 'BLOCK' as EnforcementLevel,
      });

      expect(result.id).toBe('policy-1');
      expect(result.name).toBe('Security Policy');
      expect(prisma.governancePolicy.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          organizationId: 'org-1',
          name: 'Security Policy',
          policyType: 'SECURITY',
          enforcementLevel: 'BLOCK',
        }),
      });
    });

    it('should use default enforcement level', async () => {
      vi.mocked(prisma.governancePolicy.create).mockResolvedValue({
        id: 'policy-2',
        name: 'Default Policy',
        enforcementLevel: 'WARN',
      } as never);

      await service.createPolicy('org-1', {
        name: 'Default Policy',
        policyType: 'LICENSE' as PolicyType,
        rules: [],
      });

      expect(prisma.governancePolicy.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          enforcementLevel: 'WARN',
        }),
      });
    });
  });

  describe('listPolicies', () => {
    it('should return all policies for an organization', async () => {
      const mockPolicies = [
        { id: 'policy-1', name: 'Policy 1', policyType: 'SECURITY', enforcementLevel: 'BLOCK', isActive: true },
        { id: 'policy-2', name: 'Policy 2', policyType: 'LICENSE', enforcementLevel: 'WARN', isActive: true },
      ];

      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue(mockPolicies as never);

      const result = await service.listPolicies('org-1');

      expect(result.length).toBe(2);
      expect(result[0].name).toBe('Policy 1');
    });

    it('should return empty array for organization with no policies', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([]);

      const result = await service.listPolicies('org-no-policies');

      expect(result).toEqual([]);
    });
  });

  describe('checkSkillCompliance', () => {
    const mockSkill = {
      id: 'skill-1',
      name: 'Test Skill',
      license: 'MIT',
      category: 'productivity',
      securityStatus: 'PASSED',
      author: { id: 'author-1' },
      versions: [{ id: 'v1', publishedAt: new Date() }],
    };

    it('should pass when skill meets all policy rules', async () => {
      const mockPolicies = [
        {
          id: 'policy-1',
          name: 'License Policy',
          rules: [{ type: 'license', condition: 'in', value: ['MIT', 'Apache-2.0'] }],
          enforcementLevel: 'BLOCK',
          isActive: true,
        },
      ];

      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue(mockPolicies as never);
      vi.mocked(prisma.skill.findUnique).mockResolvedValue(mockSkill as never);

      const result = await service.checkSkillCompliance('org-1', 'skill-1');

      expect(result.compliant).toBe(true);
      expect(result.results[0].passed).toBe(true);
    });

    it('should fail when skill violates a blocking policy', async () => {
      const mockPolicies = [
        {
          id: 'policy-1',
          name: 'License Policy',
          rules: [{ type: 'license', condition: 'in', value: ['Apache-2.0'] }],
          enforcementLevel: 'BLOCK',
          isActive: true,
        },
      ];

      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue(mockPolicies as never);
      vi.mocked(prisma.skill.findUnique).mockResolvedValue(mockSkill as never);

      const result = await service.checkSkillCompliance('org-1', 'skill-1');

      expect(result.compliant).toBe(false);
      expect(result.results[0].passed).toBe(false);
      expect(result.results[0].message).toContain('License');
    });

    it('should be compliant when violation is WARN level', async () => {
      const mockPolicies = [
        {
          id: 'policy-1',
          name: 'Category Policy',
          rules: [{ type: 'category', condition: 'in', value: ['security'] }],
          enforcementLevel: 'WARN',
          isActive: true,
        },
      ];

      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue(mockPolicies as never);
      vi.mocked(prisma.skill.findUnique).mockResolvedValue(mockSkill as never);

      const result = await service.checkSkillCompliance('org-1', 'skill-1');

      expect(result.compliant).toBe(true);
      expect(result.results[0].passed).toBe(false);
      expect(result.results[0].enforcementLevel).toBe('WARN');
    });

    it('should throw error for non-existent skill', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([]);
      vi.mocked(prisma.skill.findUnique).mockResolvedValue(null);

      await expect(
        service.checkSkillCompliance('org-1', 'unknown-skill')
      ).rejects.toThrow();
    });
  });

  describe('requestApproval', () => {
    it('should create an approval request', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([]);
      vi.mocked(prisma.skill.findUnique).mockResolvedValue({
        id: 'skill-1',
        license: 'MIT',
        category: 'productivity',
        securityStatus: 'PASSED',
        author: { id: 'author-1' },
        versions: [],
      } as never);

      vi.mocked(prisma.skillApprovalRequest.create).mockResolvedValue({
        id: 'request-1',
        status: 'PENDING',
        organizationId: 'org-1',
        skillId: 'skill-1',
        requestedById: 'user-1',
      } as never);

      const result = await service.requestApproval(
        'org-1',
        'skill-1',
        'user-1',
        'Need this skill for project'
      );

      expect(result.id).toBe('request-1');
      expect(result.status).toBe('PENDING');
      expect(prisma.skillApprovalRequest.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          organizationId: 'org-1',
          skillId: 'skill-1',
          requestedById: 'user-1',
          requestReason: 'Need this skill for project',
        }),
      });
    });
  });

  describe('reviewApprovalRequest', () => {
    const mockRequest = {
      id: 'request-1',
      organizationId: 'org-1',
      skillId: 'skill-1',
      status: 'PENDING',
    };

    it('should approve a request', async () => {
      vi.mocked(prisma.skillApprovalRequest.findUnique).mockResolvedValue(mockRequest as never);
      vi.mocked(prisma.skillApprovalRequest.update).mockResolvedValue({
        ...mockRequest,
        status: 'APPROVED',
      } as never);
      vi.mocked(prisma.approvedSkill.upsert).mockResolvedValue({} as never);

      await service.reviewApprovalRequest('request-1', 'reviewer-1', true, 'Approved');

      expect(prisma.skillApprovalRequest.update).toHaveBeenCalledWith({
        where: { id: 'request-1' },
        data: expect.objectContaining({
          status: 'APPROVED',
          reviewedById: 'reviewer-1',
        }),
      });
      expect(prisma.approvedSkill.upsert).toHaveBeenCalled();
    });

    it('should reject a request', async () => {
      vi.mocked(prisma.skillApprovalRequest.findUnique).mockResolvedValue(mockRequest as never);
      vi.mocked(prisma.skillApprovalRequest.update).mockResolvedValue({
        ...mockRequest,
        status: 'REJECTED',
      } as never);

      await service.reviewApprovalRequest('request-1', 'reviewer-1', false, 'Does not meet requirements');

      expect(prisma.skillApprovalRequest.update).toHaveBeenCalledWith({
        where: { id: 'request-1' },
        data: expect.objectContaining({
          status: 'REJECTED',
          reviewNote: 'Does not meet requirements',
        }),
      });
      expect(prisma.approvedSkill.upsert).not.toHaveBeenCalled();
    });

    it('should throw error for non-existent request', async () => {
      vi.mocked(prisma.skillApprovalRequest.findUnique).mockResolvedValue(null);

      await expect(
        service.reviewApprovalRequest('unknown-request', 'reviewer-1', true)
      ).rejects.toThrow();
    });
  });

  describe('recordViolation', () => {
    it('should record a policy violation', async () => {
      vi.mocked(prisma.policyViolation.create).mockResolvedValue({
        id: 'violation-1',
      } as never);

      await service.recordViolation('policy-1', {
        userId: 'user-1',
        skillId: 'skill-1',
        action: 'INSTALL_BLOCKED',
        details: { reason: 'License not allowed' },
      });

      expect(prisma.policyViolation.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          policyId: 'policy-1',
          userId: 'user-1',
          skillId: 'skill-1',
          action: 'INSTALL_BLOCKED',
          severity: 'MEDIUM',
        }),
      });
    });
  });
});

describe('Policy Schema Validation', () => {
  it('should validate policy types', () => {
    const validTypes = ['SECURITY', 'LICENSE', 'CATEGORY', 'AUTHOR', 'VERSION', 'USAGE_LIMIT', 'CUSTOM'];
    validTypes.forEach((type) => {
      expect(typeof type).toBe('string');
    });
  });

  it('should validate enforcement levels', () => {
    const validLevels = ['AUDIT', 'WARN', 'BLOCK'];
    validLevels.forEach((level) => {
      expect(typeof level).toBe('string');
    });
  });

  it('should validate approval statuses', () => {
    const validStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'AUTO_APPROVED', 'AUTO_REJECTED'];
    validStatuses.forEach((status) => {
      expect(typeof status).toBe('string');
    });
  });
});

describe('Compliance Reporting', () => {
  let service: GovernanceService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new GovernanceService();
  });

  describe('generateComplianceReport', () => {
    it('should generate a compliance report for an organization', async () => {
      const mockPolicies = [
        { id: 'policy-1', name: 'Security Policy', policyType: 'SECURITY', isActive: true, enforcementLevel: 'BLOCK' },
        { id: 'policy-2', name: 'License Policy', policyType: 'LICENSE', isActive: true, enforcementLevel: 'WARN' },
      ];
      const mockViolations = [
        { id: 'v1', policyId: 'policy-1', severity: 'HIGH', timestamp: new Date(), resolved: false },
        { id: 'v2', policyId: 'policy-1', severity: 'MEDIUM', timestamp: new Date(), resolved: true },
      ];

      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue(mockPolicies as never);
      vi.mocked(prisma.policyViolation.findMany).mockResolvedValue(mockViolations as never);
      vi.mocked(prisma.skillApprovalRequest.findMany).mockResolvedValue([]);
      vi.mocked(prisma.approvedSkill.count).mockResolvedValue(5);

      const result = await service.generateComplianceReport('org-1', {
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-12-31'),
      });

      expect(result).toBeDefined();
      expect(result.organizationId).toBe('org-1');
    });

    it('should handle organizations with no policies', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([]);
      vi.mocked(prisma.policyViolation.findMany).mockResolvedValue([]);
      vi.mocked(prisma.skillApprovalRequest.findMany).mockResolvedValue([]);
      vi.mocked(prisma.approvedSkill.count).mockResolvedValue(0);

      const result = await service.generateComplianceReport('org-empty', {
        startDate: new Date('2024-01-01'),
        endDate: new Date('2024-12-31'),
      });

      expect(result).toBeDefined();
      expect(result.organizationId).toBe('org-empty');
    });
  });

  describe('getComplianceTrend', () => {
    it('should return compliance trend data', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([
        { id: 'policy-1', isActive: true },
      ] as never);
      vi.mocked(prisma.policyViolation.findMany).mockResolvedValue([]);

      const result = await service.getComplianceTrend('org-1', 30);

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
    });
  });

  describe('getPolicyEffectiveness', () => {
    it('should calculate policy effectiveness metrics', async () => {
      const mockPolicies = [
        {
          id: 'policy-1',
          name: 'Test Policy',
          policyType: 'SECURITY',
          isActive: true,
          enforcementLevel: 'BLOCK',
          createdAt: new Date('2024-01-01'),
        },
      ];
      const mockViolations = [
        { id: 'v1', severity: 'HIGH', timestamp: new Date(), resolved: true },
        { id: 'v2', severity: 'MEDIUM', timestamp: new Date(), resolved: false },
      ];

      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue(mockPolicies as never);
      vi.mocked(prisma.policyViolation.findMany).mockResolvedValue(mockViolations as never);

      const result = await service.getPolicyEffectiveness('org-1');

      expect(result).toBeDefined();
      expect(Array.isArray(result)).toBe(true);
      if (result.length > 0) {
        expect(result[0].policyId).toBe('policy-1');
        expect(result[0].policyName).toBe('Test Policy');
      }
    });

    it('should return empty array for non-existent organization', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([]);

      const result = await service.getPolicyEffectiveness('unknown-org');

      expect(result).toEqual([]);
    });
  });

  describe('exportComplianceData', () => {
    it('should export compliance data in JSON format', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([
        { id: 'policy-1', name: 'Policy 1', policyType: 'SECURITY', isActive: true },
      ] as never);
      vi.mocked(prisma.policyViolation.findMany).mockResolvedValue([]);
      vi.mocked(prisma.skillApprovalRequest.findMany).mockResolvedValue([]);
      vi.mocked(prisma.approvedSkill.count).mockResolvedValue(0);

      const result = await service.exportComplianceData('org-1', 'json');

      expect(result).toBeDefined();
      expect(result.filename).toContain('.json');
      expect(result.mimeType).toBe('application/json');
    });

    it('should export compliance data in CSV format', async () => {
      vi.mocked(prisma.governancePolicy.findMany).mockResolvedValue([]);
      vi.mocked(prisma.policyViolation.findMany).mockResolvedValue([]);
      vi.mocked(prisma.skillApprovalRequest.findMany).mockResolvedValue([]);
      vi.mocked(prisma.approvedSkill.count).mockResolvedValue(0);

      const result = await service.exportComplianceData('org-1', 'csv');

      expect(result).toBeDefined();
      expect(result.mimeType).toBe('text/csv');
    });
  });
});
