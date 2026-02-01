/**
 * Custom Adapter Service
 * Manages custom platform adapters created via the SDK
 */

import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

const logger = createChildLogger('custom-adapter-service');

export interface CustomAdapterConfig {
  name: string;
  description?: string;
  platform: string;
  adapterCode: string;
  configSchema?: Record<string, unknown>;
  authType?: 'NONE' | 'API_KEY' | 'OAUTH2' | 'BASIC' | 'CUSTOM';
  authConfigSchema?: Record<string, unknown>;
  isPublic?: boolean;
}

export interface AdapterValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export class CustomAdapterService {
  async createAdapter(authorId: string, config: CustomAdapterConfig): Promise<{
    id: string;
    name: string;
  }> {
    const validation = this.validateAdapter(config);
    if (!validation.isValid) {
      throw Errors.validation('Invalid adapter configuration', { errors: validation.errors });
    }

    const adapter = await prisma.customPlatformAdapter.create({
      data: {
        name: config.name,
        platform: config.platform,
        description: config.description,
        adapterCode: config.adapterCode,
        configSchema: config.configSchema as Prisma.JsonObject | undefined,
        authType: config.authType || 'NONE',
        authConfigSchema: config.authConfigSchema as Prisma.JsonObject | undefined,
        isPublic: config.isPublic ?? false,
        authorId,
      },
    });

    logger.info({ authorId, adapterId: adapter.id }, 'Custom adapter created');

    return {
      id: adapter.id,
      name: adapter.name,
    };
  }

  async updateAdapter(
    authorId: string,
    adapterId: string,
    updates: Partial<CustomAdapterConfig>
  ): Promise<{
    id: string;
    name: string;
    version: string;
  }> {
    const existing = await prisma.customPlatformAdapter.findFirst({
      where: { id: adapterId, authorId },
    });

    if (!existing) {
      throw Errors.notFound('Adapter not found');
    }

    const updateData: Prisma.CustomPlatformAdapterUpdateInput = {};

    if (updates.adapterCode !== undefined) {
      updateData.adapterCode = updates.adapterCode;
      const [major, minor, patch] = existing.version.split('.').map(Number);
      updateData.version = `${major}.${minor}.${patch + 1}`;
    }

    if (updates.name !== undefined) updateData.name = updates.name;
    if (updates.description !== undefined) updateData.description = updates.description;
    if (updates.configSchema !== undefined) updateData.configSchema = updates.configSchema as Prisma.JsonObject;
    if (updates.authType !== undefined) updateData.authType = updates.authType;
    if (updates.authConfigSchema !== undefined) updateData.authConfigSchema = updates.authConfigSchema as Prisma.JsonObject;
    if (updates.isPublic !== undefined) updateData.isPublic = updates.isPublic;

    const adapter = await prisma.customPlatformAdapter.update({
      where: { id: adapterId },
      data: updateData,
    });

    logger.info({ adapterId }, 'Custom adapter updated');

    return {
      id: adapter.id,
      name: adapter.name,
      version: adapter.version,
    };
  }

  async getAdapter(authorId: string, adapterId: string): Promise<{
    id: string;
    name: string;
    platform: string;
    description: string | null;
    version: string;
    isPublic: boolean;
    createdAt: Date;
    updatedAt: Date;
  } | null> {
    const adapter = await prisma.customPlatformAdapter.findFirst({
      where: { id: adapterId, authorId },
    });

    if (!adapter) return null;

    return {
      id: adapter.id,
      name: adapter.name,
      platform: adapter.platform,
      description: adapter.description,
      version: adapter.version,
      isPublic: adapter.isPublic,
      createdAt: adapter.createdAt,
      updatedAt: adapter.updatedAt,
    };
  }

  async listAdapters(authorId: string, options?: {
    platform?: string;
    isPublic?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{
    adapters: Array<{
      id: string;
      name: string;
      platform: string;
      version: string;
      isPublic: boolean;
    }>;
    total: number;
  }> {
    const where: Prisma.CustomPlatformAdapterWhereInput = {};
    
    // Show adapters owned by user OR public adapters
    where.OR = [
      { authorId },
      ...(options?.isPublic !== false ? [{ isPublic: true }] : []),
    ];
    
    if (options?.platform) where.platform = options.platform;

    const [adapters, total] = await Promise.all([
      prisma.customPlatformAdapter.findMany({
        where,
        select: {
          id: true,
          name: true,
          platform: true,
          version: true,
          isPublic: true,
        },
        take: options?.limit || 20,
        skip: options?.offset || 0,
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.customPlatformAdapter.count({ where }),
    ]);

    return { adapters, total };
  }

  async deleteAdapter(authorId: string, adapterId: string): Promise<void> {
    const adapter = await prisma.customPlatformAdapter.findFirst({
      where: { id: adapterId, authorId },
    });

    if (!adapter) {
      throw Errors.notFound('Adapter not found');
    }

    await prisma.customPlatformAdapter.delete({
      where: { id: adapterId },
    });

    logger.info({ adapterId }, 'Custom adapter deleted');
  }

  validateAdapter(config: CustomAdapterConfig): AdapterValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!config.name || config.name.length < 3) {
      errors.push('Adapter name must be at least 3 characters');
    }

    if (!config.platform) {
      errors.push('Platform is required');
    }

    if (!config.adapterCode || config.adapterCode.length < 10) {
      errors.push('Adapter code is required and must be non-trivial');
    }

    // Basic security checks on adapter code
    const dangerousPatterns = [
      /eval\s*\(/,
      /Function\s*\(/,
      /require\s*\(\s*['"`]child_process/,
      /exec\s*\(/,
      /spawn\s*\(/,
    ];

    for (const pattern of dangerousPatterns) {
      if (pattern.test(config.adapterCode)) {
        errors.push(`Potentially dangerous code pattern detected: ${pattern.source}`);
      }
    }

    // Warnings for best practices
    if (!config.description || config.description.length < 20) {
      warnings.push('Consider adding a more detailed description');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
    };
  }

  generateSDKSnippet(platform: string): string {
    return `
// Custom Adapter SDK for ${platform}
import { CustomAdapter, AdapterContext } from '@skillforge/adapter-sdk';

export const myAdapter: CustomAdapter = {
  name: 'my-${platform.toLowerCase()}-adapter',
  platform: '${platform}',
  
  // Transform incoming platform messages to skill input
  async transformInput(context: AdapterContext): Promise<any> {
    const { rawInput, metadata } = context;
    return {
      text: rawInput.text,
      userId: rawInput.user?.id,
      channelId: rawInput.channel?.id,
      metadata,
    };
  },
  
  // Transform skill output to platform response
  async transformOutput(result: any, context: AdapterContext): Promise<any> {
    return {
      type: 'message',
      text: typeof result === 'string' ? result : JSON.stringify(result),
      channelId: context.metadata.channelId,
    };
  },
  
  // Handle authentication
  async authenticate(credentials: any): Promise<boolean> {
    return !!credentials.token;
  },
  
  // Handle webhook events
  async handleWebhook(payload: any): Promise<any> {
    return { received: true };
  },
};
`.trim();
  }
}

export const customAdapterService = new CustomAdapterService();
