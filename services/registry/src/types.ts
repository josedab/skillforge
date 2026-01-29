import { SkillCategory, PricingType, BillingPeriod, SecurityStatus, VerificationStatus } from '@prisma/client';

export interface SkillManifest {
  name: string;
  version: string;
  description: string;
  author: {
    name: string;
    email?: string;
    url?: string;
  };
  license: string;
  pricing?: {
    type: PricingType;
    price?: number;
    currency?: string;
    billing?: BillingPeriod;
  };
  copilot: {
    sdkVersion: string;
    mcpVersion?: string;
  };
  capabilities: string[];
  tools: ToolDefinition[];
  dependencies?: Record<string, string>;
  keywords?: string[];
  repository?: string;
  documentation?: string;
  homepage?: string;
}

export interface ToolDefinition {
  name: string;
  description: string;
  parameters?: {
    type: 'object';
    properties?: Record<string, unknown>;
    required?: string[];
  };
}

export interface SkillListOptions {
  page?: number;
  limit?: number;
  category?: SkillCategory;
  sort?: 'downloads' | 'rating' | 'newest' | 'name';
  includePrivate?: boolean;
  authorId?: string;
  organizationId?: string;
}

export interface SkillListResult {
  skills: SkillSummary[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface SkillSummary {
  id: string;
  name: string;
  description: string;
  version: string;
  author: {
    username: string;
    displayName: string;
    avatarUrl?: string;
  };
  organization?: {
    slug: string;
    displayName: string;
  };
  category: SkillCategory;
  pricingType: PricingType;
  price?: number;
  currency?: string;
  downloadCount: number;
  avgRating?: number;
  reviewCount: number;
  securityStatus: SecurityStatus;
  verificationStatus: VerificationStatus;
  isPrivate: boolean;
  publishedAt: Date;
}

export interface SkillDetail extends SkillSummary {
  longDescription?: string;
  readme?: string;
  keywords: string[];
  capabilities: string[];
  license: string;
  repository?: string;
  documentation?: string;
  homepage?: string;
  versions: VersionSummary[];
  latestVersion: VersionDetail;
}

export interface VersionSummary {
  version: string;
  downloadCount: number;
  publishedAt: Date;
  deprecatedAt?: Date;
}

export interface VersionDetail {
  version: string;
  manifest: SkillManifest;
  sdkVersion: string;
  mcpVersion?: string;
  dependencies: Record<string, string>;
  tools: ToolDefinition[];
  changelog?: string;
  downloadCount: number;
  publishedAt: Date;
}

export interface CreateSkillInput {
  name: string;
  description: string;
  longDescription?: string;
  category: SkillCategory;
  keywords?: string[];
  capabilities?: string[];
  repository?: string;
  documentation?: string;
  homepage?: string;
  license?: string;
  isPrivate?: boolean;
  pricingType?: PricingType;
  price?: number;
  currency?: string;
  billingPeriod?: BillingPeriod;
  organizationId?: string;
}

export interface PublishVersionInput {
  skillId: string;
  version: string;
  manifest: SkillManifest;
  packageUrl: string;
  packageSize: number;
  checksum: string;
  changelog?: string;
}
