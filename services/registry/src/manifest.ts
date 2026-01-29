import { z } from 'zod';

import { Errors } from '@skillforge/shared/errors';

import type { SkillManifest } from './types';

const toolDefinitionSchema = z.object({
  name: z.string().min(1).max(100).regex(/^[a-z][a-z0-9_]*$/),
  description: z.string().min(1).max(500),
  parameters: z.object({
    type: z.literal('object'),
    properties: z.record(z.unknown()).optional(),
    required: z.array(z.string()).optional(),
  }).optional(),
});

const manifestSchema = z.object({
  name: z.string().regex(/^@[\w-]+\/[\w-]+$/, 'Invalid skill name format'),
  version: z.string().regex(/^\d+\.\d+\.\d+(-[\w.]+)?(\+[\w.]+)?$/, 'Invalid semver version'),
  description: z.string().min(10).max(500),
  author: z.object({
    name: z.string().min(1).max(100),
    email: z.string().email().optional(),
    url: z.string().url().optional(),
  }),
  license: z.string().min(1).max(50),
  pricing: z.object({
    type: z.enum(['FREE', 'ONE_TIME', 'SUBSCRIPTION', 'USAGE_BASED', 'FREEMIUM']),
    price: z.number().positive().optional(),
    currency: z.string().length(3).default('USD'),
    billing: z.enum(['MONTHLY', 'YEARLY']).optional(),
  }).optional(),
  copilot: z.object({
    sdkVersion: z.string().regex(/^[><=~^]?\d+\.\d+\.\d+/, 'Invalid SDK version constraint'),
    mcpVersion: z.string().regex(/^[><=~^]?\d+\.\d+\.\d+/, 'Invalid MCP version constraint').optional(),
  }),
  capabilities: z.array(z.string().max(50)).max(20),
  tools: z.array(toolDefinitionSchema).min(1).max(50),
  dependencies: z.record(z.string()).optional(),
  keywords: z.array(z.string().max(30)).max(10).optional(),
  repository: z.string().url().optional(),
  documentation: z.string().url().optional(),
  homepage: z.string().url().optional(),
});

export function validateManifest(manifest: unknown): SkillManifest {
  const result = manifestSchema.safeParse(manifest);
  
  if (!result.success) {
    const errors = result.error.issues.map(issue => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    
    throw Errors.invalidManifest(`Validation failed: ${errors.map(e => `${e.field}: ${e.message}`).join('; ')}`);
  }

  return result.data as SkillManifest;
}

export function parseSkillName(name: string): { namespace: string; packageName: string } {
  const match = name.match(/^@([\w-]+)\/([\w-]+)$/);
  
  if (!match) {
    throw Errors.invalidInput('name', 'Invalid skill name format. Expected @namespace/package-name');
  }

  return {
    namespace: match[1],
    packageName: match[2],
  };
}

export function formatSkillName(namespace: string, packageName: string): string {
  return `@${namespace}/${packageName}`;
}
