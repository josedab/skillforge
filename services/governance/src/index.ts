import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { z } from 'zod';

const logger = createChildLogger('governance-service');

// Types
export const PolicyTypeSchema = z.enum([
  'SECURITY', 'LICENSE', 'CATEGORY', 'AUTHOR', 'VERSION', 'USAGE_LIMIT', 'CUSTOM'
]);
export const EnforcementLevelSchema = z.enum(['AUDIT', 'WARN', 'BLOCK']);
export const ApprovalStatusSchema = z.enum([
  'PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'AUTO_APPROVED', 'AUTO_REJECTED'
]);

export type PolicyType = z.infer<typeof PolicyTypeSchema>;
export type EnforcementLevel = z.infer<typeof EnforcementLevelSchema>;
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export interface PolicyRule {
  type: string;
  condition: string;
  value: unknown;
}

export interface PolicyCheckResult {
  policyId: string;
  policyName: string;
  passed: boolean;
  message: string;
  enforcementLevel: EnforcementLevel;
}

export interface CreatePolicyInput {
  name: string;
  description?: string;
  policyType: PolicyType;
  rules: PolicyRule[];
  enforcementLevel?: EnforcementLevel;
}

export class GovernanceService {
  async createPolicy(
    organizationId: string,
    input: CreatePolicyInput
  ): Promise<{ id: string; name: string }> {
    const policy = await prisma.governancePolicy.create({
      data: {
        organizationId,
        name: input.name,
        description: input.description,
        policyType: input.policyType,
        rules: input.rules as unknown as Prisma.JsonObject,
        enforcementLevel: input.enforcementLevel || 'WARN',
      },
    });

    logger.info({ policyId: policy.id, organizationId }, 'Policy created');
    return { id: policy.id, name: policy.name };
  }

  async listPolicies(organizationId: string): Promise<Array<{
    id: string;
    name: string;
    policyType: string;
    enforcementLevel: string;
    isActive: boolean;
  }>> {
    const policies = await prisma.governancePolicy.findMany({
      where: { organizationId },
      select: {
        id: true,
        name: true,
        policyType: true,
        enforcementLevel: true,
        isActive: true,
      },
    });
    return policies;
  }

  async checkSkillCompliance(
    organizationId: string,
    skillId: string
  ): Promise<{ compliant: boolean; results: PolicyCheckResult[] }> {
    const policies = await prisma.governancePolicy.findMany({
      where: { organizationId, isActive: true },
    });

    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: {
        author: true,
        versions: { orderBy: { publishedAt: 'desc' }, take: 1 },
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill not found');
    }

    const results: PolicyCheckResult[] = [];

    for (const policy of policies) {
      const rules = policy.rules as unknown as PolicyRule[];
      let passed = true;
      let message = 'Passed';

      for (const rule of rules) {
        const checkResult = this.evaluateRule(rule, skill);
        if (!checkResult.passed) {
          passed = false;
          message = checkResult.message;
          break;
        }
      }

      results.push({
        policyId: policy.id,
        policyName: policy.name,
        passed,
        message,
        enforcementLevel: policy.enforcementLevel as EnforcementLevel,
      });
    }

    const blocked = results.some(r => !r.passed && r.enforcementLevel === 'BLOCK');
    return { compliant: !blocked, results };
  }

  async requestApproval(
    organizationId: string,
    skillId: string,
    requestedById: string,
    reason?: string
  ): Promise<{ id: string; status: string }> {
    // Check compliance first
    const compliance = await this.checkSkillCompliance(organizationId, skillId);

    const request = await prisma.skillApprovalRequest.create({
      data: {
        organizationId,
        skillId,
        requestedById,
        requestReason: reason,
        policyChecks: compliance.results as unknown as Prisma.JsonArray,
        securityCheck: compliance.compliant,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      },
    });

    logger.info({ requestId: request.id, skillId, organizationId }, 'Approval request created');
    return { id: request.id, status: request.status };
  }

