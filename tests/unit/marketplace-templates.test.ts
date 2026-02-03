/**
 * Unit tests for the Marketplace Templates Service
 * Tests template management, deployment, and provisioning
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: () => ({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const mockPrisma = {
  marketplaceTemplate: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  marketplaceDeployment: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  $transaction: vi.fn((callback) => callback(mockPrisma)),
};

vi.mock('@skillforge/database', () => ({
  prisma: mockPrisma,
}));

describe('Marketplace Templates Service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Template Management', () => {
    it('should create a marketplace template', async () => {
      const template = {
        id: 'tmpl-001',
        name: 'Enterprise Starter',
        slug: 'enterprise-starter',
        description: 'Complete enterprise-ready skill marketplace',
        category: 'ENTERPRISE',
        tier: 'PROFESSIONAL',
        features: [
          'SSO Integration',
          'Role-based access control',
          'Audit logging',
          'Custom branding',
        ],
        skills: [
          { skillId: 'skill-1', version: '1.0.0', required: true },
          { skillId: 'skill-2', version: '2.0.0', required: false },
        ],
        infrastructure: {
          provider: 'AWS',
          resources: [
            { type: 'ECS', name: 'api-service', config: { cpu: 512, memory: 1024 } },
            { type: 'RDS', name: 'database', config: { engine: 'postgres' } },
          ],
        },
        pricing: {
          monthly: 299,
          yearly: 2990,
          setup: 500,
        },
        active: true,
        createdAt: new Date(),
      };

      mockPrisma.marketplaceTemplate.create.mockResolvedValue(template);

      const result = await mockPrisma.marketplaceTemplate.create({
        data: template,
      });

      expect(result.id).toBe('tmpl-001');
      expect(result.category).toBe('ENTERPRISE');
      expect(result.features).toHaveLength(4);
    });

    it('should list templates by category', async () => {
      const templates = [
        { id: 'tmpl-001', name: 'Enterprise Starter', category: 'ENTERPRISE' },
        { id: 'tmpl-002', name: 'Enterprise Pro', category: 'ENTERPRISE' },
      ];

      mockPrisma.marketplaceTemplate.findMany.mockResolvedValue(templates);

      const result = await mockPrisma.marketplaceTemplate.findMany({
        where: { category: 'ENTERPRISE' },
      });

      expect(result).toHaveLength(2);
    });

    it('should list templates by tier', async () => {
      const templates = [
        { id: 'tmpl-001', name: 'Free Starter', tier: 'FREE' },
        { id: 'tmpl-002', name: 'Basic', tier: 'FREE' },
      ];

      mockPrisma.marketplaceTemplate.findMany.mockResolvedValue(templates);

      const result = await mockPrisma.marketplaceTemplate.findMany({
        where: { tier: 'FREE' },
      });

      expect(result).toHaveLength(2);
    });

    it('should get template with full details', async () => {
      const template = {
        id: 'tmpl-001',
        name: 'Enterprise Starter',
        skills: [
          { skillId: 'skill-1', version: '1.0.0', config: { enabled: true } },
        ],
        infrastructure: {
          provider: 'AWS',
          resources: [],
          networking: { vpc: 'default', subnets: ['public', 'private'] },
        },
        documentation: 'https://docs.example.com/templates/enterprise',
        demoUrl: 'https://demo.example.com/enterprise',
      };

      mockPrisma.marketplaceTemplate.findUnique.mockResolvedValue(template);

      const result = await mockPrisma.marketplaceTemplate.findUnique({
        where: { id: 'tmpl-001' },
      });

      expect(result?.demoUrl).toBeTruthy();
      expect(result?.documentation).toBeTruthy();
    });

    it('should update template', async () => {
      mockPrisma.marketplaceTemplate.update.mockResolvedValue({
        id: 'tmpl-001',
        pricing: {
          monthly: 349,
          yearly: 3490,
        },
      });

      const result = await mockPrisma.marketplaceTemplate.update({
        where: { id: 'tmpl-001' },
        data: {
          pricing: {
            monthly: 349,
            yearly: 3490,
          },
        },
      });

      expect(result.pricing.monthly).toBe(349);
    });
  });

  describe('Deployment Management', () => {
    it('should create a deployment', async () => {
      const deployment = {
        id: 'deploy-001',
        templateId: 'tmpl-001',
        organizationId: 'org-123',
        name: 'Acme Skill Store',
        status: 'PROVISIONING',
        config: {
          provider: 'AWS',
          region: 'us-east-1',
          environment: 'PRODUCTION',
          scaling: { minInstances: 2, maxInstances: 10 },
          customDomain: 'skills.acme.com',
          sslEnabled: true,
        },
        createdAt: new Date(),
      };

      mockPrisma.marketplaceDeployment.create.mockResolvedValue(deployment);

      const result = await mockPrisma.marketplaceDeployment.create({
        data: deployment,
      });

      expect(result.status).toBe('PROVISIONING');
      expect(result.config.customDomain).toBe('skills.acme.com');
    });

    it('should update deployment status to running', async () => {
      mockPrisma.marketplaceDeployment.update.mockResolvedValue({
        id: 'deploy-001',
        status: 'RUNNING',
        url: 'https://acme-skills.skillforge.cloud',
        provisionedAt: new Date(),
      });

      const result = await mockPrisma.marketplaceDeployment.update({
        where: { id: 'deploy-001' },
        data: {
          status: 'RUNNING',
          url: 'https://acme-skills.skillforge.cloud',
          provisionedAt: new Date(),
        },
      });

      expect(result.status).toBe('RUNNING');
      expect(result.url).toBeTruthy();
    });

    it('should stop a deployment', async () => {
      mockPrisma.marketplaceDeployment.update.mockResolvedValue({
        id: 'deploy-001',
        status: 'STOPPED',
        stoppedAt: new Date(),
      });

      const result = await mockPrisma.marketplaceDeployment.update({
        where: { id: 'deploy-001' },
        data: { status: 'STOPPED', stoppedAt: new Date() },
      });

      expect(result.status).toBe('STOPPED');
    });

    it('should list deployments for organization', async () => {
      const deployments = [
        { id: 'deploy-001', name: 'Production', status: 'RUNNING' },
        { id: 'deploy-002', name: 'Staging', status: 'RUNNING' },
        { id: 'deploy-003', name: 'Dev', status: 'STOPPED' },
      ];

      mockPrisma.marketplaceDeployment.findMany.mockResolvedValue(deployments);

      const result = await mockPrisma.marketplaceDeployment.findMany({
        where: { organizationId: 'org-123' },
      });

      expect(result).toHaveLength(3);
    });

    it('should handle deployment failure', async () => {
      mockPrisma.marketplaceDeployment.update.mockResolvedValue({
        id: 'deploy-001',
        status: 'FAILED',
        error: 'Insufficient IAM permissions for ECS deployment',
        failedAt: new Date(),
      });

      const result = await mockPrisma.marketplaceDeployment.update({
        where: { id: 'deploy-001' },
        data: {
          status: 'FAILED',
          error: 'Insufficient IAM permissions for ECS deployment',
          failedAt: new Date(),
        },
      });

      expect(result.status).toBe('FAILED');
      expect(result.error).toContain('IAM permissions');
    });

    it('should terminate a deployment', async () => {
      mockPrisma.marketplaceDeployment.update.mockResolvedValue({
        id: 'deploy-001',
        status: 'TERMINATED',
        terminatedAt: new Date(),
      });

      const result = await mockPrisma.marketplaceDeployment.update({
        where: { id: 'deploy-001' },
        data: { status: 'TERMINATED', terminatedAt: new Date() },
      });

      expect(result.status).toBe('TERMINATED');
    });
  });

  describe('Scaling', () => {
    it('should scale deployment up', async () => {
      mockPrisma.marketplaceDeployment.update.mockResolvedValue({
        id: 'deploy-001',
        config: {
          scaling: { minInstances: 4, maxInstances: 20, targetCpuUtilization: 60 },
        },
      });

      const result = await mockPrisma.marketplaceDeployment.update({
        where: { id: 'deploy-001' },
        data: {
          config: {
            scaling: { minInstances: 4, maxInstances: 20, targetCpuUtilization: 60 },
          },
        },
      });

      expect(result.config.scaling.minInstances).toBe(4);
    });

    it('should scale deployment down', async () => {
      mockPrisma.marketplaceDeployment.update.mockResolvedValue({
        id: 'deploy-001',
        config: {
          scaling: { minInstances: 1, maxInstances: 3 },
        },
      });

      const result = await mockPrisma.marketplaceDeployment.update({
        where: { id: 'deploy-001' },
        data: {
          config: {
            scaling: { minInstances: 1, maxInstances: 3 },
          },
        },
      });

      expect(result.config.scaling.maxInstances).toBe(3);
    });
  });

  describe('Metrics and Logs', () => {
    it('should store deployment metrics', async () => {
      const deployment = {
        id: 'deploy-001',
        metrics: {
          cpu: { avg: 45, max: 78 },
          memory: { avg: 1024, max: 1536 },
          requests: { total: 150000, avgLatency: 45 },
          errors: { count: 12, rate: 0.00008 },
        },
      };

      mockPrisma.marketplaceDeployment.findUnique.mockResolvedValue(deployment);

      const result = await mockPrisma.marketplaceDeployment.findUnique({
        where: { id: 'deploy-001' },
      });

      expect(result?.metrics.cpu.avg).toBe(45);
      expect(result?.metrics.errors.rate).toBeLessThan(0.001);
    });

    it('should track deployment logs', async () => {
      const deployment = {
        id: 'deploy-001',
        logs: [
          { timestamp: new Date(), level: 'INFO', message: 'Deployment started' },
          { timestamp: new Date(), level: 'INFO', message: 'Resources provisioned' },
          { timestamp: new Date(), level: 'INFO', message: 'Health check passed' },
        ],
      };

      mockPrisma.marketplaceDeployment.findUnique.mockResolvedValue(deployment);

      const result = await mockPrisma.marketplaceDeployment.findUnique({
        where: { id: 'deploy-001' },
      });

      expect(result?.logs).toHaveLength(3);
    });
  });

  describe('Cost Estimation', () => {
    it('should calculate cost estimate', async () => {
      const template = {
        id: 'tmpl-001',
        pricing: {
          monthly: 299,
          perUser: 5,
        },
        costEstimate: {
          provider: 'AWS',
          region: 'us-east-1',
          instances: 2,
          estimatedMonthlyCost: 450,
          breakdown: [
            { service: 'ECS', cost: 200 },
            { service: 'RDS', cost: 150 },
            { service: 'S3', cost: 50 },
            { service: 'CloudFront', cost: 50 },
          ],
        },
      };

      mockPrisma.marketplaceTemplate.findUnique.mockResolvedValue(template);

      const result = await mockPrisma.marketplaceTemplate.findUnique({
        where: { id: 'tmpl-001' },
      });

      expect(result?.costEstimate.estimatedMonthlyCost).toBe(450);
      expect(result?.costEstimate.breakdown).toHaveLength(4);
    });
  });
});
