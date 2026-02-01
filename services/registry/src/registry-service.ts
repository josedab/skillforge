import { Prisma } from '@prisma/client';

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { parsePagination, createPaginationMeta } from '@skillforge/shared';

import { parseSkillName, validateManifest } from './manifest';
import { resolveVersion, isVersionNewer } from './version-resolver';
import type {
  SkillListOptions,
  SkillListResult,
  SkillSummary,
  SkillDetail,
  VersionDetail,
  CreateSkillInput,
  PublishVersionInput,
  SkillManifest,
} from './types';

const logger = createChildLogger('registry-service');

export class RegistryService {
  async listSkills(options: SkillListOptions = {}): Promise<SkillListResult> {
    const {
      category,
      sort = 'downloads',
      includePrivate = false,
      authorId,
      organizationId,
    } = options;

    const { skip, take, page, limit } = parsePagination(options);

    const where: Prisma.SkillWhereInput = {
      publishedAt: { not: null },
      isDeprecated: false,
    };

    if (!includePrivate) {
      where.isPrivate = false;
    }

    if (category) {
      where.category = category;
    }

    if (authorId) {
      where.authorId = authorId;
    }

    if (organizationId) {
      where.organizationId = organizationId;
    }

    const orderBy: Prisma.SkillOrderByWithRelationInput = (() => {
      switch (sort) {
        case 'downloads':
          return { downloadCount: 'desc' };
        case 'rating':
          return { avgRating: 'desc' };
        case 'newest':
          return { publishedAt: 'desc' };
        case 'name':
          return { name: 'asc' };
        default:
          return { downloadCount: 'desc' };
      }
    })();

    const [skills, total] = await Promise.all([
      prisma.skill.findMany({
        where,
        orderBy,
        skip,
        take,
        include: {
          author: {
            select: { username: true, displayName: true, avatarUrl: true },
          },
          organization: {
            select: { slug: true, displayName: true },
          },
          versions: {
            select: { version: true },
            orderBy: { publishedAt: 'desc' },
            take: 1,
          },
        },
      }),
      prisma.skill.count({ where }),
    ]);

    const skillSummaries: SkillSummary[] = skills.map(skill => ({
      id: skill.id,
      name: skill.name,
      description: skill.description,
      version: skill.versions[0]?.version || '0.0.0',
      author: {
        username: skill.author.username,
        displayName: skill.author.displayName,
        avatarUrl: skill.author.avatarUrl || undefined,
      },
      organization: skill.organization ? {
        slug: skill.organization.slug,
        displayName: skill.organization.displayName,
      } : undefined,
      category: skill.category,
      pricingType: skill.pricingType,
      price: skill.price ? Number(skill.price) : undefined,
      currency: skill.currency,
      downloadCount: skill.downloadCount,
      avgRating: skill.avgRating ? Number(skill.avgRating) : undefined,
      reviewCount: skill.reviewCount,
      securityStatus: skill.securityStatus,
      verificationStatus: skill.verificationStatus,
      isPrivate: skill.isPrivate,
      publishedAt: skill.publishedAt!,
    }));

    return {
      skills: skillSummaries,
      pagination: createPaginationMeta(page, limit, total),
    };
  }

