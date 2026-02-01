import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma, Prisma } from '@skillforge/database';
import { authenticate } from '../middleware/auth';

// Validation schemas
const auditQuerySchema = z.object({
  action: z.string().optional(),
  resourceType: z.string().optional(),
  resourceId: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  limit: z.coerce.number().min(1).max(100).default(50),
  cursor: z.string().optional(),
});

const createAuditLogSchema = z.object({
  action: z.string().min(1).max(100),
  resourceType: z.string().min(1).max(50),
  resourceId: z.string().optional(),
  metadata: z.record(z.unknown()).optional(),
});

// Audit action categories
export const AUDIT_ACTIONS = {
  // User actions
  USER_LOGIN: 'user.login',
  USER_LOGOUT: 'user.logout',
  USER_UPDATE: 'user.update',
  USER_DELETE: 'user.delete',
  
  // Skill actions
  SKILL_PUBLISH: 'skill.publish',
  SKILL_UPDATE: 'skill.update',
  SKILL_DELETE: 'skill.delete',
  SKILL_INSTALL: 'skill.install',
  SKILL_DEPRECATE: 'skill.deprecate',
  
  // Organization actions
  ORG_CREATE: 'organization.create',
  ORG_UPDATE: 'organization.update',
  ORG_DELETE: 'organization.delete',
  ORG_MEMBER_ADD: 'organization.member.add',
  ORG_MEMBER_REMOVE: 'organization.member.remove',
  ORG_MEMBER_ROLE_CHANGE: 'organization.member.role_change',
  
  // Approved skills
  APPROVED_SKILL_ADD: 'approved_skill.add',
  APPROVED_SKILL_REMOVE: 'approved_skill.remove',
  
  // SSO actions
  SSO_ENABLE: 'sso.enable',
  SSO_DISABLE: 'sso.disable',
  SSO_UPDATE: 'sso.update',
  
  // Security actions
  API_KEY_CREATE: 'api_key.create',
  API_KEY_REVOKE: 'api_key.revoke',
} as const;

// Helper to create audit log entry
export async function createAuditLog(params: {
  organizationId?: string;
  userId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
}) {
  return prisma.auditLog.create({
    data: {
      organizationId: params.organizationId,
      userId: params.userId,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      metadata: (params.metadata || {}) as Prisma.InputJsonValue,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    },
  });
}

