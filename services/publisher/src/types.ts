import { z } from 'zod';
import { PricingType, BillingPeriod, SkillCategory } from '@prisma/client';

export const manifestSchema = z.object({
  name: z.string().regex(/^@[\w-]+\/[\w-]+$/, 'Name must be in format @namespace/package-name'),
  version: z.string().regex(/^\d+\.\d+\.\d+/, 'Version must be valid semver'),
  description: z.string().min(10).max(500),
  author: z.object({
    name: z.string(),
    email: z.string().email().optional(),
    url: z.string().url().optional(),
  }),
  license: z.string().default('MIT'),
  pricing: z.object({
    type: z.nativeEnum(PricingType),
    price: z.number().positive().optional(),
    currency: z.string().length(3).default('USD'),
    billing: z.nativeEnum(BillingPeriod).optional(),
  }).optional(),
  copilot: z.object({
    sdkVersion: z.string(),
    mcpVersion: z.string().optional(),
  }),
  capabilities: z.array(z.string()).default([]),
  tools: z.array(z.object({
    name: z.string().regex(/^[a-z][a-z0-9_]*$/),
    description: z.string(),
    parameters: z.object({
      type: z.literal('object'),
      properties: z.record(z.unknown()).optional(),
      required: z.array(z.string()).optional(),
    }).optional(),
  })).min(1, 'Skill must have at least one tool'),
  dependencies: z.record(z.string()).optional(),
  keywords: z.array(z.string()).optional(),
  repository: z.string().url().optional(),
  documentation: z.string().url().optional(),
  homepage: z.string().url().optional(),
});

export type SkillManifest = z.infer<typeof manifestSchema>;

export interface PublishRequest {
  packageBuffer: Buffer;
  userId: string;
  organizationId?: string;
  changelog?: string;
}

export interface PublishResult {
  skillId: string;
  versionId: string;
  name: string;
  version: string;
  packageUrl: string;
  securityScanId?: string;
}

export interface PublishOptions {
  skipSecurityScan?: boolean;
  skipIndexing?: boolean;
  dryRun?: boolean;
}

export interface PackageContents {
  manifest: SkillManifest;
  files: Map<string, string>;
  readme?: string;
  changelog?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: ValidationError[];
  warnings: ValidationWarning[];
}

export interface ValidationError {
  code: string;
  message: string;
  path?: string;
}

export interface ValidationWarning {
  code: string;
  message: string;
  path?: string;
}

export function mapCategoryFromKeywords(keywords: string[]): SkillCategory {
  const categoryMap: Record<string, SkillCategory> = {
    'integration': SkillCategory.INTEGRATIONS,
    'api': SkillCategory.INTEGRATIONS,
    'analysis': SkillCategory.ANALYSIS,
    'analytics': SkillCategory.ANALYSIS,
    'code-generation': SkillCategory.CODE_GENERATION,
    'codegen': SkillCategory.CODE_GENERATION,
    'documentation': SkillCategory.DOCUMENTATION,
    'docs': SkillCategory.DOCUMENTATION,
    'testing': SkillCategory.TESTING,
    'test': SkillCategory.TESTING,
    'devops': SkillCategory.DEVOPS,
    'ci': SkillCategory.DEVOPS,
    'cd': SkillCategory.DEVOPS,
    'data': SkillCategory.DATA,
    'database': SkillCategory.DATA,
    'security': SkillCategory.SECURITY,
    'auth': SkillCategory.SECURITY,
  };

  for (const keyword of keywords) {
    const lower = keyword.toLowerCase();
    if (categoryMap[lower]) {
      return categoryMap[lower];
    }
  }

  return SkillCategory.OTHER;
}
