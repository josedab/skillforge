import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { prisma } from '@skillforge/database';
import { Errors } from '@skillforge/shared/errors';
import { authenticate } from '../middleware/auth';

// Mock payments service until we install the actual package
const paymentsService = {
  async createCheckoutSession(_params: {
    userId: string;
    userEmail: string;
    skillId: string;
    skillName: string;
    priceId: string;
    successUrl: string;
    cancelUrl: string;
  }) {
    return {
      id: `cs_${Math.random().toString(36).substring(7)}`,
      url: `https://checkout.stripe.com/c/pay/${Math.random().toString(36).substring(7)}`,
    };
  },
  async createBillingPortalSession(_customerId: string, _returnUrl: string) {
    return {
      url: `https://billing.stripe.com/p/session/${Math.random().toString(36).substring(7)}`,
    };
  },
  constructWebhookEvent(payload: string, _signature: string) {
    return JSON.parse(payload);
  },
  async handleWebhookEvent(event: { type: string }) {
    return { handled: true, action: event.type };
  },
  calculateCreatorPayout(amountInCents: number) {
    const platformFee = Math.round(amountInCents * 0.30);
    return { platformFee, creatorEarnings: amountInCents - platformFee };
  },
};

const createCheckoutSchema = z.object({
  skillId: z.string(),
  skillName: z.string(),
  priceId: z.string(),
});

const billingPortalSchema = z.object({
  customerId: z.string(),
});

// Usage tracking schema
const trackUsageSchema = z.object({
  skillId: z.string(),
  operation: z.string(),
  quantity: z.number().int().positive().default(1),
  computeMs: z.number().int().optional(),
  inputTokens: z.number().int().optional(),
  outputTokens: z.number().int().optional(),
  metadata: z.record(z.any()).optional(),
});

// Usage report schema
const usageReportSchema = z.object({
  skillId: z.string().optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
  groupBy: z.enum(['day', 'week', 'month', 'skill']).default('day'),
});