const auditRoutes: FastifyPluginAsync = async (fastify) => {
  // Get audit logs for an organization (admin only)
  fastify.get<{
    Params: { orgId: string };
    Querystring: z.infer<typeof auditQuerySchema>;
  }>('/organizations/:orgId/audit-logs', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const query = auditQuerySchema.parse(request.query);
    const userId = request.user!.id;

    // Check user is admin or owner of org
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
        message: 'Only organization admins can view audit logs',
      });
    }

    // Build where clause
    const where: Record<string, unknown> = {
      organizationId: orgId,
    };

    if (query.action) {
      where.action = query.action;
    }

    if (query.resourceType) {
      where.resourceType = query.resourceType;
    }

    if (query.resourceId) {
      where.resourceId = query.resourceId;
    }

    if (query.startDate || query.endDate) {
      where.timestamp = {};
      if (query.startDate) {
        (where.timestamp as Record<string, Date>).gte = new Date(query.startDate);
      }
      if (query.endDate) {
        (where.timestamp as Record<string, Date>).lte = new Date(query.endDate);
      }
    }

    const logs = await prisma.auditLog.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            email: true,
          },
        },
      },
      orderBy: { timestamp: 'desc' },
      take: query.limit + 1,
      ...(query.cursor && { cursor: { id: query.cursor }, skip: 1 }),
    });

    const hasMore = logs.length > query.limit;
    const results = hasMore ? logs.slice(0, -1) : logs;
    const nextCursor = hasMore ? results[results.length - 1]?.id : undefined;

    return reply.send({
      logs: results,
      pagination: {
        hasMore,
        nextCursor,
      },
    });
  });

  // Get audit log summary/stats for an organization
  fastify.get<{
    Params: { orgId: string };
    Querystring: { days?: string };
  }>('/organizations/:orgId/audit-logs/summary', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const days = parseInt(request.query.days || '30', 10);
    const userId = request.user!.id;

    // Check user is admin or owner of org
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
        message: 'Only organization admins can view audit logs',
      });
    }

    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    // Get action counts
    const actionCounts = await prisma.auditLog.groupBy({
      by: ['action'],
      where: {
        organizationId: orgId,
        timestamp: { gte: startDate },
      },
      _count: { action: true },
      orderBy: { _count: { action: 'desc' } },
    });

    // Get recent activity by user
    const userActivity = await prisma.auditLog.groupBy({
      by: ['userId'],
      where: {
        organizationId: orgId,
        timestamp: { gte: startDate },
        userId: { not: null },
      },
      _count: { userId: true },
      orderBy: { _count: { userId: 'desc' } },
      take: 10,
    });

    // Get user details for activity
    const userIds = userActivity.map(u => u.userId).filter(Boolean) as string[];
    const users = await prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, displayName: true, email: true },
    });

    const userMap = new Map(users.map(u => [u.id, u]));

    // Get total count
    const totalCount = await prisma.auditLog.count({
      where: {
        organizationId: orgId,
        timestamp: { gte: startDate },
      },
    });

    return reply.send({
      summary: {
        totalEvents: totalCount,
        periodDays: days,
        actionBreakdown: actionCounts.map(a => ({
          action: a.action,
          count: a._count.action,
        })),
        topUsers: userActivity.map(u => ({
          user: userMap.get(u.userId!),
          actionCount: u._count.userId,
        })),
      },
    });
  });

  // Get my own audit log (what I've done)
  fastify.get<{
    Querystring: z.infer<typeof auditQuerySchema>;
  }>('/me/audit-logs', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const query = auditQuerySchema.parse(request.query);
    const userId = request.user!.id;

    const where: Record<string, unknown> = {
      userId,
    };

    if (query.action) {
      where.action = query.action;
    }

    if (query.resourceType) {
      where.resourceType = query.resourceType;
    }

    if (query.startDate || query.endDate) {
      where.timestamp = {};
      if (query.startDate) {
        (where.timestamp as Record<string, Date>).gte = new Date(query.startDate);
      }
      if (query.endDate) {
        (where.timestamp as Record<string, Date>).lte = new Date(query.endDate);
      }
    }

    const logs = await prisma.auditLog.findMany({
      where,
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
      orderBy: { timestamp: 'desc' },
      take: query.limit + 1,
      ...(query.cursor && { cursor: { id: query.cursor }, skip: 1 }),
    });

    const hasMore = logs.length > query.limit;
    const results = hasMore ? logs.slice(0, -1) : logs;
    const nextCursor = hasMore ? results[results.length - 1]?.id : undefined;

    return reply.send({
      logs: results,
      pagination: {
        hasMore,
        nextCursor,
      },
    });
  });

  // Create audit log (internal use, typically called from other routes)
  fastify.post<{
    Params: { orgId: string };
    Body: z.infer<typeof createAuditLogSchema>;
  }>('/organizations/:orgId/audit-logs', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const body = createAuditLogSchema.parse(request.body);
    const userId = request.user!.id;

    // Check user is member of org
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

    const log = await createAuditLog({
      organizationId: orgId,
      userId,
      action: body.action,
      resourceType: body.resourceType,
      resourceId: body.resourceId,
      metadata: body.metadata,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.status(201).send({ log });
  });

  // Export audit logs as CSV (enterprise feature)
  fastify.get<{
    Params: { orgId: string };
    Querystring: { startDate?: string; endDate?: string };
  }>('/organizations/:orgId/audit-logs/export', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const { startDate, endDate } = request.query;
    const userId = request.user!.id;

    // Check user is owner of org (export is owner-only)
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
        message: 'Only organization owners can export audit logs',
      });
    }

    // Check org has enterprise plan
    const org = await prisma.organization.findUnique({
      where: { id: orgId },
    });

    if (!org || org.billingPlan !== 'ENTERPRISE') {
      return reply.status(403).send({
        error: 'Forbidden',
        message: 'Audit log export is an enterprise feature',
      });
    }

    const where: Record<string, unknown> = {
      organizationId: orgId,
    };

    if (startDate || endDate) {
      where.timestamp = {};
      if (startDate) {
        (where.timestamp as Record<string, Date>).gte = new Date(startDate);
      }
      if (endDate) {
        (where.timestamp as Record<string, Date>).lte = new Date(endDate);
      }
    }

    const logs = await prisma.auditLog.findMany({
      where,
      include: {
        user: {
          select: {
            displayName: true,
            email: true,
          },
        },
      },
      orderBy: { timestamp: 'desc' },
    });

    // Build CSV
    const headers = ['Timestamp', 'User', 'Email', 'Action', 'Resource Type', 'Resource ID', 'IP Address', 'User Agent'];
    const rows = logs.map(log => [
      log.timestamp.toISOString(),
      log.user?.displayName || 'System',
      log.user?.email || '',
      log.action,
      log.resourceType,
      log.resourceId || '',
      log.ipAddress || '',
      log.userAgent || '',
    ]);

    const csv = [
      headers.join(','),
      ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    reply.header('Content-Type', 'text/csv');
    reply.header('Content-Disposition', `attachment; filename="audit-logs-${orgId}-${new Date().toISOString().split('T')[0]}.csv"`);
    return reply.send(csv);
  });
};

export default auditRoutes;
