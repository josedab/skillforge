import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { randomBytes, createHmac } from 'crypto';
import { prisma, Prisma } from '@skillforge/database';
import { authenticate } from '../middleware/auth';
import { createAuditLog } from './audit';

// Webhook event types
export const WEBHOOK_EVENTS = {
  SKILL_PUBLISHED: 'skill.published',
  SKILL_UPDATED: 'skill.updated',
  SKILL_INSTALLED: 'skill.installed',
  SKILL_UNINSTALLED: 'skill.uninstalled',
  SKILL_DEPRECATED: 'skill.deprecated',
  SECURITY_ALERT: 'security.alert',
  REVIEW_CREATED: 'review.created',
  MEMBER_ADDED: 'organization.member.added',
  MEMBER_REMOVED: 'organization.member.removed',
} as const;

export type WebhookEventType = typeof WEBHOOK_EVENTS[keyof typeof WEBHOOK_EVENTS];

// Validation schemas
const createWebhookSchema = z.object({
  name: z.string().min(1).max(100),
  url: z.string().url(),
  events: z.array(z.string()).min(1),
  description: z.string().max(500).optional(),
  headers: z.record(z.string()).optional(),
});

const updateWebhookSchema = createWebhookSchema.partial().extend({
  isActive: z.boolean().optional(),
});

// Generate webhook secret
function generateWebhookSecret(): string {
  return `whsec_${randomBytes(32).toString('hex')}`;
}

// Generate webhook signature
export function generateWebhookSignature(payload: string, secret: string): string {
  const timestamp = Math.floor(Date.now() / 1000);
  const signedPayload = `${timestamp}.${payload}`;
  const signature = createHmac('sha256', secret)
    .update(signedPayload)
    .digest('hex');
  return `t=${timestamp},v1=${signature}`;
}

// Trigger webhook delivery
export async function triggerWebhook(
  eventType: WebhookEventType,
  organizationId: string,
  payload: Record<string, unknown>
): Promise<void> {
  // Find active webhooks subscribed to this event
  const webhooks = await prisma.webhook.findMany({
    where: {
      organizationId,
      isActive: true,
      events: { has: eventType },
    },
  });

  // Create delivery records
  for (const webhook of webhooks) {
    await prisma.webhookDelivery.create({
      data: {
        webhookId: webhook.id,
        eventType,
        payload: {
          event: eventType,
          timestamp: new Date().toISOString(),
          data: payload,
        } as Prisma.InputJsonValue,
        status: 'PENDING',
      },
    });
  }

  // In production, would queue deliveries for async processing
  // For now, we just create the records
}

// Process pending webhook deliveries (would be called by a worker)
export async function processWebhookDeliveries(): Promise<void> {
  const pendingDeliveries = await prisma.webhookDelivery.findMany({
    where: {
      status: { in: ['PENDING', 'RETRYING'] },
      OR: [
        { nextRetryAt: null },
        { nextRetryAt: { lte: new Date() } },
      ],
    },
    include: {
      webhook: true,
    },
    take: 100,
  });

  for (const delivery of pendingDeliveries) {
    try {
      const payloadStr = JSON.stringify(delivery.payload);
      const signature = generateWebhookSignature(payloadStr, delivery.webhook.secret);

      const customHeaders = delivery.webhook.headers as Record<string, string> || {};
      
      const response = await fetch(delivery.webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Event': delivery.eventType,
          'X-Webhook-Delivery': delivery.id,
          ...customHeaders,
        },
        body: payloadStr,
      });

      if (response.ok) {
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DELIVERED',
            statusCode: response.status,
            deliveredAt: new Date(),
          },
        });

        await prisma.webhook.update({
          where: { id: delivery.webhookId },
          data: {
            lastTriggeredAt: new Date(),
            failureCount: 0,
          },
        });
      } else {
        const responseBody = await response.text().catch(() => '');
        throw new Error(`HTTP ${response.status}: ${responseBody.slice(0, 500)}`);
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const newAttemptCount = delivery.attemptCount + 1;
      const maxAttempts = 5;

      if (newAttemptCount >= maxAttempts) {
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'FAILED',
            errorMessage,
            attemptCount: newAttemptCount,
          },
        });

        await prisma.webhook.update({
          where: { id: delivery.webhookId },
          data: {
            failureCount: { increment: 1 },
          },
        });
      } else {
        // Exponential backoff: 1min, 5min, 25min, 125min
        const retryDelay = Math.pow(5, newAttemptCount) * 60 * 1000;
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'RETRYING',
            errorMessage,
            attemptCount: newAttemptCount,
            nextRetryAt: new Date(Date.now() + retryDelay),
          },
        });
      }
    }
  }
}

