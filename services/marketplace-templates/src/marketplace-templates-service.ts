import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { v4 as uuidv4 } from 'uuid';

import {
  TemplateStatus,
  TemplateCategory,
  DeploymentStatus,
  HostingType,
  MarketplaceTemplate,
  TemplateFeature,
  TemplateRequirements,
  TemplatePricing,
  TemplateBranding,
  TemplateConfiguration,
  TemplateIntegration,
  MarketplaceDeployment,
  DeploymentBranding,
  DeploymentResources,
  DeploymentUsage,
  HealthStatus,
  ProvisioningStep,
  ProvisioningStatus,
  MarketplaceListing,
  Review,
  CreateTemplateInput,
  DeployTemplateInput,
  UpdateDeploymentInput,
  BUILTIN_TEMPLATES,
} from './types';

const logger = createChildLogger('marketplace-templates-service');

// In-memory provisioning status tracking
const provisioningJobs = new Map<string, ProvisioningStatus>();

export class MarketplaceTemplatesService {
  // ============================================================================
  // Template Management
  // ============================================================================

  async createTemplate(input: CreateTemplateInput): Promise<MarketplaceTemplate> {
    // Check slug uniqueness
    const existing = await prisma.marketplaceTemplate.findUnique({
      where: { slug: input.slug },
    });

    if (existing) {
      throw Errors.conflict('Template with this slug already exists');
    }

    const features: TemplateFeature[] = input.features.map((f, index) => ({
      id: `feature-${index}`,
      name: f.name,
      description: f.description,
      isIncluded: f.isIncluded,
      isPremium: f.isPremium,
      icon: f.icon,
    }));

    const template = await prisma.marketplaceTemplate.create({
      data: {
        slug: input.slug,
        name: input.name,
        description: input.description,
        shortDescription: input.shortDescription,
        category: input.category,
        status: 'DRAFT',
        version: '1.0.0',
        features: features as unknown as Prisma.JsonArray,
        requirements: input.requirements as unknown as Prisma.JsonObject,
        pricing: {} as Prisma.JsonObject,
        branding: {
          allowCustomLogo: true,
          allowCustomColors: true,
          allowCustomDomain: false,
          allowWhiteLabel: false,
          defaultPrimaryColor: '#3B82F6',
          defaultSecondaryColor: '#10B981',
        } as Prisma.JsonObject,
        configuration: {
          defaultSettings: {},
          customizableSettings: [],
          environmentVariables: [],
          requiredSecrets: [],
        } as Prisma.JsonObject,
        integrations: [],
        screenshots: [],
      },
    });

    logger.info({ templateId: template.id, slug: input.slug }, 'Template created');

    return this.mapTemplate(template);
  }

  async getTemplate(templateId: string): Promise<MarketplaceTemplate> {
    const template = await prisma.marketplaceTemplate.findUnique({
      where: { id: templateId },
    });

    if (!template) {
      throw Errors.notFound('Template not found');
    }

    return this.mapTemplate(template);
  }