  async getSkill(name: string, userId?: string): Promise<SkillDetail> {
    const skill = await prisma.skill.findUnique({
      where: { name },
      include: {
        author: {
          select: { id: true, username: true, displayName: true, avatarUrl: true },
        },
        organization: {
          select: { id: true, slug: true, displayName: true },
        },
        versions: {
          orderBy: { publishedAt: 'desc' },
        },
      },
    });

    if (!skill) {
      throw Errors.skillNotFound(name);
    }

    // Check access for private skills
    if (skill.isPrivate) {
      if (!userId) {
        throw Errors.forbidden('This skill is private');
      }
      
      const hasAccess = await this.checkPrivateAccess(skill.id, userId);
      if (!hasAccess) {
        throw Errors.forbidden('You do not have access to this private skill');
      }
    }

    const latestVersion = skill.versions[0];
    if (!latestVersion) {
      throw Errors.versionNotFound(name, 'latest');
    }

    const manifest = latestVersion.manifest as unknown as SkillManifest;

    return {
      id: skill.id,
      name: skill.name,
      description: skill.description,
      authorId: skill.authorId,
      longDescription: skill.longDescription || undefined,
      readme: skill.readme || undefined,
      version: latestVersion.version,
      author: {
        username: skill.author.username,
        displayName: skill.author.displayName,
        avatarUrl: skill.author.avatarUrl || undefined,
      },
      organization: skill.organization ? {
        slug: skill.organization.slug,
        displayName: skill.organization.displayName,
      } : undefined,
      category: skill.category,
      keywords: skill.keywords,
      capabilities: skill.capabilities,
      pricingType: skill.pricingType,
      price: skill.price ? Number(skill.price) : undefined,
      currency: skill.currency,
      downloadCount: skill.downloadCount,
      avgRating: skill.avgRating ? Number(skill.avgRating) : undefined,
      reviewCount: skill.reviewCount,
      securityStatus: skill.securityStatus,
      verificationStatus: skill.verificationStatus,
      isPrivate: skill.isPrivate,
      isDeprecated: skill.isDeprecated,
      deprecationMessage: skill.deprecationMessage || undefined,
      license: skill.license,
      repository: skill.repository || undefined,
      documentation: skill.documentation || undefined,
      homepage: skill.homepage || undefined,
      publishedAt: skill.publishedAt!,
      versions: skill.versions.map(v => ({
        version: v.version,
        downloadCount: v.downloadCount,
        publishedAt: v.publishedAt,
        deprecatedAt: v.deprecatedAt || undefined,
      })),
      latestVersion: {
        version: latestVersion.version,
        manifest,
        sdkVersion: latestVersion.sdkVersion,
        mcpVersion: latestVersion.mcpVersion || undefined,
        dependencies: latestVersion.dependencies as Record<string, string>,
        tools: manifest.tools,
        changelog: latestVersion.changelog || undefined,
        downloadCount: latestVersion.downloadCount,
        publishedAt: latestVersion.publishedAt,
      },
    };
  }

  async getVersion(name: string, version: string, userId?: string): Promise<VersionDetail> {
    // Resolve version if it's a range
    const resolvedVersion = version === 'latest' 
      ? await resolveVersion(name, 'latest')
      : version;

    const skill = await prisma.skill.findUnique({
      where: { name },
      include: {
        versions: {
          where: { version: resolvedVersion },
        },
      },
    });

    if (!skill) {
      throw Errors.skillNotFound(name);
    }

    // Check access for private skills
    if (skill.isPrivate && userId) {
      const hasAccess = await this.checkPrivateAccess(skill.id, userId);
      if (!hasAccess) {
        throw Errors.forbidden('You do not have access to this private skill');
      }
    } else if (skill.isPrivate) {
      throw Errors.forbidden('This skill is private');
    }

    const skillVersion = skill.versions[0];
    if (!skillVersion) {
      throw Errors.versionNotFound(name, version);
    }

    const manifest = skillVersion.manifest as unknown as SkillManifest;

    return {
      version: skillVersion.version,
      manifest,
      sdkVersion: skillVersion.sdkVersion,
      mcpVersion: skillVersion.mcpVersion || undefined,
      dependencies: skillVersion.dependencies as Record<string, string>,
      tools: manifest.tools,
      changelog: skillVersion.changelog || undefined,
      downloadCount: skillVersion.downloadCount,
      publishedAt: skillVersion.publishedAt,
    };
  }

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

  private async checkPublishPermission(skillId: string, userId: string): Promise<boolean> {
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

  private async checkPrivateAccess(skillId: string, userId: string): Promise<boolean> {
    const skill = await prisma.skill.findUnique({
      where: { id: skillId },
    });

    if (!skill) {
      return false;
    }

    // Author always has access
    if (skill.authorId === userId) {
      return true;
    }

    // Organization members have access to org's private skills
    if (skill.organizationId) {
      const membership = await prisma.organizationMember.findUnique({
        where: {
          organizationId_userId: { organizationId: skill.organizationId, userId },
        },
      });

      return !!membership;
    }

    return false;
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

  async findSimilarSkills(name: string, limit: number = 5): Promise<Array<{
    name: string;
    description: string;
    downloadCount: number;
    avgRating: number | null;
  }>> {
    const skill = await prisma.skill.findUnique({
      where: { name },
    });

    if (!skill) {
      return [];
    }

    // Find skills in the same category with similar keywords
    const similarSkills = await prisma.skill.findMany({
      where: {
        AND: [
          { name: { not: name } },
          { isPrivate: false },
          { isDeprecated: false },
          { publishedAt: { not: null } },
          {
            OR: [
              { category: skill.category },
              { keywords: { hasSome: skill.keywords } },
            ],
          },
        ],
      },
      orderBy: { downloadCount: 'desc' },
      take: limit,
      select: {
        name: true,
        description: true,
        downloadCount: true,
        avgRating: true,
      },
    });

    return similarSkills.map(s => ({
      name: s.name,
      description: s.description,
      downloadCount: s.downloadCount,
      avgRating: s.avgRating ? Number(s.avgRating) : null,
    }));
  }
}

export const registryService = new RegistryService();
