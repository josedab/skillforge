import { Prisma } from '@prisma/client';
import { prisma } from '@skillforge/database';
import { Errors } from '@skillforge/shared/errors';
import { parsePagination, createPaginationMeta } from '@skillforge/shared';

import { resolveVersion } from './version-resolver';
import type {
  SkillListOptions,
  SkillListResult,
  SkillSummary,
  SkillDetail,
  VersionDetail,
  SkillManifest,
} from './types';

/**
 * Service responsible for read-only skill operations:
 * - Listing skills with filtering/sorting
 * - Getting skill details
 * - Getting specific versions
 * - Finding similar skills
 */
export class SkillQueryService {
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

    const orderBy = this.buildOrderBy(sort);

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

    const skillSummaries: SkillSummary[] = skills.map(skill => this.toSkillSummary(skill));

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

    return this.toSkillDetail(skill, latestVersion);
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

    return this.toVersionDetail(skillVersion);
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

  // Internal access check used by both query and publish services
  async checkPrivateAccess(skillId: string, userId: string): Promise<boolean> {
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

  private buildOrderBy(sort: string): Prisma.SkillOrderByWithRelationInput {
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
  }

  private toSkillSummary(skill: {
    id: string;
    name: string;
    description: string;
    author: { username: string; displayName: string; avatarUrl: string | null };
    organization: { slug: string; displayName: string } | null;
    category: string;
    pricingType: string;
    price: Prisma.Decimal | null;
    currency: string;
    downloadCount: number;
    avgRating: Prisma.Decimal | null;
    reviewCount: number;
    securityStatus: string;
    verificationStatus: string;
    isPrivate: boolean;
    publishedAt: Date | null;
    versions: { version: string }[];
  }): SkillSummary {
    return {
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
      category: skill.category as any,
      pricingType: skill.pricingType as any,
      price: skill.price ? Number(skill.price) : undefined,
      currency: skill.currency,
      downloadCount: skill.downloadCount,
      avgRating: skill.avgRating ? Number(skill.avgRating) : undefined,
      reviewCount: skill.reviewCount,
      securityStatus: skill.securityStatus as any,
      verificationStatus: skill.verificationStatus as any,
      isPrivate: skill.isPrivate,
      publishedAt: skill.publishedAt!,
    };
  }

  private toSkillDetail(skill: any, latestVersion: any): SkillDetail {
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
      versions: skill.versions.map((v: any) => ({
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

  private toVersionDetail(skillVersion: any): VersionDetail {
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
}

export const skillQueryService = new SkillQueryService();
