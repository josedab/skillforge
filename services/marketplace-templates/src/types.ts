import { z } from 'zod';

// ============================================================================
// Enums
// ============================================================================

export type TemplateStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type TemplateCategory = 'STARTER' | 'ENTERPRISE' | 'TEAM' | 'DEVELOPER' | 'PARTNER';
export type DeploymentStatus = 'PENDING' | 'PROVISIONING' | 'ACTIVE' | 'UPDATING' | 'FAILED' | 'SUSPENDED' | 'DELETED';
export type HostingType = 'CLOUD' | 'ON_PREMISE' | 'HYBRID';
export type AuthMethod = 'SSO' | 'API_KEY' | 'OAUTH' | 'LDAP';

// ============================================================================
// Templates
// ============================================================================

export interface MarketplaceTemplate {
  id: string;
  slug: string;
  name: string;
  description: string;
  shortDescription: string;
  category: TemplateCategory;
  status: TemplateStatus;
  version: string;
  features: TemplateFeature[];
  requirements: TemplateRequirements;
  pricing: TemplatePricing;
  branding: TemplateBranding;
  configuration: TemplateConfiguration;
  integrations: TemplateIntegration[];
  screenshots: string[];
  demoUrl?: string;
  documentationUrl?: string;
  deploymentCount: number;
  rating: number;
  reviewCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TemplateFeature {
  id: string;
  name: string;
  description: string;
  isIncluded: boolean;
  isPremium: boolean;
  icon?: string;
}

export interface TemplateRequirements {
  minUsers?: number;
  maxUsers?: number;
  storage: number; // GB
  bandwidth: number; // GB/month
  cpu: number; // vCPUs
  memory: number; // GB
  hosting: HostingType[];
  databases?: string[];
  authentication: AuthMethod[];
}

export interface TemplatePricing {
  model: 'FREE' | 'FLAT' | 'PER_USER' | 'USAGE' | 'CUSTOM';
  basePrice?: number;
  perUserPrice?: number;
  currency: string;
  billingPeriod: 'MONTHLY' | 'YEARLY';
  trialDays?: number;
  tiers?: PricingTier[];
}

export interface PricingTier {
  name: string;
  minUsers: number;
  maxUsers?: number;
  price: number;
  features: string[];
}

export interface TemplateBranding {
  allowCustomLogo: boolean;
  allowCustomColors: boolean;
  allowCustomDomain: boolean;
  allowWhiteLabel: boolean;
  defaultPrimaryColor: string;
  defaultSecondaryColor: string;
  defaultLogoUrl?: string;
  defaultFaviconUrl?: string;
}

export interface TemplateConfiguration {
  defaultSettings: Record<string, unknown>;
  customizableSettings: ConfigurableSetting[];
  environmentVariables: EnvironmentVariable[];
  requiredSecrets: SecretConfig[];
}

export interface ConfigurableSetting {
  key: string;
  name: string;
  description: string;
  type: 'STRING' | 'NUMBER' | 'BOOLEAN' | 'SELECT' | 'MULTISELECT' | 'JSON';
  defaultValue?: unknown;
  options?: Array<{ value: string; label: string }>;
  validation?: {
    required?: boolean;
    min?: number;
    max?: number;
    pattern?: string;
  };
}

export interface EnvironmentVariable {
  key: string;
  description: string;
  isRequired: boolean;
  isSecret: boolean;
  defaultValue?: string;
}

export interface SecretConfig {
  key: string;
  description: string;
  type: 'API_KEY' | 'DATABASE_URL' | 'SSH_KEY' | 'CERTIFICATE' | 'GENERIC';
  rotationDays?: number;
}

export interface TemplateIntegration {
  id: string;
  name: string;
  description: string;
  type: 'IDENTITY_PROVIDER' | 'STORAGE' | 'MONITORING' | 'CI_CD' | 'NOTIFICATION' | 'CUSTOM';
  provider?: string;
  isRequired: boolean;
  configSchema?: Record<string, unknown>;
}

// ============================================================================
// Deployments
// ============================================================================

export interface MarketplaceDeployment {
  id: string;
  templateId: string;
  templateName: string;
  organizationId: string;
  name: string;
  status: DeploymentStatus;
  version: string;
  hosting: HostingType;
  region?: string;
  domain?: string;
  customDomain?: string;
  branding: DeploymentBranding;
  settings: Record<string, unknown>;
  resources: DeploymentResources;
  usage: DeploymentUsage;
  healthStatus: HealthStatus;
  lastDeployedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface DeploymentBranding {
  name: string;
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  customCss?: string;
}

export interface DeploymentResources {
  cpu: number;
  memory: number;
  storage: number;
  instances: number;
  autoScaling: boolean;
  minInstances?: number;
  maxInstances?: number;
}

export interface DeploymentUsage {
  activeUsers: number;
  totalUsers: number;
  apiCalls: number;
  storageUsed: number;
  bandwidthUsed: number;
  skillsInstalled: number;
  period: { start: Date; end: Date };
}

export interface HealthStatus {
  status: 'HEALTHY' | 'DEGRADED' | 'UNHEALTHY' | 'UNKNOWN';
  uptime: number; // percentage
  responseTime: number; // ms
  lastCheckedAt: Date;
  issues?: HealthIssue[];
}

export interface HealthIssue {
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  component: string;
  message: string;
  detectedAt: Date;
}

// ============================================================================
// Provisioning
// ============================================================================

export interface ProvisioningStep {
  id: string;
  name: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'SKIPPED';
  order: number;
  description: string;
  startedAt?: Date;
  completedAt?: Date;
  error?: string;
  logs?: string[];
}

export interface ProvisioningStatus {
  deploymentId: string;
  status: DeploymentStatus;
  progress: number; // 0-100
  currentStep?: string;
  steps: ProvisioningStep[];
  estimatedTimeRemaining?: number; // seconds
  startedAt: Date;
  completedAt?: Date;
}

// ============================================================================
// Marketplace
// ============================================================================

export interface MarketplaceListing {
  template: MarketplaceTemplate;
  publisher: {
    id: string;
    name: string;
    verified: boolean;
    logoUrl?: string;
  };
  stats: {
    deployments: number;
    activeDeployments: number;
    rating: number;
    reviews: number;
  };
  recentReviews: Review[];
}

export interface Review {
  id: string;
  userId: string;
  username: string;
  rating: number;
  title: string;
  content: string;
  deploymentSize?: 'SMALL' | 'MEDIUM' | 'LARGE' | 'ENTERPRISE';
  helpful: number;
  createdAt: Date;
}

// ============================================================================
// Input Schemas
// ============================================================================

export const CreateTemplateInputSchema = z.object({
  name: z.string().min(3).max(100),
  slug: z.string().min(3).max(50).regex(/^[a-z0-9-]+$/),
  description: z.string().min(20).max(5000),
  shortDescription: z.string().min(10).max(200),
  category: z.enum(['STARTER', 'ENTERPRISE', 'TEAM', 'DEVELOPER', 'PARTNER']),
  features: z.array(z.object({
    name: z.string(),
    description: z.string(),
    isIncluded: z.boolean().default(true),
    isPremium: z.boolean().default(false),
    icon: z.string().optional(),
  })),
  requirements: z.object({
    minUsers: z.number().optional(),
    maxUsers: z.number().optional(),
    storage: z.number().default(10),
    bandwidth: z.number().default(100),
    cpu: z.number().default(2),
    memory: z.number().default(4),
    hosting: z.array(z.enum(['CLOUD', 'ON_PREMISE', 'HYBRID'])),
    databases: z.array(z.string()).optional(),
    authentication: z.array(z.enum(['SSO', 'API_KEY', 'OAUTH', 'LDAP'])),
  }),
});
export type CreateTemplateInput = z.infer<typeof CreateTemplateInputSchema>;

export const DeployTemplateInputSchema = z.object({
  templateId: z.string(),
  organizationId: z.string(),
  name: z.string().min(3).max(100),
  hosting: z.enum(['CLOUD', 'ON_PREMISE', 'HYBRID']),
  region: z.string().optional(),
  customDomain: z.string().optional(),
  branding: z.object({
    name: z.string(),
    logoUrl: z.string().optional(),
    primaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    secondaryColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
  }).optional(),
  settings: z.record(z.unknown()).optional(),
  resources: z.object({
    cpu: z.number().optional(),
    memory: z.number().optional(),
    storage: z.number().optional(),
    instances: z.number().default(1),
    autoScaling: z.boolean().default(false),
    minInstances: z.number().optional(),
    maxInstances: z.number().optional(),
  }).optional(),
});
export type DeployTemplateInput = z.infer<typeof DeployTemplateInputSchema>;

export const UpdateDeploymentInputSchema = z.object({
  deploymentId: z.string(),
  branding: z.object({
    name: z.string().optional(),
    logoUrl: z.string().optional(),
    primaryColor: z.string().optional(),
    secondaryColor: z.string().optional(),
    customCss: z.string().optional(),
  }).optional(),
  settings: z.record(z.unknown()).optional(),
  resources: z.object({
    cpu: z.number().optional(),
    memory: z.number().optional(),
    storage: z.number().optional(),
    instances: z.number().optional(),
    autoScaling: z.boolean().optional(),
    minInstances: z.number().optional(),
    maxInstances: z.number().optional(),
  }).optional(),
});
export type UpdateDeploymentInput = z.infer<typeof UpdateDeploymentInputSchema>;

// ============================================================================
// Default Templates
// ============================================================================

export const BUILTIN_TEMPLATES: Omit<MarketplaceTemplate, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    slug: 'enterprise-starter',
    name: 'Enterprise Starter',
    description: 'Complete private marketplace for enterprise teams. Includes SSO integration, custom branding, role-based access control, and audit logging.',
    shortDescription: 'Full-featured private marketplace for enterprises',
    category: 'ENTERPRISE',
    status: 'PUBLISHED',
    version: '1.0.0',
    features: [
      { id: 'sso', name: 'SSO Integration', description: 'SAML, OIDC, and LDAP support', isIncluded: true, isPremium: false },
      { id: 'branding', name: 'Custom Branding', description: 'White-label with your logo and colors', isIncluded: true, isPremium: false },
      { id: 'rbac', name: 'Role-Based Access', description: 'Fine-grained permissions control', isIncluded: true, isPremium: false },
      { id: 'audit', name: 'Audit Logging', description: 'Complete activity tracking', isIncluded: true, isPremium: false },
      { id: 'analytics', name: 'Advanced Analytics', description: 'Usage insights and reporting', isIncluded: true, isPremium: true },
    ],
    requirements: {
      minUsers: 10,
      maxUsers: 10000,
      storage: 100,
      bandwidth: 1000,
      cpu: 4,
      memory: 8,
      hosting: ['CLOUD', 'HYBRID'],
      authentication: ['SSO', 'OAUTH', 'LDAP'],
    },
    pricing: {
      model: 'PER_USER',
      perUserPrice: 15,
      currency: 'USD',
      billingPeriod: 'MONTHLY',
      trialDays: 14,
    },
    branding: {
      allowCustomLogo: true,
      allowCustomColors: true,
      allowCustomDomain: true,
      allowWhiteLabel: true,
      defaultPrimaryColor: '#3B82F6',
      defaultSecondaryColor: '#10B981',
    },
    configuration: {
      defaultSettings: {},
      customizableSettings: [],
      environmentVariables: [],
      requiredSecrets: [],
    },
    integrations: [],
    screenshots: [],
    deploymentCount: 0,
    rating: 4.8,
    reviewCount: 0,
  },
  {
    slug: 'team-hub',
    name: 'Team Hub',
    description: 'Lightweight marketplace for small to medium teams. Easy setup with essential features.',
    shortDescription: 'Simple marketplace for growing teams',
    category: 'TEAM',
    status: 'PUBLISHED',
    version: '1.0.0',
    features: [
      { id: 'catalog', name: 'Skill Catalog', description: 'Curated skill library', isIncluded: true, isPremium: false },
      { id: 'teams', name: 'Team Management', description: 'Organize users into teams', isIncluded: true, isPremium: false },
      { id: 'basic-analytics', name: 'Basic Analytics', description: 'Usage statistics', isIncluded: true, isPremium: false },
    ],
    requirements: {
      minUsers: 5,
      maxUsers: 100,
      storage: 50,
      bandwidth: 500,
      cpu: 2,
      memory: 4,
      hosting: ['CLOUD'],
      authentication: ['OAUTH', 'API_KEY'],
    },
    pricing: {
      model: 'FLAT',
      basePrice: 99,
      currency: 'USD',
      billingPeriod: 'MONTHLY',
      trialDays: 7,
    },
    branding: {
      allowCustomLogo: true,
      allowCustomColors: true,
      allowCustomDomain: false,
      allowWhiteLabel: false,
      defaultPrimaryColor: '#8B5CF6',
      defaultSecondaryColor: '#F59E0B',
    },
    configuration: {
      defaultSettings: {},
      customizableSettings: [],
      environmentVariables: [],
      requiredSecrets: [],
    },
    integrations: [],
    screenshots: [],
    deploymentCount: 0,
    rating: 4.5,
    reviewCount: 0,
  },
];