  async reviewApprovalRequest(
    requestId: string,
    reviewerId: string,
    approved: boolean,
    note?: string
  ): Promise<void> {
    const request = await prisma.skillApprovalRequest.findUnique({
      where: { id: requestId },
    });

    if (!request) {
      throw Errors.notFound('Approval request not found');
    }

    await prisma.skillApprovalRequest.update({
      where: { id: requestId },
      data: {
        status: approved ? 'APPROVED' : 'REJECTED',
        reviewedById: reviewerId,
        reviewNote: note,
        reviewedAt: new Date(),
      },
    });

    if (approved) {
      // Add to approved skills
      await prisma.approvedSkill.upsert({
        where: {
          organizationId_skillId: {
            organizationId: request.organizationId,
            skillId: request.skillId,
          },
        },
        create: {
          organizationId: request.organizationId,
          skillId: request.skillId,
          approvedById: reviewerId,
          note,
        },
        update: {
          approvedById: reviewerId,
          note,
        },
      });
    }

    logger.info({ requestId, approved, reviewerId }, 'Approval request reviewed');
  }

  async recordViolation(
    policyId: string,
    context: { userId?: string; skillId?: string; action: string; details: Record<string, unknown> }
  ): Promise<void> {
    await prisma.policyViolation.create({
      data: {
        policyId,
        userId: context.userId,
        skillId: context.skillId,
        action: context.action,
        details: context.details as Prisma.JsonObject,
        severity: 'MEDIUM',
      },
    });
  }

  // Compliance Reporting Methods - Using in-memory store until Prisma schema updated

