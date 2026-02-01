import { Prisma, PrismaClient, Skill, SkillVersion, SkillCategory } from '@prisma/client';

export interface PaginationOptions {
  page?: number;
  limit?: number;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

interface PaginationParams {
  skip: number;
  take: number;
  page: number;
  limit: number;
}

function parsePagination(options: PaginationOptions = {}): PaginationParams {
  const page = Math.max(1, options.page ?? 1);
  const limit = Math.min(100, Math.max(1, options.limit ?? 20));
  const skip = (page - 1) * limit;
  return { skip, take: limit, page, limit };
}

function createPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  const totalPages = Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrevious: page > 1,
  };
}

export interface SkillWithRelations extends Skill {
  author: {
    username: string;
    displayName: string;
    avatarUrl: string | null;
  };
  organization?: {
    slug: string;
    displayName: string;
  } | null;
}

export interface SkillDetailWithRelations extends SkillWithRelations {
  versions: SkillVersion[];
  latestVersion: SkillVersion | null;
}

export interface SkillListFilters {
  category?: SkillCategory;
  authorId?: string;
  organizationId?: string;
  includePrivate?: boolean;
  isPublic?: boolean;
}

export type SkillSortField = 'downloads' | 'rating' | 'newest' | 'name';

export interface SkillListOptions extends PaginationOptions {
  filters?: SkillListFilters;
  sort?: SkillSortField;
}

export interface SkillListResult<T> {
  skills: T[];
  pagination: PaginationMeta;
}

/**
 * Repository interface for Skill data access.
 * Abstracts Prisma implementation details from services.
 */
export interface ISkillRepository {
  findById(id: string): Promise<SkillDetailWithRelations | null>;
  findByNameAndAuthor(name: string, authorId: string): Promise<Skill | null>;
  findByNameAndOrg(name: string, organizationId: string): Promise<Skill | null>;
  list(options: SkillListOptions): Promise<SkillListResult<SkillWithRelations>>;
  create(data: Prisma.SkillCreateInput): Promise<Skill>;
  update(id: string, data: Prisma.SkillUpdateInput): Promise<Skill>;
  delete(id: string): Promise<void>;
  incrementDownloads(id: string): Promise<void>;
  getDownloadCount(id: string): Promise<number>;
}

/**
 * Prisma implementation of the Skill Repository.
 */
export class SkillRepository implements ISkillRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<SkillDetailWithRelations | null> {
    const result = await this.prisma.skill.findUnique({
      where: { id },
      include: {
        author: {
          select: {
            username: true,
            displayName: true,
            avatarUrl: true,
          },
        },
        organization: {
          select: {
            slug: true,
            displayName: true,
          },
        },
        versions: {
          orderBy: { publishedAt: 'desc' },
        },
      },
    });
    
    if (!result) return null;
    
    // Add latestVersion from the first version
    const latestVersion = result.versions[0] || null;
    
    return {
      ...result,
      latestVersion,
    } as SkillDetailWithRelations;
  }

  async findByNameAndAuthor(name: string, authorId: string): Promise<Skill | null> {
    return this.prisma.skill.findFirst({
      where: { name, authorId },
    });
  }

  async findByNameAndOrg(name: string, organizationId: string): Promise<Skill | null> {
    return this.prisma.skill.findFirst({
      where: { name, organizationId },
    });
  }

  async list(options: SkillListOptions): Promise<SkillListResult<SkillWithRelations>> {
    const { skip, take, page, limit } = parsePagination(options);
    const { filters = {}, sort = 'newest' } = options;

    const where = this.buildWhereClause(filters);
    const orderBy = this.buildOrderBy(sort);

    const [skills, total] = await Promise.all([
      this.prisma.skill.findMany({
        where,
        orderBy,
        skip,
        take,
        include: {
          author: {
            select: {
              username: true,
              displayName: true,
              avatarUrl: true,
            },
          },
          organization: {
            select: {
              slug: true,
              displayName: true,
            },
          },
        },
      }),
      this.prisma.skill.count({ where }),
    ]);

    return {
      skills,
      pagination: createPaginationMeta(total, page, limit),
    };
  }

  async create(data: Prisma.SkillCreateInput): Promise<Skill> {
    return this.prisma.skill.create({ data });
  }

  async update(id: string, data: Prisma.SkillUpdateInput): Promise<Skill> {
    return this.prisma.skill.update({
      where: { id },
      data,
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.skill.delete({ where: { id } });
  }

  async incrementDownloads(id: string): Promise<void> {
    await this.prisma.skill.update({
      where: { id },
      data: { downloadCount: { increment: 1 } },
    });
  }

  async getDownloadCount(id: string): Promise<number> {
    const skill = await this.prisma.skill.findUnique({
      where: { id },
      select: { downloadCount: true },
    });
    return skill?.downloadCount ?? 0;
  }

  private buildWhereClause(filters: SkillListFilters): Prisma.SkillWhereInput {
    const where: Prisma.SkillWhereInput = {};

    if (filters.category) {
      where.category = filters.category;
    }

    if (filters.authorId) {
      where.authorId = filters.authorId;
    }

    if (filters.organizationId) {
      where.organizationId = filters.organizationId;
    }

    if (!filters.includePrivate) {
      where.isPrivate = false;
    }

    if (filters.isPublic !== undefined) {
      where.isPrivate = !filters.isPublic;
    }

    return where;
  }

  private buildOrderBy(sort: SkillSortField): Prisma.SkillOrderByWithRelationInput {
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
        return { publishedAt: 'desc' };
    }
  }
}

// Factory function for creating repository with injected dependencies
export function createSkillRepository(prisma: PrismaClient): ISkillRepository {
  return new SkillRepository(prisma);
}
