import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { nanoid } from 'nanoid';
import * as crypto from 'crypto';
import { z } from 'zod';

const logger = createChildLogger('embedded-service');

export const EmbeddedEventTypeSchema = z.enum([
  'PAGE_VIEW', 'SEARCH', 'SKILL_VIEW', 'INSTALL', 'PURCHASE'
]);
export type EmbeddedEventType = z.infer<typeof EmbeddedEventTypeSchema>;

export interface CreateMarketplaceInput {
  name: string;
  description?: string;
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  customCss?: string;
  customDomain?: string;
  featuredSkills?: string[];
  excludedSkills?: string[];
  categoryFilter?: string[];
  enableSearch?: boolean;
  enableReviews?: boolean;
  enablePurchase?: boolean;
}

export interface MarketplaceConfig {
  id: string;
  slug: string;
  name: string;
  description?: string;
  branding: {
    logoUrl?: string;
    primaryColor: string;
    secondaryColor: string;
    customCss?: string;
  };
  customDomain?: string;
  features: {
    search: boolean;
    reviews: boolean;
    purchase: boolean;
  };
  curation: {
    featuredSkills: string[];
    excludedSkills: string[];
    categoryFilter: string[];
  };
}

export interface EmbeddedSkillResult {
  id: string;
  name: string;
  description: string;
  version: string;
  category: string;
  downloadCount: number;
  avgRating?: number;
  pricingType: string;
  price?: number;
}

export class EmbeddedMarketplaceService {
  async createMarketplace(
    organizationId: string,
    input: CreateMarketplaceInput
  ): Promise<{ id: string; slug: string; apiKey: string }> {
    const slug = this.generateSlug(input.name);
    const apiKey = `emb_${nanoid(32)}`;
    const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');

    // Check for slug collision
    const existing = await prisma.embeddedMarketplace.findUnique({ where: { slug } });
    if (existing) {
      throw Errors.validation(`Marketplace with slug "${slug}" already exists`);
    }

    const marketplace = await prisma.embeddedMarketplace.create({
      data: {
        organizationId,
        name: input.name,
        slug,
        description: input.description,
        logoUrl: input.logoUrl,
        primaryColor: input.primaryColor || '#3B82F6',
        secondaryColor: input.secondaryColor || '#1F2937',
        customCss: input.customCss,
        customDomain: input.customDomain,
        featuredSkills: (input.featuredSkills || []) as Prisma.JsonArray,
        excludedSkills: (input.excludedSkills || []) as Prisma.JsonArray,
        categoryFilter: (input.categoryFilter || []) as Prisma.JsonArray,
        enableSearch: input.enableSearch ?? true,
        enableReviews: input.enableReviews ?? true,
        enablePurchase: input.enablePurchase ?? true,
        apiKey,
        apiKeyHash,
      },
    });

    logger.info({ marketplaceId: marketplace.id, organizationId }, 'Embedded marketplace created');

    return { id: marketplace.id, slug: marketplace.slug, apiKey };
  }

  async getMarketplace(slugOrId: string): Promise<MarketplaceConfig | null> {
    const marketplace = await prisma.embeddedMarketplace.findFirst({
      where: {
        OR: [{ id: slugOrId }, { slug: slugOrId }],
      },
    });

    if (!marketplace) return null;

    return {
      id: marketplace.id,
      slug: marketplace.slug,
      name: marketplace.name,
      description: marketplace.description || undefined,
      branding: {
        logoUrl: marketplace.logoUrl || undefined,
        primaryColor: marketplace.primaryColor,
        secondaryColor: marketplace.secondaryColor,
        customCss: marketplace.customCss || undefined,
      },
      customDomain: marketplace.customDomain || undefined,
      features: {
        search: marketplace.enableSearch,
        reviews: marketplace.enableReviews,
        purchase: marketplace.enablePurchase,
      },
      curation: {
        featuredSkills: marketplace.featuredSkills as string[],
        excludedSkills: marketplace.excludedSkills as string[],
        categoryFilter: marketplace.categoryFilter as string[],
      },
    };
  }

  async getMarketplaceByApiKey(apiKey: string): Promise<MarketplaceConfig | null> {
    const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
    
    const marketplace = await prisma.embeddedMarketplace.findFirst({
      where: { apiKeyHash },
    });

    if (!marketplace) return null;

    return this.getMarketplace(marketplace.id);
  }