export async function paymentsRoutes(app: FastifyInstance): Promise<void> {
  // Create checkout session for purchasing a skill
  app.post('/checkout', {
    preHandler: authenticate,
    schema: {
      description: 'Create a Stripe checkout session',
      tags: ['Payments'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['skillId', 'skillName', 'priceId'],
        properties: {
          skillId: { type: 'string' },
          skillName: { type: 'string' },
          priceId: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            sessionId: { type: 'string' },
            url: { type: 'string' },
          },
        },
      },
    },
  }, async (request) => {
    const user = request.user!;
    const body = createCheckoutSchema.parse(request.body);

    const baseUrl = process.env.WEB_URL || 'http://localhost:3000';

    const session = await paymentsService.createCheckoutSession({
      userId: user.id,
      userEmail: user.email,
      skillId: body.skillId,
      skillName: body.skillName,
      priceId: body.priceId,
      successUrl: `${baseUrl}/dashboard/purchases?success=true&skill=${body.skillId}`,
      cancelUrl: `${baseUrl}/skills/${encodeURIComponent(body.skillName)}?cancelled=true`,
    });

    return {
      sessionId: session.id,
      url: session.url,
    };
  });

  // Create billing portal session for subscription management
  app.post('/billing-portal', {
    preHandler: authenticate,
    schema: {
      description: 'Create a Stripe billing portal session',
      tags: ['Payments'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['customerId'],
        properties: {
          customerId: { type: 'string' },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            url: { type: 'string' },
          },
        },
      },
    },
  }, async (request) => {
    const body = billingPortalSchema.parse(request.body);
    const baseUrl = process.env.WEB_URL || 'http://localhost:3000';

    const session = await paymentsService.createBillingPortalSession(
      body.customerId,
      `${baseUrl}/dashboard/billing`
    );

    return { url: session.url };
  });

  // Stripe webhook handler
  app.post('/webhook', {
    config: {
      rawBody: true,
    },
    schema: {
      description: 'Handle Stripe webhooks',
      tags: ['Payments'],
    },
  }, async (request, reply) => {
    const signature = request.headers['stripe-signature'] as string;
    
    if (!signature) {
      throw Errors.validation('Missing Stripe signature');
    }

    try {
      const rawBody = (request as unknown as { rawBody: string }).rawBody || JSON.stringify(request.body);
      const event = paymentsService.constructWebhookEvent(rawBody, signature);
      
      const result = await paymentsService.handleWebhookEvent(event);
      
      return reply.status(200).send({ received: true, ...result });
    } catch (err) {
      throw Errors.validation(`Webhook error: ${(err as Error).message}`);
    }
  });

  // Get user's purchases
  app.get('/purchases', {
    preHandler: authenticate,
    schema: {
      description: 'Get user purchases',
      tags: ['Payments'],
      security: [{ bearerAuth: [] }],
    },
  }, async () => {
    // In production, this would query the database with user ID
    return {
      purchases: [
        {
          id: 'purchase_1',
          skillId: 'skill_1',
          skillName: '@acme/jira-integration',
          amount: 29.99,
          currency: 'USD',
          status: 'active',
          type: 'subscription',
          createdAt: '2026-01-15T00:00:00Z',
          expiresAt: '2026-02-15T00:00:00Z',
        },
      ],
      total: 1,
    };
  });

  // Get creator earnings
  app.get('/earnings', {
    preHandler: authenticate,
    schema: {
      description: 'Get creator earnings summary',
      tags: ['Payments'],
      security: [{ bearerAuth: [] }],
    },
  }, async () => {
    // In production, this would query the database with user ID
    const totalGross = 500000; // $5000 in cents
    const { platformFee, creatorEarnings } = paymentsService.calculateCreatorPayout(totalGross);
    
    return {
      summary: {
        totalGross: totalGross / 100,
        platformFee: platformFee / 100,
        totalEarnings: creatorEarnings / 100,
        currency: 'USD',
        pendingPayout: creatorEarnings / 100,
        lastPayout: null,
      },
      recentTransactions: [
        {
          id: 'tx_1',
          skillName: '@yourname/api-connector',
          amount: 29.99,
          creatorShare: 20.99,
          type: 'subscription',
          createdAt: '2026-01-28T12:00:00Z',
        },
      ],
    };
  });

  // ============================================================================
  // Usage-Based Pricing Endpoints
  // ============================================================================

  // Get my usage across all skills
  app.get('/usage/me', {
    preHandler: authenticate,
    schema: {
      description: 'Get my usage across all skills',
      tags: ['Payments', 'Usage'],
      security: [{ bearerAuth: [] }],
      querystring: {
        type: 'object',
        properties: {
          period: { type: 'string', description: 'Billing period (e.g., 2025-07)' },
        },
      },
    },
  }, async (request) => {
    const user = request.user!;
    const { period } = request.query as { period?: string };
    
    // Default to current month
    const billingPeriod = period || new Date().toISOString().slice(0, 7);

    const usage = await prisma.usageRecord.groupBy({
      by: ['skillId'],
      where: {
        userId: user.id,
        billingPeriod,
      },
      _sum: {
        quantity: true,
        computeMs: true,
        inputTokens: true,
        outputTokens: true,
      },
      _count: true,
    });

    // Get skill names
    const skillIds = usage.map(u => u.skillId);
    const skills = await prisma.skill.findMany({
      where: { id: { in: skillIds } },
      select: { id: true, name: true },
    });
    const skillMap = new Map(skills.map(s => [s.id, s.name]));

    // Calculate estimated costs
    const usageWithCosts = await Promise.all(
      usage.map(async (u) => {
        const cost = await calculateUsageCost(u.skillId, u._sum.quantity || 0);
        return {
          skillId: u.skillId,
          skillName: skillMap.get(u.skillId),
          totalCalls: u._count,
          totalUnits: u._sum.quantity || 0,
          computeMs: u._sum.computeMs || 0,
          tokens: {
            input: u._sum.inputTokens || 0,
            output: u._sum.outputTokens || 0,
          },
          estimatedCost: cost,
        };
      })
    );

    const totalCost = usageWithCosts.reduce((sum, u) => sum + u.estimatedCost, 0);

    return {
      userId: user.id,
      billingPeriod,
      usage: usageWithCosts,
      summary: {
        totalSkills: usage.length,
        totalCalls: usage.reduce((sum, u) => sum + u._count, 0),
        totalUnits: usage.reduce((sum, u) => sum + (u._sum.quantity || 0), 0),
        estimatedTotal: totalCost,
        currency: 'USD',
      },
    };
  });

  // Get usage for a specific skill
  app.get('/usage/skills/:skillId', {
    preHandler: authenticate,
    schema: {
      description: 'Get usage breakdown for a specific skill',
      tags: ['Payments', 'Usage'],
      params: {
        type: 'object',
        properties: { skillId: { type: 'string' } },
        required: ['skillId'],
      },
    },
  }, async (request) => {
    const user = request.user!;
    const { skillId } = request.params as { skillId: string };

    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      select: { id: true, name: true, pricingType: true },
    });

    if (!skill) {
      throw Errors.notFound('Skill');
    }

    // Get current month's usage
    const billingPeriod = new Date().toISOString().slice(0, 7);
    
    const [usageByOperation, dailyUsage, quota] = await Promise.all([
      // Usage grouped by operation
      prisma.usageRecord.groupBy({
        by: ['operation'],
        where: {
          userId: user.id,
          skillId,
          billingPeriod,
        },
        _sum: { quantity: true },
        _count: true,
      }),
      // Daily usage trend
      prisma.$queryRaw`
        SELECT DATE(timestamp) as date, SUM(quantity) as total
        FROM "UsageRecord"
        WHERE "userId" = ${user.id} 
          AND "skillId" = ${skillId}
          AND "billingPeriod" = ${billingPeriod}
        GROUP BY DATE(timestamp)
        ORDER BY date
      ` as Promise<Array<{ date: Date; total: bigint }>>,
      // Get quota if exists
      prisma.usageQuota.findFirst({
        where: {
          userId: user.id,
          skillId,
          billingPeriod,
        },
      }),
    ]);

    const totalUnits = usageByOperation.reduce((sum, u) => sum + (u._sum.quantity || 0), 0);
    const estimatedCost = await calculateUsageCost(skillId, totalUnits);

    return {
      skill: {
        id: skill.id,
        name: skill.name,
        pricingType: skill.pricingType,
      },
      billingPeriod,
      usage: {
        byOperation: usageByOperation.map(u => ({
          operation: u.operation,
          calls: u._count,
          units: u._sum.quantity || 0,
        })),
        daily: dailyUsage.map(d => ({
          date: d.date,
          units: Number(d.total),
        })),
        total: {
          calls: usageByOperation.reduce((sum, u) => sum + u._count, 0),
          units: totalUnits,
        },
      },
      quota: quota ? {
        limit: quota.monthlyLimit,
        used: quota.currentUsage,
        remaining: quota.monthlyLimit - quota.currentUsage,
        percentUsed: Math.round((quota.currentUsage / quota.monthlyLimit) * 100),
        allowOverage: quota.allowOverage,
      } : null,
      estimatedCost,
    };
  });

  // Track usage (internal API for skill execution)
  app.post('/usage/track', {
    preHandler: authenticate,
    schema: {
      description: 'Record usage of a skill',
      tags: ['Payments', 'Usage'],
      body: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
          operation: { type: 'string' },
          quantity: { type: 'number' },
          computeMs: { type: 'number' },
          inputTokens: { type: 'number' },
          outputTokens: { type: 'number' },
          metadata: { type: 'object' },
        },
        required: ['skillId', 'operation'],
      },
    },
  }, async (request, reply) => {
    const user = request.user!;
    const data = trackUsageSchema.parse(request.body);
    const billingPeriod = new Date().toISOString().slice(0, 7);

    // Check quota
    const quota = await prisma.usageQuota.findFirst({
      where: {
        userId: user.id,
        skillId: data.skillId,
        billingPeriod,
      },
    });

    if (quota && !quota.allowOverage && quota.currentUsage + data.quantity > quota.monthlyLimit) {
      throw Errors.validation('Usage quota exceeded');
    }

    // Calculate cost
    const unitCost = await getUnitCost(data.skillId, data.quantity);
    const totalCost = unitCost * data.quantity;

    // Record usage
    const record = await prisma.usageRecord.create({
      data: {
        userId: user.id,
        skillId: data.skillId,
        operation: data.operation,
        quantity: data.quantity,
        computeMs: data.computeMs,
        inputTokens: data.inputTokens,
        outputTokens: data.outputTokens,
        billingPeriod,
        unitCost,
        totalCost,
        metadata: data.metadata || {},
      },
    });

    // Update quota if exists
    if (quota) {
      await prisma.usageQuota.update({
        where: { id: quota.id },
        data: {
          currentUsage: { increment: data.quantity },
        },
      });

      // Check if alert threshold reached
      if (quota.alertAt && !quota.alertSent) {
        const newUsage = quota.currentUsage + data.quantity;
        const percentUsed = (newUsage / quota.monthlyLimit) * 100;
        if (percentUsed >= quota.alertAt) {
          // In production, send alert notification
          await prisma.usageQuota.update({
            where: { id: quota.id },
            data: { alertSent: true },
          });
        }
      }
    }

    return reply.status(201).send({
      recorded: true,
      recordId: record.id,
      usage: {
        units: data.quantity,
        cost: totalCost,
      },
      quota: quota ? {
        remaining: quota.monthlyLimit - quota.currentUsage - data.quantity,
      } : null,
    });
  });

  // Generate usage report/invoice
  app.post('/billing/usage-report', {
    preHandler: authenticate,
    schema: {
      description: 'Generate a usage report for billing',
      tags: ['Payments', 'Usage'],
      body: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
          startDate: { type: 'string' },
          endDate: { type: 'string' },
          groupBy: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const user = request.user!;
    const params = usageReportSchema.parse(request.body || {});

    const endDate = params.endDate ? new Date(params.endDate) : new Date();
    const startDate = params.startDate 
      ? new Date(params.startDate)
      : new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);

    const where: any = {
      userId: user.id,
      timestamp: {
        gte: startDate,
        lte: endDate,
      },
    };

    if (params.skillId) {
      where.skillId = params.skillId;
    }

    const usage = await prisma.usageRecord.findMany({
      where,
      include: {
        skill: { select: { name: true } },
      },
      orderBy: { timestamp: 'asc' },
    });

    // Group by specified period
    const grouped = groupUsageData(usage, params.groupBy);

    // Calculate totals
    const totalUnits = usage.reduce((sum, u) => sum + u.quantity, 0);
    const totalCost = usage.reduce((sum, u) => sum + Number(u.totalCost || 0), 0);

    return {
      report: {
        userId: user.id,
        period: {
          start: startDate,
          end: endDate,
        },
        generatedAt: new Date(),
      },
      summary: {
        totalRecords: usage.length,
        totalUnits,
        totalCost,
        currency: 'USD',
      },
      breakdown: grouped,
      lineItems: usage.slice(0, 100).map(u => ({
        timestamp: u.timestamp,
        skillName: u.skill?.name,
        operation: u.operation,
        quantity: u.quantity,
        cost: Number(u.totalCost || 0),
      })),
    };
  });

  // Set up usage quota for a skill
  app.post('/usage/quotas', {
    preHandler: authenticate,
    schema: {
      description: 'Create or update usage quota for a skill',
      tags: ['Payments', 'Usage'],
      body: {
        type: 'object',
        properties: {
          skillId: { type: 'string' },
          monthlyLimit: { type: 'number' },
          alertAt: { type: 'number' },
          allowOverage: { type: 'boolean' },
        },
        required: ['skillId', 'monthlyLimit'],
      },
    },
  }, async (request) => {
    const user = request.user!;
    const { skillId, monthlyLimit, alertAt, allowOverage = false } = request.body as {
      skillId: string;
      monthlyLimit: number;
      alertAt?: number;
      allowOverage?: boolean;
    };

    const billingPeriod = new Date().toISOString().slice(0, 7);

    const quota = await prisma.usageQuota.upsert({
      where: {
        userId_skillId_billingPeriod: {
          userId: user.id,
          skillId,
          billingPeriod,
        },
      },
      create: {
        userId: user.id,
        skillId,
        billingPeriod,
        monthlyLimit,
        alertAt,
        allowOverage,
      },
      update: {
        monthlyLimit,
        alertAt,
        allowOverage,
      },
    });

    return {
      quota: {
        id: quota.id,
        skillId: quota.skillId,
        monthlyLimit: quota.monthlyLimit,
        currentUsage: quota.currentUsage,
        alertAt: quota.alertAt,
        allowOverage: quota.allowOverage,
      },
    };
  });

  // Get usage tiers for a skill
  app.get('/usage/tiers/:skillId', {
    schema: {
      description: 'Get usage pricing tiers for a skill',
      tags: ['Payments', 'Usage'],
      params: {
        type: 'object',
        properties: { skillId: { type: 'string' } },
        required: ['skillId'],
      },
    },
  }, async (request) => {
    const { skillId } = request.params as { skillId: string };

    const tiers = await prisma.usageTier.findMany({
      where: { skillId, isActive: true },
      orderBy: { minUnits: 'asc' },
    });

    return {
      skillId,
      tiers: tiers.map(t => ({
        name: t.name,
        minUnits: t.minUnits,
        maxUnits: t.maxUnits,
        unitPrice: Number(t.unitPrice),
        flatFee: t.flatFee ? Number(t.flatFee) : null,
        includedUnits: t.includedUnits,
      })),
    };
  });
}

