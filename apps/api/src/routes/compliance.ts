import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '@skillforge/database';
import { authenticate } from '../middleware/auth';
import { createAuditLog } from './audit';

// Validation schemas
const complianceMetadataSchema = z.object({
  // Security certifications
  certifications: z.array(z.enum([
    'SOC2_TYPE1',
    'SOC2_TYPE2',
    'ISO27001',
    'HIPAA',
    'GDPR',
    'PCI_DSS',
    'FedRAMP',
  ])).optional(),
  
  // Data handling
  dataHandling: z.object({
    collectsPersonalData: z.boolean(),
    dataResidency: z.array(z.string()).optional(), // e.g., ['US', 'EU']
    dataRetentionDays: z.number().optional(),
    encryptionAtRest: z.boolean().optional(),
    encryptionInTransit: z.boolean().optional(),
  }).optional(),
  
  // Support and SLA
  support: z.object({
    level: z.enum(['COMMUNITY', 'STANDARD', 'PREMIUM', 'ENTERPRISE']),
    responseTimeHours: z.number().optional(),
    availabilityPercent: z.number().min(0).max(100).optional(),
    supportChannels: z.array(z.enum(['EMAIL', 'CHAT', 'PHONE', 'SLACK'])).optional(),
  }).optional(),
  
  // Audit and logging
  auditCapabilities: z.object({
    activityLogging: z.boolean().optional(),
    accessLogging: z.boolean().optional(),
    auditExport: z.boolean().optional(),
    logRetentionDays: z.number().optional(),
  }).optional(),
  
  // Third-party dependencies
  dependencies: z.object({
    externalServices: z.array(z.string()).optional(),
    opensourceComponents: z.array(z.object({
      name: z.string(),
      license: z.string(),
      version: z.string().optional(),
    })).optional(),
  }).optional(),
  
  // Vulnerability assessment
  securityAssessment: z.object({
    lastAssessmentDate: z.string().datetime().optional(),
    assessmentType: z.enum(['AUTOMATED', 'MANUAL', 'PENETRATION_TEST']).optional(),
    knownVulnerabilities: z.number().optional(),
    criticalVulnerabilities: z.number().optional(),
  }).optional(),
});

const enterpriseRequirementsSchema = z.object({
  requiredCertifications: z.array(z.string()).optional(),
  minSupportLevel: z.enum(['COMMUNITY', 'STANDARD', 'PREMIUM', 'ENTERPRISE']).optional(),
  maxResponseTimeHours: z.number().optional(),
  requiredDataResidency: z.array(z.string()).optional(),
  requireEncryption: z.boolean().optional(),
  maxCriticalVulnerabilities: z.number().optional(),
  blockUnverifiedSkills: z.boolean().optional(),
});