  async listSkills(
    marketplaceSlug: string,
    options: { page?: number; limit?: number; search?: string; category?: string } = {}
  ): Promise<{ skills: EmbeddedSkillResult[]; total: number }> {
    const marketplace = await this.getMarketplace(marketplaceSlug);
    if (!marketplace) {
      throw Errors.notFound('Marketplace not found');
    }

    const { page = 1, limit = 20, search, category } = options;

    const where: Prisma.SkillWhereInput = {
      isPrivate: false,
      publishedAt: { not: null },
      isDeprecated: false,
    };

    // Apply marketplace curation
    if (marketplace.curation.excludedSkills.length > 0) {
      where.id = { notIn: marketplace.curation.excludedSkills };
    }

    if (marketplace.curation.categoryFilter.length > 0) {
      where.category = { in: marketplace.curation.categoryFilter as never[] };
    }

    if (category) {
      where.category = category as never;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { keywords: { hasSome: [search] } },
      ];
    }

    const [skills, total] = await Promise.all([
      prisma.skill.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { downloadCount: 'desc' },
        include: {
          versions: {
            orderBy: { publishedAt: 'desc' },
            take: 1,
            select: { version: true },
          },
        },
      }),
      prisma.skill.count({ where }),
    ]);

    // Sort featured skills to top
    const featuredSet = new Set(marketplace.curation.featuredSkills);
    const sortedSkills = [...skills].sort((a, b) => {
      const aFeatured = featuredSet.has(a.id);
      const bFeatured = featuredSet.has(b.id);
      if (aFeatured && !bFeatured) return -1;
      if (!aFeatured && bFeatured) return 1;
      return 0;
    });

    return {
      skills: sortedSkills.map(s => ({
        id: s.id,
        name: s.name,
        description: s.description,
        version: s.versions[0]?.version || '0.0.0',
        category: s.category,
        downloadCount: s.downloadCount,
        avgRating: s.avgRating ? Number(s.avgRating) : undefined,
        pricingType: s.pricingType,
        price: s.price ? Number(s.price) : undefined,
      })),
      total,
    };
  }

  async trackEvent(
    marketplaceId: string,
    eventType: EmbeddedEventType,
    context: { skillId?: string; userId?: string; referrer?: string; userAgent?: string }
  ): Promise<void> {
    await prisma.embeddedMarketplaceEvent.create({
      data: {
        marketplaceId,
        eventType,
        skillId: context.skillId,
        userId: context.userId,
        referrer: context.referrer,
        userAgent: context.userAgent,
      },
    });

    // Update counters
    if (eventType === 'PAGE_VIEW') {
      await prisma.embeddedMarketplace.update({
        where: { id: marketplaceId },
        data: { viewCount: { increment: 1 } },
      });
    } else if (eventType === 'INSTALL') {
      await prisma.embeddedMarketplace.update({
        where: { id: marketplaceId },
        data: { installCount: { increment: 1 } },
      });
    }
  }

  async getMarketplaceStats(marketplaceId: string): Promise<{
    viewCount: number;
    installCount: number;
    topSkills: Array<{ skillId: string; views: number }>;
  }> {
    const marketplace = await prisma.embeddedMarketplace.findUnique({
      where: { id: marketplaceId },
    });

    if (!marketplace) {
      throw Errors.notFound('Marketplace not found');
    }

    // Get top viewed skills
    const topSkillsRaw = await prisma.embeddedMarketplaceEvent.groupBy({
      by: ['skillId'],
      where: {
        marketplaceId,
        eventType: 'SKILL_VIEW',
        skillId: { not: null },
      },
      _count: true,
      orderBy: { _count: { skillId: 'desc' } },
      take: 10,
    });

    return {
      viewCount: marketplace.viewCount,
      installCount: marketplace.installCount,
      topSkills: topSkillsRaw.map(s => ({
        skillId: s.skillId!,
        views: s._count,
      })),
    };
  }

  async generateEmbedCode(marketplaceSlug: string): Promise<{
    iframe: string;
    script: string;
  }> {
    const marketplace = await this.getMarketplace(marketplaceSlug);
    if (!marketplace) {
      throw Errors.notFound('Marketplace not found');
    }

    const baseUrl = process.env.PUBLIC_URL || 'https://skillforge.dev';

    return {
      iframe: `<iframe src="${baseUrl}/embed/${marketplace.slug}" width="100%" height="600" frameborder="0"></iframe>`,
      script: `
<div id="skillforge-marketplace"></div>
<script src="${baseUrl}/embed.js"></script>
<script>
  SkillForge.init({
    container: '#skillforge-marketplace',
    marketplace: '${marketplace.slug}',
    theme: {
      primaryColor: '${marketplace.branding.primaryColor}',
      secondaryColor: '${marketplace.branding.secondaryColor}'
    }
  });
</script>
      `.trim(),
    };
  }

  // Webhook Management - Using in-memory store
  private webhookStore = new Map<string, WebhookRecord>();
  private webhookDeliveryStore = new Map<string, WebhookDeliveryRecord[]>();

  async registerWebhook(
    marketplaceId: string,
    input: WebhookRegistration
  ): Promise<{ id: string; secret: string }> {
    const marketplace = await prisma.embeddedMarketplace.findUnique({
      where: { id: marketplaceId },
    });

    if (!marketplace) {
      throw Errors.notFound('Marketplace not found');
    }

    const id = `wh_${nanoid(16)}`;
    const secret = `whsec_${nanoid(32)}`;
    const secretHash = crypto.createHash('sha256').update(secret).digest('hex');

    const webhook: WebhookRecord = {
      id,
      marketplaceId,
      url: input.url,
      events: input.events,
      secretHash,
      headers: input.headers || {},
      isActive: true,
      createdAt: new Date(),
      lastTriggeredAt: null,
      lastStatusCode: null,
      failureCount: 0,
    };

    this.webhookStore.set(id, webhook);

    logger.info({ webhookId: id, marketplaceId, events: input.events }, 'Webhook registered');

    return { id, secret };
  }

  async listWebhooks(marketplaceId: string): Promise<Array<{
    id: string;
    url: string;
    events: string[];
    isActive: boolean;
    lastTriggeredAt?: Date;
    lastStatusCode?: number;
  }>> {
    const webhooks = Array.from(this.webhookStore.values())
      .filter(w => w.marketplaceId === marketplaceId);

    return webhooks.map(w => ({
      id: w.id,
      url: w.url,
      events: w.events,
      isActive: w.isActive,
      lastTriggeredAt: w.lastTriggeredAt || undefined,
      lastStatusCode: w.lastStatusCode || undefined,
    }));
  }

  async updateWebhook(
    webhookId: string,
    updates: Partial<{ url: string; events: string[]; isActive: boolean }>
  ): Promise<void> {
    const webhook = this.webhookStore.get(webhookId);
    if (!webhook) {
      throw Errors.notFound('Webhook not found');
    }

    if (updates.url !== undefined) webhook.url = updates.url;
    if (updates.events !== undefined) webhook.events = updates.events as WebhookEventType[];
    if (updates.isActive !== undefined) webhook.isActive = updates.isActive;

    this.webhookStore.set(webhookId, webhook);
    logger.info({ webhookId, updates }, 'Webhook updated');
  }

  async deleteWebhook(webhookId: string): Promise<void> {
    this.webhookStore.delete(webhookId);
    this.webhookDeliveryStore.delete(webhookId);
    logger.info({ webhookId }, 'Webhook deleted');
  }

  async triggerWebhooks(
    marketplaceId: string,
    eventType: WebhookEventType,
    payload: Record<string, unknown>
  ): Promise<void> {
    const webhooks = Array.from(this.webhookStore.values())
      .filter(w => w.marketplaceId === marketplaceId && w.isActive);

    const relevantWebhooks = webhooks.filter(w => {
      return w.events.includes(eventType) || w.events.includes('*');
    });

    for (const webhook of relevantWebhooks) {
      this.sendWebhook(webhook, eventType, payload).catch(error => {
        logger.error({ webhookId: webhook.id, error }, 'Failed to send webhook');
      });
    }
  }

  private async sendWebhook(
    webhook: WebhookRecord,
    eventType: WebhookEventType,
    payload: Record<string, unknown>
  ): Promise<void> {
    const timestamp = Date.now();
    const body = JSON.stringify({
      id: `evt_${nanoid(16)}`,
      type: eventType,
      timestamp,
      data: payload,
    });

    // Generate signature
    const signature = crypto
      .createHmac('sha256', webhook.secretHash)
      .update(`${timestamp}.${body}`)
      .digest('hex');

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-SkillForge-Signature': `t=${timestamp},v1=${signature}`,
      'X-SkillForge-Event': eventType,
      ...webhook.headers,
    };

    const deliveryId = `del_${nanoid(16)}`;
    const delivery: WebhookDeliveryRecord = {
      id: deliveryId,
      webhookId: webhook.id,
      eventType,
      payload,
      statusCode: 0,
      responseBody: null,
      success: false,
      createdAt: new Date(),
    };

    try {
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers,
        body,
      });

      webhook.lastTriggeredAt = new Date();
      webhook.lastStatusCode = response.status;
      webhook.failureCount = response.ok ? 0 : webhook.failureCount + 1;
      this.webhookStore.set(webhook.id, webhook);

      delivery.statusCode = response.status;
      delivery.responseBody = await response.text().catch(() => null);
      delivery.success = response.ok;
      
      const deliveries = this.webhookDeliveryStore.get(webhook.id) || [];
      deliveries.unshift(delivery);
      this.webhookDeliveryStore.set(webhook.id, deliveries.slice(0, 100)); // Keep last 100

      if (!response.ok) {
        logger.warn({ webhookId: webhook.id, status: response.status }, 'Webhook delivery failed');
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      webhook.lastTriggeredAt = new Date();
      webhook.failureCount = webhook.failureCount + 1;
      this.webhookStore.set(webhook.id, webhook);

      delivery.responseBody = errorMessage;
      
      const deliveries = this.webhookDeliveryStore.get(webhook.id) || [];
      deliveries.unshift(delivery);
      this.webhookDeliveryStore.set(webhook.id, deliveries.slice(0, 100));

      throw error;
    }
  }

  async getWebhookDeliveries(
    webhookId: string,
    options: { page?: number; limit?: number } = {}
  ): Promise<{
    deliveries: Array<{
      id: string;
      eventType: string;
      statusCode: number;
      success: boolean;
      createdAt: Date;
    }>;
    total: number;
  }> {
    const { page = 1, limit = 20 } = options;
    const allDeliveries = this.webhookDeliveryStore.get(webhookId) || [];
    const start = (page - 1) * limit;
    const deliveries = allDeliveries.slice(start, start + limit);

    return {
      deliveries: deliveries.map(d => ({
        id: d.id,
        eventType: d.eventType,
        statusCode: d.statusCode,
        success: d.success,
        createdAt: d.createdAt,
      })),
      total: allDeliveries.length,
    };
  }

  async retryWebhook(deliveryId: string): Promise<void> {
    // Search for delivery in all webhooks
    for (const [webhookId, deliveries] of this.webhookDeliveryStore) {
      const delivery = deliveries.find(d => d.id === deliveryId);
      if (delivery) {
        const webhook = this.webhookStore.get(webhookId);
        if (!webhook) {
          throw Errors.notFound('Webhook not found');
        }
        await this.sendWebhook(webhook, delivery.eventType as WebhookEventType, delivery.payload);
        return;
      }
    }
    throw Errors.notFound('Webhook delivery not found');
  }

  // White-label theming
  async updateBranding(
    marketplaceId: string,
    branding: MarketplaceBranding
  ): Promise<void> {
    const data: Prisma.EmbeddedMarketplaceUpdateInput = {};

    if (branding.logoUrl !== undefined) data.logoUrl = branding.logoUrl;
    if (branding.primaryColor !== undefined) data.primaryColor = branding.primaryColor;
    if (branding.secondaryColor !== undefined) data.secondaryColor = branding.secondaryColor;
    if (branding.customCss !== undefined) data.customCss = branding.customCss;
    // Store faviconUrl and fontFamily as custom fields (schema may need update)
    // For now, we'll store them in the existing fields

    await prisma.embeddedMarketplace.update({
      where: { id: marketplaceId },
      data,
    });

    logger.info({ marketplaceId }, 'Marketplace branding updated');
  }

  async getThemePreview(marketplaceId: string): Promise<{
    css: string;
    previewUrl: string;
  }> {
    const marketplace = await prisma.embeddedMarketplace.findUnique({
      where: { id: marketplaceId },
    });

    if (!marketplace) {
      throw Errors.notFound('Marketplace not found');
    }

    const css = `
:root {
  --sf-primary: ${marketplace.primaryColor};
  --sf-secondary: ${marketplace.secondaryColor};
  --sf-font-family: system-ui, sans-serif;
}

.sf-marketplace {
  font-family: var(--sf-font-family);
}

.sf-btn-primary {
  background-color: var(--sf-primary);
  color: white;
}

.sf-btn-secondary {
  background-color: var(--sf-secondary);
  color: white;
}

${marketplace.customCss || ''}
    `.trim();

    const baseUrl = process.env.PUBLIC_URL || 'https://skillforge.dev';

    return {
      css,
      previewUrl: `${baseUrl}/embed/${marketplace.slug}?preview=true`,
    };
  }

  private generateSlug(name: string): string {
    return name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .substring(0, 64);
  }
}

// Types
export interface WebhookRegistration {
  url: string;
  events: WebhookEventType[];
  headers?: Record<string, string>;
}

export type WebhookEventType =
  | 'skill.viewed'
  | 'skill.installed'
  | 'skill.purchased'
  | 'search.performed'
  | 'marketplace.pageview'
  | '*';

export interface MarketplaceBranding {
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  fontFamily?: string;
  customCss?: string;
}

// In-memory webhook types
interface WebhookRecord {
  id: string;
  marketplaceId: string;
  url: string;
  events: WebhookEventType[];
  secretHash: string;
  headers: Record<string, string>;
  isActive: boolean;
  createdAt: Date;
  lastTriggeredAt: Date | null;
  lastStatusCode: number | null;
  failureCount: number;
}

interface WebhookDeliveryRecord {
  id: string;
  webhookId: string;
  eventType: string;
  payload: Record<string, unknown>;
  statusCode: number;
  responseBody: string | null;
  success: boolean;
  createdAt: Date;
}

export const embeddedMarketplaceService = new EmbeddedMarketplaceService();