  async getTemplateBySlug(slug: string): Promise<MarketplaceTemplate> {
    // Check built-in templates first
    const builtin = BUILTIN_TEMPLATES.find(t => t.slug === slug);
    if (builtin) {
      return {
        id: `builtin-${slug}`,
        ...builtin,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    }

    const template = await prisma.marketplaceTemplate.findUnique({
      where: { slug },
    });

    if (!template) {
      throw Errors.notFound('Template not found');
    }

    return this.mapTemplate(template);
  }

  async listTemplates(options: {
    category?: TemplateCategory;
    status?: TemplateStatus;
    search?: string;
    page?: number;
    limit?: number;
  } = {}): Promise<{ templates: MarketplaceTemplate[]; total: number }> {
    const where: Prisma.MarketplaceTemplateWhereInput = {};

    if (options.category) where.category = options.category;
    if (options.status) where.status = options.status;
    else where.status = 'PUBLISHED';

    if (options.search) {
      where.OR = [
        { name: { contains: options.search, mode: 'insensitive' } },
        { description: { contains: options.search, mode: 'insensitive' } },
      ];
    }

    const [templates, total] = await Promise.all([
      prisma.marketplaceTemplate.findMany({
        where,
        skip: ((options.page || 1) - 1) * (options.limit || 20),
        take: options.limit || 20,
        orderBy: { deploymentCount: 'desc' },
      }),
      prisma.marketplaceTemplate.count({ where }),
    ]);

    // Prepend built-in templates for published queries
    let result = templates.map(t => this.mapTemplate(t));
    if (!options.status || options.status === 'PUBLISHED') {
      const builtinTemplates = BUILTIN_TEMPLATES
        .filter(t => !options.category || t.category === options.category)
        .filter(t => !options.search || 
          t.name.toLowerCase().includes(options.search.toLowerCase()) ||
          t.description.toLowerCase().includes(options.search.toLowerCase())
        )
        .map(t => ({
          id: `builtin-${t.slug}`,
          ...t,
          createdAt: new Date(),
          updatedAt: new Date(),
        }));
      result = [...builtinTemplates, ...result];
    }

    return { templates: result, total: total + BUILTIN_TEMPLATES.length };
  }

  async publishTemplate(templateId: string): Promise<MarketplaceTemplate> {
    const template = await prisma.marketplaceTemplate.findUnique({
      where: { id: templateId },
    });

    if (!template) {
      throw Errors.notFound('Template not found');
    }

    // Validate template is complete
    const features = template.features as unknown as TemplateFeature[];
    if (!features || features.length === 0) {
      throw Errors.validation('Template must have at least one feature');
    }

    const updated = await prisma.marketplaceTemplate.update({
      where: { id: templateId },
      data: { status: 'PUBLISHED' },
    });

    logger.info({ templateId }, 'Template published');

    return this.mapTemplate(updated);
  }

  // ============================================================================
  // Deployment Management
  // ============================================================================

  async deployTemplate(userId: string, input: DeployTemplateInput): Promise<MarketplaceDeployment> {
    // Get template
    let template: MarketplaceTemplate;
    if (input.templateId.startsWith('builtin-')) {
      const slug = input.templateId.replace('builtin-', '');
      template = await this.getTemplateBySlug(slug);
    } else {
      template = await this.getTemplate(input.templateId);
    }

    // Verify organization access
    const orgMember = await prisma.organizationMember.findFirst({
      where: {
        organizationId: input.organizationId,
        userId,
        role: { in: ['OWNER', 'ADMIN'] },
      },
    });

    if (!orgMember) {
      throw Errors.forbidden('You must be an admin to deploy templates');
    }

    // Validate hosting type
    if (!template.requirements.hosting.includes(input.hosting)) {
      throw Errors.validation(`This template does not support ${input.hosting} hosting`);
    }

    // Create deployment
    const deployment = await prisma.marketplaceDeployment.create({
      data: {
        templateId: template.id,
        organizationId: input.organizationId,
        name: input.name,
        status: 'PENDING',
        version: template.version,
        hosting: input.hosting,
        region: input.region,
        domain: `${input.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}.skillforge.app`,
        customDomain: input.customDomain,
        branding: {
          name: input.branding?.name || input.name,
          logoUrl: input.branding?.logoUrl,
          primaryColor: input.branding?.primaryColor || template.branding.defaultPrimaryColor,
          secondaryColor: input.branding?.secondaryColor || template.branding.defaultSecondaryColor,
        } as Prisma.JsonObject,
        settings: (input.settings || {}) as Prisma.JsonObject,
        resources: {
          cpu: input.resources?.cpu || template.requirements.cpu,
          memory: input.resources?.memory || template.requirements.memory,
          storage: input.resources?.storage || template.requirements.storage,
          instances: input.resources?.instances || 1,
          autoScaling: input.resources?.autoScaling || false,
          minInstances: input.resources?.minInstances,
          maxInstances: input.resources?.maxInstances,
        } as Prisma.JsonObject,
        usage: {
          activeUsers: 0,
          totalUsers: 0,
          apiCalls: 0,
          storageUsed: 0,
          bandwidthUsed: 0,
          skillsInstalled: 0,
          period: { start: new Date(), end: new Date() },
        } as Prisma.JsonObject,
        healthStatus: {
          status: 'UNKNOWN',
          uptime: 0,
          responseTime: 0,
          lastCheckedAt: new Date(),
        } as Prisma.JsonObject,
      },
    });

    // Update template deployment count
    await prisma.marketplaceTemplate.update({
      where: { id: template.id },
      data: { deploymentCount: { increment: 1 } },
    }).catch(() => {
      // Built-in template, no record to update
    });

    // Start provisioning
    this.startProvisioning(deployment.id);

    logger.info({
      deploymentId: deployment.id,
      templateId: template.id,
      organizationId: input.organizationId,
    }, 'Template deployment started');

    return this.mapDeployment(deployment, template.name);
  }

  async getDeployment(deploymentId: string, userId: string): Promise<MarketplaceDeployment> {
    const deployment = await prisma.marketplaceDeployment.findUnique({
      where: { id: deploymentId },
      include: { organization: true },
    });

    if (!deployment) {
      throw Errors.notFound('Deployment not found');
    }

    // Verify access
    const hasAccess = await prisma.organizationMember.findFirst({
      where: {
        organizationId: deployment.organizationId,
        userId,
      },
    });

    if (!hasAccess) {
      throw Errors.forbidden('You do not have access to this deployment');
    }

    // Get template name
    let templateName = 'Unknown Template';
    try {
      const template = await this.getTemplate(deployment.templateId);
      templateName = template.name;
    } catch {
      // Built-in template
      const builtin = BUILTIN_TEMPLATES.find(t => `builtin-${t.slug}` === deployment.templateId);
      if (builtin) templateName = builtin.name;
    }

    return this.mapDeployment(deployment, templateName);
  }

  async getOrganizationDeployments(
    organizationId: string,
    userId: string
  ): Promise<MarketplaceDeployment[]> {
    // Verify access
    const hasAccess = await prisma.organizationMember.findFirst({
      where: { organizationId, userId },
    });

    if (!hasAccess) {
      throw Errors.forbidden('You do not have access to this organization');
    }

    const deployments = await prisma.marketplaceDeployment.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      deployments.map(async d => {
        let templateName = 'Unknown Template';
        try {
          const template = await this.getTemplate(d.templateId);
          templateName = template.name;
        } catch {
          const builtin = BUILTIN_TEMPLATES.find(t => `builtin-${t.slug}` === d.templateId);
          if (builtin) templateName = builtin.name;
        }
        return this.mapDeployment(d, templateName);
      })
    );
  }