const complianceRoutes: FastifyPluginAsync = async (fastify) => {
  // Get skill compliance metadata
  fastify.get<{
    Params: { skillName: string };
  }>('/skills/:skillName/compliance', async (request, reply) => {
    const { skillName } = request.params;

    const skill = await prisma.skill.findFirst({
      where: { name: skillName },
      select: {
        id: true,
        name: true,
        compliance: true,
        verified: true,
        securityScore: true,
        author: {
          select: {
            id: true,
            displayName: true,
          },
        },
      },
    });

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    const compliance = skill.compliance as Record<string, unknown> || {};

    return reply.send({
      skill: {
        id: skill.id,
        name: skill.name,
        verified: skill.verified,
        securityScore: skill.securityScore,
        author: skill.author,
      },
      compliance: {
        ...compliance,
        verificationStatus: skill.verified ? 'VERIFIED' : 'UNVERIFIED',
      },
    });
  });

  // Update skill compliance metadata (author only)
  fastify.put<{
    Params: { skillName: string };
    Body: z.infer<typeof complianceMetadataSchema>;
  }>('/skills/:skillName/compliance', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { skillName } = request.params;
    const body = complianceMetadataSchema.parse(request.body);
    const userId = request.user!.id;

    const skill = await prisma.skill.findFirst({
      where: { name: skillName },
    });

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    if (skill.authorId !== userId) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only the skill author can update compliance metadata',
      });
    }

    const updated = await prisma.skill.update({
      where: { id: skill.id },
      data: {
        compliance: body,
      },
    });

    return reply.send({
      message: 'Compliance metadata updated',
      compliance: updated.compliance,
    });
  });

  // Set enterprise compliance requirements for an organization
  fastify.get<{
    Params: { orgId: string };
  }>('/organizations/:orgId/compliance/requirements', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const userId = request.user!.id;

    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'You are not a member of this organization',
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
      select: {
        settings: true,
        billingPlan: true,
      },
    });

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    if (org.billingPlan !== 'ENTERPRISE') {
      return reply.send({
        requirements: null,
        message: 'Enterprise compliance requirements are available on Enterprise plan only',
      });
    }

    const settings = org.settings as { complianceRequirements?: unknown } || {};
    
    return reply.send({
      requirements: settings.complianceRequirements || {
        requiredCertifications: [],
        minSupportLevel: 'COMMUNITY',
        maxResponseTimeHours: null,
        requiredDataResidency: [],
        requireEncryption: false,
        maxCriticalVulnerabilities: null,
        blockUnverifiedSkills: false,
      },
    });
  });

  fastify.put<{
    Params: { orgId: string };
    Body: z.infer<typeof enterpriseRequirementsSchema>;
  }>('/organizations/:orgId/compliance/requirements', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const body = enterpriseRequirementsSchema.parse(request.body);
    const userId = request.user!.id;

    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || !['OWNER', 'ADMIN'].includes(member.role)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Admin access required',
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    if (org.billingPlan !== 'ENTERPRISE') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Enterprise compliance requirements are available on Enterprise plan only',
      });
    }

    const currentSettings = org.settings as Record<string, unknown> || {};
    const newSettings = {
      ...currentSettings,
      complianceRequirements: body,
    };

    await prisma.organization.update({
      where: { id: orgId },
      data: {
        settings: newSettings,
      },
    });

    // Audit log
    await createAuditLog({
      organizationId: orgId,
      userId,
      action: 'compliance.requirements.update',
      resourceType: 'organization',
      resourceId: orgId,
      metadata: { requirements: body },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      message: 'Compliance requirements updated',
      requirements: body,
    });
  });

  // Check if a skill meets organization compliance requirements
  fastify.get<{
    Params: { orgId: string; skillName: string };
  }>('/organizations/:orgId/compliance/check/:skillName', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, skillName } = request.params;
    const userId = request.user!.id;

    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'You are not a member of this organization',
      });
    }

    const [org, skill] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: orgId },
      }),
      prisma.skill.findFirst({
        where: { name: skillName },
      }),
    ]);

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    if (!skill) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Skill not found',
      });
    }

    // Get requirements
    const settings = org.settings as { complianceRequirements?: z.infer<typeof enterpriseRequirementsSchema> } || {};
    const requirements = settings.complianceRequirements || {};

    // Get skill compliance
    const skillCompliance = skill.compliance as z.infer<typeof complianceMetadataSchema> || {};

    // Check compliance
    const checks: Array<{
      requirement: string;
      met: boolean;
      details: string;
    }> = [];

    // Check certifications
    if (requirements.requiredCertifications?.length) {
      const skillCerts = skillCompliance.certifications || [];
      const missingCerts = requirements.requiredCertifications.filter(
        c => !skillCerts.includes(c as 'SOC2_TYPE1' | 'SOC2_TYPE2' | 'ISO27001' | 'HIPAA' | 'GDPR' | 'PCI_DSS' | 'FedRAMP')
      );
      checks.push({
        requirement: 'Certifications',
        met: missingCerts.length === 0,
        details: missingCerts.length > 0 
          ? `Missing: ${missingCerts.join(', ')}`
          : 'All required certifications present',
      });
    }

    // Check support level
    if (requirements.minSupportLevel) {
      const supportLevels = ['COMMUNITY', 'STANDARD', 'PREMIUM', 'ENTERPRISE'];
      const requiredIndex = supportLevels.indexOf(requirements.minSupportLevel);
      const actualLevel = skillCompliance.support?.level || 'COMMUNITY';
      const actualIndex = supportLevels.indexOf(actualLevel);
      checks.push({
        requirement: 'Support Level',
        met: actualIndex >= requiredIndex,
        details: `Required: ${requirements.minSupportLevel}, Actual: ${actualLevel}`,
      });
    }

    // Check response time
    if (requirements.maxResponseTimeHours && skillCompliance.support?.responseTimeHours) {
      const met = skillCompliance.support.responseTimeHours <= requirements.maxResponseTimeHours;
      checks.push({
        requirement: 'Response Time',
        met,
        details: `Max: ${requirements.maxResponseTimeHours}h, Actual: ${skillCompliance.support.responseTimeHours}h`,
      });
    }

    // Check data residency
    if (requirements.requiredDataResidency?.length && skillCompliance.dataHandling?.dataResidency) {
      const hasRequired = requirements.requiredDataResidency.every(
        r => skillCompliance.dataHandling!.dataResidency!.includes(r)
      );
      checks.push({
        requirement: 'Data Residency',
        met: hasRequired,
        details: `Required: ${requirements.requiredDataResidency.join(', ')}, Available: ${skillCompliance.dataHandling.dataResidency.join(', ')}`,
      });
    }

    // Check encryption
    if (requirements.requireEncryption && skillCompliance.dataHandling) {
      const hasEncryption = skillCompliance.dataHandling.encryptionAtRest && 
                           skillCompliance.dataHandling.encryptionInTransit;
      checks.push({
        requirement: 'Encryption',
        met: !!hasEncryption,
        details: hasEncryption 
          ? 'Encryption at rest and in transit enabled'
          : 'Missing required encryption',
      });
    }

    // Check vulnerabilities
    if (requirements.maxCriticalVulnerabilities !== undefined && 
        skillCompliance.securityAssessment?.criticalVulnerabilities !== undefined) {
      const met = skillCompliance.securityAssessment.criticalVulnerabilities <= requirements.maxCriticalVulnerabilities;
      checks.push({
        requirement: 'Critical Vulnerabilities',
        met,
        details: `Max: ${requirements.maxCriticalVulnerabilities}, Actual: ${skillCompliance.securityAssessment.criticalVulnerabilities}`,
      });
    }

    // Check verified status
    if (requirements.blockUnverifiedSkills) {
      checks.push({
        requirement: 'Verification Status',
        met: !!skill.verified,
        details: skill.verified ? 'Skill is verified' : 'Skill is not verified',
      });
    }

    const allMet = checks.every(c => c.met);
    const failedCount = checks.filter(c => !c.met).length;

    return reply.send({
      skill: {
        id: skill.id,
        name: skill.name,
      },
      compliance: {
        meetsRequirements: allMet,
        checks,
        summary: allMet 
          ? 'Skill meets all compliance requirements'
          : `Skill fails ${failedCount} compliance requirement(s)`,
      },
    });
  });

  // Get compliance report for all approved skills in an organization
  fastify.get<{
    Params: { orgId: string };
  }>('/organizations/:orgId/compliance/report', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const userId = request.user!.id;

    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || !['OWNER', 'ADMIN'].includes(member.role)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Admin access required',
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: orgId },
    });

    if (!org || org.billingPlan !== 'ENTERPRISE') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Compliance reports are available on Enterprise plan only',
      });
    }

    // Get all approved skills with their compliance data
    const approvedSkills = await prisma.approvedSkill.findMany({
      where: { organizationId: orgId },
      include: {
        skill: {
          select: {
            id: true,
            name: true,
            compliance: true,
            verified: true,
            securityScore: true,
            author: {
              select: { displayName: true },
            },
          },
        },
      },
    });

    // Get requirements
    const settings = org.settings as { complianceRequirements?: Record<string, unknown> } || {};
    const requirements = settings.complianceRequirements || {};

    // Generate report
    const report = {
      generatedAt: new Date().toISOString(),
      organization: {
        id: org.id,
        name: org.name,
      },
      requirements,
      summary: {
        totalApprovedSkills: approvedSkills.length,
        verifiedSkills: approvedSkills.filter(a => a.skill.verified).length,
        avgSecurityScore: Math.round(
          approvedSkills.reduce((sum, a) => sum + (a.skill.securityScore || 0), 0) / 
          (approvedSkills.length || 1)
        ),
      },
      skills: approvedSkills.map(a => ({
        name: a.skill.name,
        verified: a.skill.verified,
        securityScore: a.skill.securityScore,
        author: a.skill.author,
        compliance: a.skill.compliance,
        approvedAt: a.createdAt,
      })),
    };

    return reply.send({ report });
  });
};

export default complianceRoutes;
