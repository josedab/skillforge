import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import { parseSkillName, validateManifest } from './manifest';
import { isVersionNewer } from './version-resolver';
import type {
  CreateSkillInput,
  PublishVersionInput,
} from './types';

const logger = createChildLogger('skill-publish-service');

/**
 * Service responsible for write/publish skill operations:
 * - Creating new skills
 * - Publishing versions
 * - Recording downloads
 * - Deprecating skills/versions
 * - Updating skill metadata
 */
export class SkillPublishService {
  async createSkill(authorId: string, input: CreateSkillInput): Promise<{ id: string; name: string }> {
    const { namespace, packageName } = parseSkillName(input.name);

    // Validate namespace ownership
    await this.validateNamespaceOwnership(namespace, authorId, input.organizationId);

    // Check if skill already exists
    const existing = await prisma.skill.findUnique({
      where: { name: input.name },
    });

    if (existing) {
      throw Errors.skillExists(input.name);
    }

    const skill = await prisma.skill.create({
      data: {
        name: input.name,
        namespace,
        packageName,
        description: input.description,
        longDescription: input.longDescription,
        category: input.category,
        keywords: input.keywords || [],
        capabilities: input.capabilities || [],
        repository: input.repository,
        documentation: input.documentation,
        homepage: input.homepage,
        license: input.license || 'MIT',
        isPrivate: input.isPrivate || false,
        pricingType: input.pricingType || 'FREE',
        price: input.price,
        currency: input.currency || 'USD',
        billingPeriod: input.billingPeriod,
        authorId,
        organizationId: input.organizationId,
      },
    });

    logger.info({ skillId: skill.id, name: skill.name, authorId }, 'Skill created');

    return { id: skill.id, name: skill.name };
  }

  async publishVersion(authorId: string, input: PublishVersionInput): Promise<{ version: string }> {
    // Validate manifest
    const manifest = validateManifest(input.manifest);

    // Get skill and verify ownership
    const skill = await prisma.skill.findUnique({
      where: { id: input.skillId },
      include: {
        versions: {
          orderBy: { publishedAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!skill) {
      throw Errors.notFound('Skill');
    }

    const hasPermission = await this.checkPublishPermission(skill.id, authorId);
    if (!hasPermission) {
      throw Errors.forbidden('You do not have permission to publish to this skill');
    }

    // Verify manifest name matches skill
    if (manifest.name !== skill.name) {
      throw Errors.invalidManifest(`Manifest name "${manifest.name}" does not match skill "${skill.name}"`);
    }

    // Check version doesn't exist and is newer
    const existingVersion = await prisma.skillVersion.findUnique({
      where: {
        skillId_version: {
          skillId: input.skillId,
          version: input.version,
        },
      },
    });

    if (existingVersion) {
      throw Errors.versionExists(skill.name, input.version);
    }

    if (skill.versions.length > 0 && !isVersionNewer(skill.versions[0].version, input.version)) {
      throw Errors.validation(`Version ${input.version} must be greater than ${skill.versions[0].version}`);
    }

    // Create version
    const version = await prisma.skillVersion.create({
      data: {
        skillId: input.skillId,
        version: input.version,
        manifest: manifest as unknown as Prisma.JsonObject,
        packageUrl: input.packageUrl,
        packageSize: input.packageSize,
        checksum: input.checksum,
        sdkVersion: manifest.copilot.sdkVersion,
        mcpVersion: manifest.copilot.mcpVersion,
        dependencies: manifest.dependencies || {},
        tools: manifest.tools as unknown as Prisma.JsonArray,
        changelog: input.changelog,
      },
    });

    // Update skill with latest info
    await prisma.skill.update({
      where: { id: input.skillId },
      data: {
        description: manifest.description,
        capabilities: manifest.capabilities,
        publishedAt: skill.publishedAt || new Date(),
        securityStatus: 'UNSCANNED', // Will be updated by security scanner
      },
    });

    logger.info({ skillId: skill.id, version: input.version }, 'Version published');

    return { version: version.version };
  }

  async recordDownload(skillName: string, version: string, userId?: string, ipAddress?: string): Promise<string> {
    const skill = await prisma.skill.findUnique({
      where: { name: skillName },
      include: {
        versions: {
          where: { version },
        },
      },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.versionNotFound(skillName, version);
    }

    const skillVersion = skill.versions[0];

    // Record download
    await prisma.skillDownload.create({
      data: {
        skillId: skill.id,
        versionId: skillVersion.id,
        userId,
        ipAddress,
      },
    });

    // Increment counters
    await Promise.all([
      prisma.skill.update({
        where: { id: skill.id },
        data: { downloadCount: { increment: 1 } },
      }),
      prisma.skillVersion.update({
        where: { id: skillVersion.id },
        data: { downloadCount: { increment: 1 } },
      }),
    ]);

    return skillVersion.packageUrl;
  }

  async updateSkill(name: string, updates: {
    isDeprecated?: boolean;
    deprecationMessage?: string | null;
  }): Promise<{ name: string; isDeprecated: boolean; deprecationMessage: string | null }> {
    const skill = await prisma.skill.update({
      where: { name },
      data: updates,
    });

    return {
      name: skill.name,
      isDeprecated: skill.isDeprecated,
      deprecationMessage: skill.deprecationMessage,
    };
  }

  async deprecateVersion(
    name: string,
    version: string,
    options: { message?: string; recommendedVersion?: string }
  ): Promise<{ version: string; deprecatedAt: Date; deprecationMessage?: string }> {
    const skill = await prisma.skill.findUnique({
      where: { name },
      include: {
        versions: { where: { version } },
      },
    });

    if (!skill || skill.versions.length === 0) {
      throw Errors.versionNotFound(name, version);
    }

    let deprecationMessage = options.message || 'This version has been deprecated.';
    if (options.recommendedVersion) {
      deprecationMessage += ` Upgrade to version ${options.recommendedVersion}.`;
    }

    const updated = await prisma.skillVersion.update({
      where: {
        skillId_version: {
          skillId: skill.id,
          version,
        },
      },
      data: {
        deprecatedAt: new Date(),
        deprecationMessage,
      },
    });

    return {
      version: updated.version,
      deprecatedAt: updated.deprecatedAt!,
      deprecationMessage: updated.deprecationMessage || undefined,
    };
  }

  // Permission checks
  private async validateNamespaceOwnership(
    namespace: string,
    userId: string,
    organizationId?: string
  ): Promise<void> {
    // Check if this is a user namespace (matches username)
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (user?.username === namespace) {
      return; // User can publish to their own namespace
    }

    // Check if this is an organization namespace
    if (organizationId) {
      const membership = await prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: { organizationId, userId },
        },
        include: { organization: true },
      });

      if (membership?.organization.slug === namespace) {
        if (['OWNER', 'ADMIN'].includes(membership.role)) {
          return; // Org owner/admin can publish to org namespace
        }
      }
    }

    throw Errors.forbidden(`You do not have permission to publish to namespace "${namespace}"`);
  }

  async checkPublishPermission(skillId: string, userId: string): Promise<boolean> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
      include: { organization: true },
    });

    if (!skill) {
      return false;
    }

    // Direct author
    if (skill.authorId === userId) {
      return true;
    }

    // Organization member with publish rights
    if (skill.organizationId) {
      const membership = await prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: { organizationId: skill.organizationId, userId },
        },
      });

      return membership !== null && ['OWNER', 'ADMIN'].includes(membership.role);
    }

    return false;
  }
}

export const skillPublishService = new SkillPublishService();