  async updateDeployment(userId: string, input: UpdateDeploymentInput): Promise<MarketplaceDeployment> {
    const deployment = await this.getDeployment(input.deploymentId, userId);

    // Verify admin access
    const isAdmin = await prisma.organizationMember.findFirst({
      where: {
        organizationId: deployment.organizationId,
        userId,
        role: { in: ['OWNER', 'ADMIN'] },
      },
    });

    if (!isAdmin) {
      throw Errors.forbidden('Only admins can update deployments');
    }

    const updates: Prisma.MarketplaceDeploymentUpdateInput = {};

    if (input.branding) {
      const currentBranding = deployment.branding;
      updates.branding = {
        ...currentBranding,
        ...input.branding,
      } as Prisma.JsonObject;
    }

    if (input.settings) {
      updates.settings = {
        ...deployment.settings,
        ...input.settings,
      } as Prisma.JsonObject;
    }

    if (input.resources) {
      const currentResources = deployment.resources;
      updates.resources = {
        ...currentResources,
        ...input.resources,
      } as Prisma.JsonObject;
      updates.status = 'UPDATING';
    }

    const updated = await prisma.marketplaceDeployment.update({
      where: { id: input.deploymentId },
      data: updates,
    });

    logger.info({ deploymentId: input.deploymentId }, 'Deployment updated');

    return this.mapDeployment(updated, deployment.templateName);
  }

