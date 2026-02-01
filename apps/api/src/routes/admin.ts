import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '@skillforge/database';
import { authenticate } from '../middleware/auth';
import { createAuditLog, AUDIT_ACTIONS } from './audit';

// Validation schemas
const updateOrgSettingsSchema = z.object({
  // Security settings
  requireMfa: z.boolean().optional(),
  allowedEmailDomains: z.array(z.string()).optional(),
  ipAllowlist: z.array(z.string()).optional(),
  
  // Skill settings
  requireSkillApproval: z.boolean().optional(),
  allowPublicSkills: z.boolean().optional(),
  maxPrivateSkills: z.number().min(-1).optional(), // -1 for unlimited
  
  // Member settings
  maxMembers: z.number().min(-1).optional(),
  defaultMemberRole: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).optional(),
  allowSelfSignup: z.boolean().optional(),
  
  // Notification settings
  notifyOnNewMember: z.boolean().optional(),
  notifyOnSkillInstall: z.boolean().optional(),
  webhookUrl: z.string().url().optional().or(z.literal('')),
});

const inviteMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']).default('MEMBER'),
  message: z.string().max(500).optional(),
});

const bulkInviteSchema = z.object({
  invites: z.array(inviteMemberSchema).min(1).max(50),
});

const adminRoutes: FastifyPluginAsync = async (fastify) => {
  // Get organization admin dashboard summary
  fastify.get<{
    Params: { orgId: string };
  }>('/organizations/:orgId/admin/dashboard', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const userId = request.user!.id;

    // Check admin access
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

    const [
      org,
      memberCount,
      skillCount,
      recentAuditLogs,
      pendingInvites,
    ] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: orgId },
        select: {
          id: true,
          name: true,
          slug: true,
          billingPlan: true,
          ssoEnabled: true,
          settings: true,
          createdAt: true,
        },
      }),
      prisma.organizationMember.count({
        where: { organizationId: orgId },
      }),
      prisma.skill.count({
        where: { organizationId: orgId },
      }),
      prisma.auditLog.findMany({
        where: { organizationId: orgId },
        orderBy: { timestamp: 'desc' },
        take: 10,
        include: {
          user: { select: { displayName: true, email: true } },
        },
      }),
      // In production, would have an invites table
      Promise.resolve([]),
    ]);

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    // Get approved skills count
    const approvedSkillsCount = await prisma.approvedSkill.count({
      where: { organizationId: orgId },
    });

    // Get member breakdown by role
    const membersByRole = await prisma.organizationMember.groupBy({
      by: ['role'],
      where: { organizationId: orgId },
      _count: { role: true },
    });

    return reply.send({
      dashboard: {
        organization: org,
        stats: {
          totalMembers: memberCount,
          totalSkills: skillCount,
          approvedSkills: approvedSkillsCount,
          pendingInvites: pendingInvites.length,
        },
        memberBreakdown: membersByRole.map(m => ({
          role: m.role,
          count: m._count.role,
        })),
        recentActivity: recentAuditLogs,
        features: {
          ssoEnabled: org.ssoEnabled,
          isEnterprise: org.billingPlan === 'ENTERPRISE',
        },
      },
    });
  });

  // Get/Update organization settings
  fastify.get<{
    Params: { orgId: string };
  }>('/organizations/:orgId/admin/settings', {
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

    // Default settings
    const defaultSettings = {
      requireMfa: false,
      allowedEmailDomains: [],
      ipAllowlist: [],
      requireSkillApproval: false,
      allowPublicSkills: true,
      maxPrivateSkills: org.billingPlan === 'ENTERPRISE' ? -1 : 10,
      maxMembers: org.billingPlan === 'ENTERPRISE' ? -1 : 50,
      defaultMemberRole: 'MEMBER',
      allowSelfSignup: false,
      notifyOnNewMember: true,
      notifyOnSkillInstall: false,
      webhookUrl: '',
    };

    return reply.send({
      settings: {
        ...defaultSettings,
        ...(org.settings as Record<string, unknown> || {}),
      },
      plan: org.billingPlan,
    });
  });

  fastify.patch<{
    Params: { orgId: string };
    Body: z.infer<typeof updateOrgSettingsSchema>;
  }>('/organizations/:orgId/admin/settings', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const body = updateOrgSettingsSchema.parse(request.body);
    const userId = request.user!.id;

    const member = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!member || member.role !== 'OWNER') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only owners can modify organization settings',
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

    // Merge settings
    const currentSettings = org.settings as Record<string, unknown> || {};
    const newSettings = {
      ...currentSettings,
      ...body,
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
      action: AUDIT_ACTIONS.ORG_UPDATE,
      resourceType: 'organization',
      resourceId: orgId,
      metadata: { updatedSettings: Object.keys(body) },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      message: 'Settings updated successfully',
      settings: newSettings,
    });
  });

  // Invite member to organization
  fastify.post<{
    Params: { orgId: string };
    Body: z.infer<typeof inviteMemberSchema>;
  }>('/organizations/:orgId/admin/invite', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const body = inviteMemberSchema.parse(request.body);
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
        message: 'Admin access required to invite members',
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

    // Check domain restrictions
    const settings = org.settings as { allowedEmailDomains?: string[] } || {};
    if (settings.allowedEmailDomains?.length) {
      const emailDomain = body.email.split('@')[1];
      if (!settings.allowedEmailDomains.includes(emailDomain)) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: `Email domain ${emailDomain} is not allowed`,
        });
      }
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email: body.email },
    });

    if (existingUser) {
      // Check if already a member
      const existingMember = await prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: orgId,
            userId: existingUser.id,
          },
        },
      });

      if (existingMember) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: 'User is already a member of this organization',
        });
      }

      // Add existing user as member
      await prisma.organizationMember.create({
        data: {
          organizationId: orgId,
          userId: existingUser.id,
          role: body.role,
        },
      });

      // Audit log
      await createAuditLog({
        organizationId: orgId,
        userId,
        action: AUDIT_ACTIONS.ORG_MEMBER_ADD,
        resourceType: 'organization_member',
        resourceId: existingUser.id,
        metadata: { email: body.email, role: body.role },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });

      return reply.status(201).send({
        message: 'User added to organization',
        member: {
          userId: existingUser.id,
          email: existingUser.email,
          role: body.role,
        },
      });
    }

    // Would create pending invite in production
    // For now, just return success message
    return reply.status(201).send({
      message: 'Invitation sent',
      invite: {
        email: body.email,
        role: body.role,
        status: 'pending',
      },
    });
  });

  // Bulk invite members
  fastify.post<{
    Params: { orgId: string };
    Body: z.infer<typeof bulkInviteSchema>;
  }>('/organizations/:orgId/admin/invite/bulk', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const { invites } = bulkInviteSchema.parse(request.body);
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

    const results = {
      successful: [] as string[],
      failed: [] as { email: string; reason: string }[],
    };

    for (const invite of invites) {
      const existingUser = await prisma.user.findUnique({
        where: { email: invite.email },
      });

      if (existingUser) {
        const existingMember = await prisma.organizationMember.findUnique({
          where: {
            organizationId_userId: {
              organizationId: orgId,
              userId: existingUser.id,
            },
          },
        });

        if (existingMember) {
          results.failed.push({
            email: invite.email,
            reason: 'Already a member',
          });
          continue;
        }

        await prisma.organizationMember.create({
          data: {
            organizationId: orgId,
            userId: existingUser.id,
            role: invite.role,
          },
        });

        results.successful.push(invite.email);
      } else {
        // Would create pending invite
        results.successful.push(invite.email);
      }
    }

    // Audit log
    await createAuditLog({
      organizationId: orgId,
      userId,
      action: AUDIT_ACTIONS.ORG_MEMBER_ADD,
      resourceType: 'organization',
      resourceId: orgId,
      metadata: {
        bulkInvite: true,
        count: invites.length,
        successful: results.successful.length,
        failed: results.failed.length,
      },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      message: `Processed ${invites.length} invitations`,
      results,
    });
  });

  // Get organization members with detailed info
  fastify.get<{
    Params: { orgId: string };
    Querystring: { role?: string; search?: string; limit?: string; cursor?: string };
  }>('/organizations/:orgId/admin/members', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const { role, search, limit = '50', cursor } = request.query;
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

    const where: Record<string, unknown> = {
      organizationId: orgId,
    };

    if (role) {
      where.role = role;
    }

    if (search) {
      where.user = {
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
        ],
      };
    }

    const take = Math.min(parseInt(limit), 100);

    const members = await prisma.organizationMember.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            email: true,
            avatarUrl: true,
            createdAt: true,
          },
        },
      },
      orderBy: { joinedAt: 'desc' },
      take: take + 1,
      ...(cursor && { cursor: { id: cursor }, skip: 1 }),
    });

    const hasMore = members.length > take;
    const results = hasMore ? members.slice(0, -1) : members;
    const nextCursor = hasMore ? results[results.length - 1]?.id : undefined;

    return reply.send({
      members: results,
      pagination: {
        hasMore,
        nextCursor,
      },
    });
  });

  // Update member role
  fastify.patch<{
    Params: { orgId: string; memberId: string };
    Body: { role: string };
  }>('/organizations/:orgId/admin/members/:memberId', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, memberId } = request.params;
    const { role } = request.body;
    const userId = request.user!.id;

    if (!['ADMIN', 'MEMBER', 'VIEWER'].includes(role)) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'Invalid role. Must be ADMIN, MEMBER, or VIEWER',
      });
    }

    const currentMember = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!currentMember || currentMember.role !== 'OWNER') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Only owners can change member roles',
      });
    }

    const targetMember = await prisma.organizationMember.findUnique({
      where: { id: memberId },
      include: { user: { select: { email: true } } },
    });

    if (!targetMember || targetMember.organizationId !== orgId) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Member not found',
      });
    }

    if (targetMember.role === 'OWNER') {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'Cannot change owner role',
      });
    }

    await prisma.organizationMember.update({
      where: { id: memberId },
      data: { role: role as 'ADMIN' | 'MEMBER' | 'VIEWER' },
    });

    // Audit log
    await createAuditLog({
      organizationId: orgId,
      userId,
      action: AUDIT_ACTIONS.ORG_MEMBER_ROLE_CHANGE,
      resourceType: 'organization_member',
      resourceId: targetMember.userId,
      metadata: {
        email: targetMember.user.email,
        previousRole: targetMember.role,
        newRole: role,
      },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      message: 'Member role updated',
      member: {
        id: memberId,
        role,
      },
    });
  });

  // Remove member from organization
  fastify.delete<{
    Params: { orgId: string; memberId: string };
  }>('/organizations/:orgId/admin/members/:memberId', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, memberId } = request.params;
    const userId = request.user!.id;

    const currentMember = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: orgId,
          userId,
        },
      },
    });

    if (!currentMember || !['OWNER', 'ADMIN'].includes(currentMember.role)) {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Admin access required',
      });
    }

    const targetMember = await prisma.organizationMember.findUnique({
      where: { id: memberId },
      include: { user: { select: { email: true } } },
    });

    if (!targetMember || targetMember.organizationId !== orgId) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Member not found',
      });
    }

    if (targetMember.role === 'OWNER') {
      return reply.status(400).send({
        error: 'Bad Request',
        message: 'Cannot remove organization owner',
      });
    }

    // Admins can only remove members/viewers
    if (currentMember.role === 'ADMIN' && targetMember.role === 'ADMIN') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Admins cannot remove other admins',
      });
    }

    await prisma.organizationMember.delete({
      where: { id: memberId },
    });

    // Audit log
    await createAuditLog({
      organizationId: orgId,
      userId,
      action: AUDIT_ACTIONS.ORG_MEMBER_REMOVE,
      resourceType: 'organization_member',
      resourceId: targetMember.userId,
      metadata: { email: targetMember.user.email, role: targetMember.role },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      message: 'Member removed from organization',
    });
  });

  // Get organization usage/billing summary
  fastify.get<{
    Params: { orgId: string };
  }>('/organizations/:orgId/admin/usage', {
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

    if (!org) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Organization not found',
      });
    }

    const [memberCount, skillCount, approvedSkillCount] = await Promise.all([
      prisma.organizationMember.count({ where: { organizationId: orgId } }),
      prisma.skill.count({ where: { organizationId: orgId } }),
      prisma.approvedSkill.count({ where: { organizationId: orgId } }),
    ]);

    // Plan limits
    const planLimits = {
      FREE: { members: 5, privateSkills: 3, approvedSkills: 10 },
      PRO: { members: 25, privateSkills: 20, approvedSkills: 100 },
      ENTERPRISE: { members: -1, privateSkills: -1, approvedSkills: -1 },
    };

    const limits = planLimits[org.billingPlan as keyof typeof planLimits];

    return reply.send({
      usage: {
        members: {
          current: memberCount,
          limit: limits.members,
          percentage: limits.members === -1 ? 0 : Math.round((memberCount / limits.members) * 100),
        },
        privateSkills: {
          current: skillCount,
          limit: limits.privateSkills,
          percentage: limits.privateSkills === -1 ? 0 : Math.round((skillCount / limits.privateSkills) * 100),
        },
        approvedSkills: {
          current: approvedSkillCount,
          limit: limits.approvedSkills,
          percentage: limits.approvedSkills === -1 ? 0 : Math.round((approvedSkillCount / limits.approvedSkills) * 100),
        },
      },
      plan: org.billingPlan,
    });
  });
};

export default adminRoutes;