const webhookRoutes: FastifyPluginAsync = async (fastify) => {
  // List webhooks for an organization
  fastify.get<{
    Params: { orgId: string };
  }>('/organizations/:orgId/webhooks', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const userId = request.user!.id;

    // Check user is admin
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

    const webhooks = await prisma.webhook.findMany({
      where: { organizationId: orgId },
      select: {
        id: true,
        name: true,
        url: true,
        events: true,
        isActive: true,
        description: true,
        lastTriggeredAt: true,
        failureCount: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return reply.send({ webhooks });
  });

  // Create a webhook
  fastify.post<{
    Params: { orgId: string };
    Body: z.infer<typeof createWebhookSchema>;
  }>('/organizations/:orgId/webhooks', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId } = request.params;
    const body = createWebhookSchema.parse(request.body);
    const userId = request.user!.id;

    // Check user is admin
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

    // Validate events
    const validEvents = Object.values(WEBHOOK_EVENTS);
    const invalidEvents = body.events.filter(e => !validEvents.includes(e as WebhookEventType));
    if (invalidEvents.length > 0) {
      return reply.status(400).send({
        error: 'Bad Request',
        message: `Invalid events: ${invalidEvents.join(', ')}`,
        validEvents,
      });
    }

    const secret = generateWebhookSecret();

    const webhook = await prisma.webhook.create({
      data: {
        organizationId: orgId,
        name: body.name,
        url: body.url,
        secret,
        events: body.events,
        description: body.description,
        headers: (body.headers || {}) as Prisma.InputJsonValue,
      },
    });

    await createAuditLog({
      organizationId: orgId,
      userId,
      action: 'webhook.created',
      resourceType: 'webhook',
      resourceId: webhook.id,
      metadata: { name: body.name, events: body.events },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.status(201).send({
      webhook: {
        id: webhook.id,
        name: webhook.name,
        url: webhook.url,
        events: webhook.events,
        isActive: webhook.isActive,
        secret, // Only returned once at creation
      },
    });
  });

  // Get webhook details
  fastify.get<{
    Params: { orgId: string; webhookId: string };
  }>('/organizations/:orgId/webhooks/:webhookId', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, webhookId } = request.params;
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

    const webhook = await prisma.webhook.findFirst({
      where: {
        id: webhookId,
        organizationId: orgId,
      },
      include: {
        deliveries: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            eventType: true,
            status: true,
            statusCode: true,
            attemptCount: true,
            deliveredAt: true,
            createdAt: true,
            errorMessage: true,
          },
        },
      },
    });

    if (!webhook) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Webhook not found',
      });
    }

    return reply.send({
      webhook: {
        id: webhook.id,
        name: webhook.name,
        url: webhook.url,
        events: webhook.events,
        isActive: webhook.isActive,
        description: webhook.description,
        headers: webhook.headers,
        lastTriggeredAt: webhook.lastTriggeredAt,
        failureCount: webhook.failureCount,
        createdAt: webhook.createdAt,
        recentDeliveries: webhook.deliveries,
      },
    });
  });

  // Update a webhook
  fastify.patch<{
    Params: { orgId: string; webhookId: string };
    Body: z.infer<typeof updateWebhookSchema>;
  }>('/organizations/:orgId/webhooks/:webhookId', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, webhookId } = request.params;
    const body = updateWebhookSchema.parse(request.body);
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

    const webhook = await prisma.webhook.findFirst({
      where: {
        id: webhookId,
        organizationId: orgId,
      },
    });

    if (!webhook) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Webhook not found',
      });
    }

    // Validate events if provided
    if (body.events) {
      const validEvents = Object.values(WEBHOOK_EVENTS);
      const invalidEvents = body.events.filter(e => !validEvents.includes(e as WebhookEventType));
      if (invalidEvents.length > 0) {
        return reply.status(400).send({
          error: 'Bad Request',
          message: `Invalid events: ${invalidEvents.join(', ')}`,
        });
      }
    }

    const updated = await prisma.webhook.update({
      where: { id: webhookId },
      data: {
        ...(body.name && { name: body.name }),
        ...(body.url && { url: body.url }),
        ...(body.events && { events: body.events }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.headers && { headers: body.headers as Prisma.InputJsonValue }),
        ...(body.isActive !== undefined && { isActive: body.isActive }),
      },
    });

    await createAuditLog({
      organizationId: orgId,
      userId,
      action: 'webhook.updated',
      resourceType: 'webhook',
      resourceId: webhookId,
      metadata: { updatedFields: Object.keys(body) },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      webhook: {
        id: updated.id,
        name: updated.name,
        url: updated.url,
        events: updated.events,
        isActive: updated.isActive,
      },
    });
  });

  // Delete a webhook
  fastify.delete<{
    Params: { orgId: string; webhookId: string };
  }>('/organizations/:orgId/webhooks/:webhookId', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, webhookId } = request.params;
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

    const webhook = await prisma.webhook.findFirst({
      where: {
        id: webhookId,
        organizationId: orgId,
      },
    });

    if (!webhook) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Webhook not found',
      });
    }

    await prisma.webhook.delete({
      where: { id: webhookId },
    });

    await createAuditLog({
      organizationId: orgId,
      userId,
      action: 'webhook.deleted',
      resourceType: 'webhook',
      resourceId: webhookId,
      metadata: { name: webhook.name },
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({ message: 'Webhook deleted' });
  });

  // Test a webhook
  fastify.post<{
    Params: { orgId: string; webhookId: string };
  }>('/organizations/:orgId/webhooks/:webhookId/test', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, webhookId } = request.params;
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

    const webhook = await prisma.webhook.findFirst({
      where: {
        id: webhookId,
        organizationId: orgId,
      },
    });

    if (!webhook) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Webhook not found',
      });
    }

    // Send test payload
    const testPayload = {
      event: 'webhook.test',
      timestamp: new Date().toISOString(),
      data: {
        message: 'This is a test webhook delivery',
        webhookId: webhook.id,
      },
    };

    const payloadStr = JSON.stringify(testPayload);
    const signature = generateWebhookSignature(payloadStr, webhook.secret);

    try {
      const customHeaders = webhook.headers as Record<string, string> || {};
      
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': signature,
          'X-Webhook-Event': 'webhook.test',
          ...customHeaders,
        },
        body: payloadStr,
      });

      const responseBody = await response.text().catch(() => '');

      return reply.send({
        success: response.ok,
        statusCode: response.status,
        responseBody: responseBody.slice(0, 1000),
      });
    } catch (error) {
      return reply.send({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  });

  // Regenerate webhook secret
  fastify.post<{
    Params: { orgId: string; webhookId: string };
  }>('/organizations/:orgId/webhooks/:webhookId/regenerate-secret', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const { orgId, webhookId } = request.params;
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
        message: 'Only organization owners can regenerate webhook secrets',
      });
    }

    const webhook = await prisma.webhook.findFirst({
      where: {
        id: webhookId,
        organizationId: orgId,
      },
    });

    if (!webhook) {
      return reply.status(404).send({
        error: 'Not Found',
        message: 'Webhook not found',
      });
    }

    const newSecret = generateWebhookSecret();

    await prisma.webhook.update({
      where: { id: webhookId },
      data: { secret: newSecret },
    });

    await createAuditLog({
      organizationId: orgId,
      userId,
      action: 'webhook.secret_regenerated',
      resourceType: 'webhook',
      resourceId: webhookId,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'],
    });

    return reply.send({
      secret: newSecret,
      message: 'Webhook secret regenerated. Update your integration immediately.',
    });
  });

  // Get available webhook events
  fastify.get('/webhook-events', async (_request, reply) => {
    return reply.send({
      events: Object.entries(WEBHOOK_EVENTS).map(([_key, value]) => ({
        name: value,
        description: getEventDescription(value),
      })),
    });
  });
};

function getEventDescription(event: string): string {
  const descriptions: Record<string, string> = {
    'skill.published': 'Triggered when a new skill version is published',
    'skill.updated': 'Triggered when skill metadata is updated',
    'skill.installed': 'Triggered when a skill is installed',
    'skill.uninstalled': 'Triggered when a skill is uninstalled',
    'skill.deprecated': 'Triggered when a skill is marked as deprecated',
    'security.alert': 'Triggered when a security vulnerability is detected',
    'review.created': 'Triggered when a new review is posted',
    'organization.member.added': 'Triggered when a member joins the organization',
    'organization.member.removed': 'Triggered when a member leaves the organization',
  };
  return descriptions[event] || 'No description available';
}

export default webhookRoutes;