  async deleteDeployment(deploymentId: string, userId: string): Promise<void> {
    const deployment = await this.getDeployment(deploymentId, userId);

    // Verify owner access
    const isOwner = await prisma.organizationMember.findFirst({
      where: {
        organizationId: deployment.organizationId,
        userId,
        role: 'OWNER',
      },
    });

    if (!isOwner) {
      throw Errors.forbidden('Only owners can delete deployments');
    }

    await prisma.marketplaceDeployment.update({
      where: { id: deploymentId },
      data: { status: 'DELETED' },
    });

    logger.info({ deploymentId }, 'Deployment deleted');
  }

  // ============================================================================
  // Provisioning
  // ============================================================================

  async getProvisioningStatus(deploymentId: string, userId: string): Promise<ProvisioningStatus> {
    await this.getDeployment(deploymentId, userId);

    const status = provisioningJobs.get(deploymentId);
    if (!status) {
      return {
        deploymentId,
        status: 'ACTIVE',
        progress: 100,
        steps: [],
        startedAt: new Date(),
        completedAt: new Date(),
      };
    }

    return status;
  }

  private async startProvisioning(deploymentId: string): Promise<void> {
    const steps: ProvisioningStep[] = [
      { id: 'infra', name: 'Provision Infrastructure', status: 'PENDING', order: 1, description: 'Creating cloud resources' },
      { id: 'database', name: 'Setup Database', status: 'PENDING', order: 2, description: 'Initializing database' },
      { id: 'app', name: 'Deploy Application', status: 'PENDING', order: 3, description: 'Deploying application code' },
      { id: 'config', name: 'Configure Settings', status: 'PENDING', order: 4, description: 'Applying configuration' },
      { id: 'dns', name: 'Setup DNS', status: 'PENDING', order: 5, description: 'Configuring domain' },
      { id: 'ssl', name: 'Enable SSL', status: 'PENDING', order: 6, description: 'Installing SSL certificate' },
      { id: 'verify', name: 'Verify Deployment', status: 'PENDING', order: 7, description: 'Running health checks' },
    ];

    const status: ProvisioningStatus = {
      deploymentId,
      status: 'PROVISIONING',
      progress: 0,
      currentStep: steps[0].name,
      steps,
      estimatedTimeRemaining: 120,
      startedAt: new Date(),
    };

    provisioningJobs.set(deploymentId, status);

    // Simulate provisioning
    this.runProvisioning(deploymentId, steps);
  }

  private async runProvisioning(deploymentId: string, steps: ProvisioningStep[]): Promise<void> {
    const status = provisioningJobs.get(deploymentId);
    if (!status) return;

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];

      // Update step status
      step.status = 'IN_PROGRESS';
      step.startedAt = new Date();
      status.currentStep = step.name;
      status.progress = Math.round((i / steps.length) * 100);

      await prisma.marketplaceDeployment.update({
        where: { id: deploymentId },
        data: { status: 'PROVISIONING' },
      });

      // Simulate step execution
      await new Promise(resolve => setTimeout(resolve, 1000));