  async generateComplianceReport(
    organizationId: string,
    options: {
      startDate?: Date;
      endDate?: Date;
      includeDetails?: boolean;
    } = {}
  ): Promise<ComplianceReport> {
    const { startDate, endDate, includeDetails = false } = options;
    
    // Get all policies for the organization
    const policies = await prisma.governancePolicy.findMany({
      where: { organizationId },
    });

    // Get violations for the organization's policies
    const policyIds = policies.map(p => p.id);
    const violations = await prisma.policyViolation.findMany({
      where: {
        policyId: { in: policyIds },
        ...(startDate || endDate ? {
          timestamp: {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lte: endDate } : {}),
          },
        } : {}),
      },
      orderBy: { timestamp: 'desc' },
    });

    // Get approval requests
    const approvalRequests = await prisma.skillApprovalRequest.findMany({
      where: {
        organizationId,
        ...(startDate || endDate ? {
          createdAt: {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lte: endDate } : {}),
          },
        } : {}),
      },
      select: {
        id: true,
        status: true,
        createdAt: true,
        reviewedAt: true,
      },
    });

    // Get approved skills count
    const approvedSkillsCount = await prisma.approvedSkill.count({
      where: { organizationId },
    });

    // Build policy lookup
    const policyMap = new Map(policies.map(p => [p.id, p]));

    // Calculate metrics
    const totalViolations = violations.length;
    const violationsByPolicy: Record<string, number> = {};
    const violationsBySeverity: Record<string, number> = { LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 };
    const violationTrend: Array<{ date: string; count: number }> = [];

    for (const violation of violations) {
      const policy = policyMap.get(violation.policyId);
      const policyName = policy?.name || 'Unknown';
      violationsByPolicy[policyName] = (violationsByPolicy[policyName] || 0) + 1;
      violationsBySeverity[violation.severity] = (violationsBySeverity[violation.severity] || 0) + 1;
    }

    // Calculate daily trend
    const dailyCounts = new Map<string, number>();
    for (const violation of violations) {
      const dateKey = violation.timestamp.toISOString().split('T')[0];
      dailyCounts.set(dateKey, (dailyCounts.get(dateKey) || 0) + 1);
    }
    for (const [date, count] of dailyCounts.entries()) {
      violationTrend.push({ date, count });
    }
    violationTrend.sort((a, b) => a.date.localeCompare(b.date));

    // Approval workflow metrics
    const pendingApprovals = approvalRequests.filter(r => r.status === 'PENDING').length;
    const approvedCount = approvalRequests.filter(r => r.status === 'APPROVED').length;
    const rejectedCount = approvalRequests.filter(r => r.status === 'REJECTED').length;
    const avgApprovalTimeMs = this.calculateAvgApprovalTime(approvalRequests);

    // Compliance score (0-100)
    const totalPolicies = policies.length;
    const activePolicies = policies.filter(p => p.isActive).length;
    const violationsPerPolicy = totalPolicies > 0 ? totalViolations / totalPolicies : 0;
    const complianceScore = Math.max(0, Math.min(100, 100 - (violationsPerPolicy * 10)));

    // Prepare violation info for recommendations
    const violationsWithPolicyInfo = violations.map(v => ({
      severity: v.severity,
      policy: { policyType: policyMap.get(v.policyId)?.policyType || 'CUSTOM' },
    }));

    const report: ComplianceReport = {
      organizationId,
      generatedAt: new Date(),
      period: {
        startDate: startDate || new Date(0),
        endDate: endDate || new Date(),
      },
      summary: {
        complianceScore: Math.round(complianceScore),
        totalPolicies,
        activePolicies,
        totalViolations,
        approvedSkills: approvedSkillsCount,
        pendingApprovals,
      },
      violations: {
        byPolicy: Object.entries(violationsByPolicy).map(([policy, count]) => ({ policy, count })),
        bySeverity: violationsBySeverity,
        trend: violationTrend,
      },
      approvalWorkflow: {
        pending: pendingApprovals,
        approved: approvedCount,
        rejected: rejectedCount,
        averageApprovalTimeHours: avgApprovalTimeMs ? Math.round(avgApprovalTimeMs / (1000 * 60 * 60)) : null,
      },
      recommendations: this.generateRecommendations(violationsWithPolicyInfo, policies, complianceScore),
    };

    if (includeDetails) {
      report.violationDetails = violations.slice(0, 100).map(v => {
        const policy = policyMap.get(v.policyId);
        return {
          id: v.id,
          policyName: policy?.name || 'Unknown',
          policyType: policy?.policyType || 'CUSTOM',
          skillName: 'N/A', // Would need join query
          username: 'System', // Would need join query
          action: v.action,
          severity: v.severity,
          detectedAt: v.timestamp,
          resolved: v.resolved,
        };
      });
    }

    logger.info({ organizationId, totalViolations, complianceScore }, 'Compliance report generated');
    return report;
  }

  async getComplianceTrend(
    organizationId: string,
    days: number = 30
  ): Promise<Array<{ date: string; score: number; violations: number }>> {
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const policies = await prisma.governancePolicy.findMany({
      where: { organizationId },
      select: { id: true },
    });

    const violations = await prisma.policyViolation.findMany({
      where: {
        policyId: { in: policies.map(p => p.id) },
        timestamp: { gte: startDate },
      },
      select: { timestamp: true },
    });

    const dailyViolations = new Map<string, number>();
    for (let i = 0; i <= days; i++) {
      const date = new Date(startDate);
      date.setDate(date.getDate() + i);
      dailyViolations.set(date.toISOString().split('T')[0], 0);
    }

    for (const v of violations) {
      const dateKey = v.timestamp.toISOString().split('T')[0];
      if (dailyViolations.has(dateKey)) {
        dailyViolations.set(dateKey, dailyViolations.get(dateKey)! + 1);
      }
    }

    return Array.from(dailyViolations.entries()).map(([date, count]) => ({
      date,
      score: Math.max(0, 100 - count * 5),
      violations: count,
    }));
  }

  async getPolicyEffectiveness(organizationId: string): Promise<Array<{
    policyId: string;
    policyName: string;
    policyType: string;
    violationsBlocked: number;
    violationsAudited: number;
    effectivenessScore: number;
  }>> {
    const policies = await prisma.governancePolicy.findMany({
      where: { organizationId, isActive: true },
    });

    const results = [];
    
    for (const policy of policies) {
      const violations = await prisma.policyViolation.findMany({
        where: { policyId: policy.id },
        select: { severity: true, resolved: true },
      });
      
      const blocked = policy.enforcementLevel === 'BLOCK' ? violations.length : 0;
      const audited = policy.enforcementLevel === 'AUDIT' ? violations.length : 0;
      const resolved = violations.filter(v => v.resolved).length;
      const total = violations.length;
      
      const effectivenessScore = total > 0 
        ? Math.round((resolved / total) * 100)
        : 100;

      results.push({
        policyId: policy.id,
        policyName: policy.name,
        policyType: policy.policyType,
        violationsBlocked: blocked,
        violationsAudited: audited,
        effectivenessScore,
      });
    }

    return results;
  }

  async exportComplianceData(
    organizationId: string,
    format: 'json' | 'csv'
  ): Promise<{ data: string; filename: string; mimeType: string }> {
    const report = await this.generateComplianceReport(organizationId, { includeDetails: true });
    const timestamp = new Date().toISOString().split('T')[0];

    if (format === 'csv') {
      const headers = ['Date', 'Policy', 'Skill', 'User', 'Action', 'Severity', 'Resolved'];
      const rows = (report.violationDetails || []).map(v => [
        v.detectedAt.toISOString(),
        v.policyName,
        v.skillName,
        v.username,
        v.action,
        v.severity,
        v.resolved ? 'Yes' : 'No',
      ]);
      
      const csv = [
        headers.join(','),
        ...rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')),
      ].join('\n');

      return {
        data: csv,
        filename: `compliance-report-${timestamp}.csv`,
        mimeType: 'text/csv',
      };
    }

    return {
      data: JSON.stringify(report, null, 2),
      filename: `compliance-report-${timestamp}.json`,
      mimeType: 'application/json',
    };
  }

  private calculateAvgApprovalTime(
    requests: Array<{ createdAt: Date; reviewedAt: Date | null; status: string }>
  ): number | null {
    const reviewed = requests.filter(r => r.reviewedAt && (r.status === 'APPROVED' || r.status === 'REJECTED'));
    if (reviewed.length === 0) return null;
    
    const totalMs = reviewed.reduce((sum, r) => {
      return sum + (r.reviewedAt!.getTime() - r.createdAt.getTime());
    }, 0);
    
    return totalMs / reviewed.length;
  }

  private generateRecommendations(
    violations: Array<{ severity: string; policy: { policyType: string } }>,
    policies: Array<{ isActive: boolean; policyType: string }>,
    complianceScore: number
  ): string[] {
    const recommendations: string[] = [];

    if (complianceScore < 70) {
      recommendations.push('Critical: Compliance score is below 70%. Review and address high-severity violations immediately.');
    }

    const criticalCount = violations.filter(v => v.severity === 'CRITICAL').length;
    if (criticalCount > 0) {
      recommendations.push(`Address ${criticalCount} critical violation(s) as a priority.`);
    }

    const inactivePolicies = policies.filter(p => !p.isActive).length;
    if (inactivePolicies > 0) {
      recommendations.push(`${inactivePolicies} policies are inactive. Review and activate or remove them.`);
    }

    const securityViolations = violations.filter(v => v.policy.policyType === 'SECURITY').length;
    if (securityViolations > 5) {
      recommendations.push('High number of security violations detected. Consider strengthening security policies.');
    }

    if (recommendations.length === 0) {
      recommendations.push('Compliance is healthy. Continue monitoring for any new violations.');
    }

    return recommendations;
  }

  private evaluateRule(
    rule: PolicyRule,
    skill: { license: string; category: string; securityStatus: string; author: { id: string } }
  ): { passed: boolean; message: string } {
    switch (rule.type) {
      case 'license':
        const allowedLicenses = rule.value as string[];
        if (!allowedLicenses.includes(skill.license)) {
          return { passed: false, message: `License "${skill.license}" not allowed` };
        }
        break;
      case 'category':
        const allowedCategories = rule.value as string[];
        if (!allowedCategories.includes(skill.category)) {
          return { passed: false, message: `Category "${skill.category}" not allowed` };
        }
        break;
      case 'security':
        const requiredStatus = rule.value as string;
        if (skill.securityStatus !== requiredStatus && skill.securityStatus !== 'PASSED') {
          return { passed: false, message: `Security status must be ${requiredStatus}` };
        }
        break;
    }
    return { passed: true, message: 'Passed' };
  }
}

// Compliance Report Types
export interface ComplianceReport {
  organizationId: string;
  generatedAt: Date;
  period: {
    startDate: Date;
    endDate: Date;
  };
  summary: {
    complianceScore: number;
    totalPolicies: number;
    activePolicies: number;
    totalViolations: number;
    approvedSkills: number;
    pendingApprovals: number;
  };
  violations: {
    byPolicy: Array<{ policy: string; count: number }>;
    bySeverity: Record<string, number>;
    trend: Array<{ date: string; count: number }>;
  };
  approvalWorkflow: {
    pending: number;
    approved: number;
    rejected: number;
    averageApprovalTimeHours: number | null;
  };
  recommendations: string[];
  violationDetails?: Array<{
    id: string;
    policyName: string;
    policyType: string;
    skillName: string;
    username: string;
    action: string;
    severity: string;
    detectedAt: Date;
    resolved: boolean;
  }>;
}

export const governanceService = new GovernanceService();