// Helper functions

async function calculateUsageCost(skillId: string, units: number): Promise<number> {
  const tiers = await prisma.usageTier.findMany({
    where: { skillId, isActive: true },
    orderBy: { minUnits: 'asc' },
  });

  if (tiers.length === 0) {
    return 0; // Free skill
  }

  let totalCost = 0;
  let remainingUnits = units;

  for (const tier of tiers) {
    if (remainingUnits <= 0) break;

    // Add flat fee for first tier
    if (tier.flatFee && tier.minUnits === 0) {
      totalCost += Number(tier.flatFee);
      remainingUnits -= tier.includedUnits;
      if (remainingUnits <= 0) break;
    }

    const tierMax = tier.maxUnits ?? Infinity;
    const tierRange = tierMax - tier.minUnits;
    const unitsInTier = Math.min(remainingUnits, tierRange);

    totalCost += unitsInTier * Number(tier.unitPrice);
    remainingUnits -= unitsInTier;
  }

  return Math.round(totalCost * 100) / 100;
}

async function getUnitCost(skillId: string, currentUnits: number): Promise<number> {
  const tiers = await prisma.usageTier.findMany({
    where: { skillId, isActive: true },
    orderBy: { minUnits: 'asc' },
  });

  if (tiers.length === 0) {
    return 0;
  }

  // Find applicable tier
  for (let i = tiers.length - 1; i >= 0; i--) {
    if (currentUnits >= tiers[i].minUnits) {
      return Number(tiers[i].unitPrice);
    }
  }

  return Number(tiers[0].unitPrice);
}

function groupUsageData(
  usage: Array<any>,
  groupBy: string
): Array<{ period: string; units: number; cost: number; calls: number }> {
  const groups = new Map<string, { units: number; cost: number; calls: number }>();

  for (const record of usage) {
    let key: string;
    const date = new Date(record.timestamp);

    switch (groupBy) {
      case 'week':
        const weekStart = new Date(date);
        weekStart.setDate(date.getDate() - date.getDay());
        key = weekStart.toISOString().split('T')[0];
        break;
      case 'month':
        key = date.toISOString().slice(0, 7);
        break;
      case 'skill':
        key = record.skill?.name || record.skillId;
        break;
      default: // day
        key = date.toISOString().split('T')[0];
    }

    const current = groups.get(key) || { units: 0, cost: 0, calls: 0 };
    current.units += record.quantity;
    current.cost += Number(record.totalCost || 0);
    current.calls += 1;
    groups.set(key, current);
  }

  return Array.from(groups.entries()).map(([period, data]) => ({
    period,
    ...data,
  }));
}