      // Mark step complete
      step.status = 'COMPLETED';
      step.completedAt = new Date();
    }

    // Provisioning complete
    status.status = 'ACTIVE';
    status.progress = 100;
    status.completedAt = new Date();
    status.currentStep = undefined;

    await prisma.marketplaceDeployment.update({
      where: { id: deploymentId },
      data: {
        status: 'ACTIVE',
        lastDeployedAt: new Date(),
        healthStatus: {
          status: 'HEALTHY',
          uptime: 100,
          responseTime: 50,
          lastCheckedAt: new Date(),
        } as Prisma.JsonObject,
      },
    });

    logger.info({ deploymentId }, 'Provisioning complete');
  }

  // ============================================================================
  // Marketplace Listings
  // ============================================================================

  async getListing(templateId: string): Promise<MarketplaceListing> {
    const template = templateId.startsWith('builtin-')
      ? await this.getTemplateBySlug(templateId.replace('builtin-', ''))
      : await this.getTemplate(templateId);

    const activeDeployments = await prisma.marketplaceDeployment.count({
      where: {
        templateId,
        status: 'ACTIVE',
      },
    });

    return {
      template,
      publisher: {
        id: 'skillforge',
        name: 'SkillForge',
        verified: true,
        logoUrl: 'https://skillforge.dev/logo.png',
      },
      stats: {
        deployments: template.deploymentCount,
        activeDeployments,
        rating: template.rating,
        reviews: template.reviewCount,
      },
      recentReviews: [], // Would fetch from reviews table
    };
  }

  // ============================================================================
  // Private Helpers
  // ============================================================================

  private mapTemplate(record: {
    id: string;
    slug: string;
    name: string;
    description: string;
    shortDescription: string;
    category: string;
    status: string;
    version: string;
    features: Prisma.JsonValue;
    requirements: Prisma.JsonValue;
    pricing: Prisma.JsonValue;
    branding: Prisma.JsonValue;
    configuration: Prisma.JsonValue;
    integrations: Prisma.JsonValue;
    screenshots: string[];
    demoUrl: string | null;
    documentationUrl: string | null;
    deploymentCount: number;
    rating: number;
    reviewCount: number;
    createdAt: Date;
    updatedAt: Date;
  }): MarketplaceTemplate {
    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      description: record.description,
      shortDescription: record.shortDescription,
      category: record.category as TemplateCategory,
      status: record.status as TemplateStatus,
      version: record.version,
      features: (record.features as TemplateFeature[]) || [],
      requirements: (record.requirements as TemplateRequirements) || { storage: 10, bandwidth: 100, cpu: 2, memory: 4, hosting: ['CLOUD'], authentication: ['API_KEY'] },
      pricing: (record.pricing as TemplatePricing) || { model: 'FREE', currency: 'USD', billingPeriod: 'MONTHLY' },
      branding: (record.branding as TemplateBranding) || { allowCustomLogo: false, allowCustomColors: false, allowCustomDomain: false, allowWhiteLabel: false, defaultPrimaryColor: '#3B82F6', defaultSecondaryColor: '#10B981' },
      configuration: (record.configuration as TemplateConfiguration) || { defaultSettings: {}, customizableSettings: [], environmentVariables: [], requiredSecrets: [] },
      integrations: (record.integrations as TemplateIntegration[]) || [],
      screenshots: record.screenshots,
      demoUrl: record.demoUrl || undefined,
      documentationUrl: record.documentationUrl || undefined,
      deploymentCount: record.deploymentCount,
      rating: record.rating,
      reviewCount: record.reviewCount,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  private mapDeployment(record: {
    id: string;
    templateId: string;
    organizationId: string;
    name: string;
    status: string;
    version: string;
    hosting: string;
    region: string | null;
    domain: string | null;
    customDomain: string | null;
    branding: Prisma.JsonValue;
    settings: Prisma.JsonValue;
    resources: Prisma.JsonValue;
    usage: Prisma.JsonValue;
    healthStatus: Prisma.JsonValue;
    lastDeployedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }, templateName: string): MarketplaceDeployment {
    return {
      id: record.id,
      templateId: record.templateId,
      templateName,
      organizationId: record.organizationId,
      name: record.name,
      status: record.status as DeploymentStatus,
      version: record.version,
      hosting: record.hosting as HostingType,
      region: record.region || undefined,
      domain: record.domain || undefined,
      customDomain: record.customDomain || undefined,
      branding: (record.branding as DeploymentBranding) || { name: record.name, primaryColor: '#3B82F6', secondaryColor: '#10B981' },
      settings: (record.settings as Record<string, unknown>) || {},
      resources: (record.resources as DeploymentResources) || { cpu: 2, memory: 4, storage: 10, instances: 1, autoScaling: false },
      usage: (record.usage as DeploymentUsage) || { activeUsers: 0, totalUsers: 0, apiCalls: 0, storageUsed: 0, bandwidthUsed: 0, skillsInstalled: 0, period: { start: new Date(), end: new Date() } },
      healthStatus: (record.healthStatus as HealthStatus) || { status: 'UNKNOWN', uptime: 0, responseTime: 0, lastCheckedAt: new Date() },
      lastDeployedAt: record.lastDeployedAt || undefined,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }
}

export const marketplaceTemplatesService = new MarketplaceTemplatesService();
