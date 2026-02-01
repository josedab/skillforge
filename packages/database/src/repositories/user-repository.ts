import { Prisma, PrismaClient, User } from '@prisma/client';

export interface UserWithApiKeys extends User {
  apiKeys?: {
    id: string;
    name: string;
    keyPrefix: string;
    createdAt: Date;
    lastUsedAt: Date | null;
    expiresAt: Date | null;
    revokedAt: Date | null;
  }[];
}

/**
 * Repository interface for User data access.
 * Abstracts Prisma implementation details from services.
 */
export interface IUserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByUsername(username: string): Promise<User | null>;
  findByGitHubId(githubId: string): Promise<User | null>;
  findByIdWithApiKeys(id: string): Promise<UserWithApiKeys | null>;
  create(data: Prisma.UserCreateInput): Promise<User>;
  update(id: string, data: Prisma.UserUpdateInput): Promise<User>;
  delete(id: string): Promise<void>;
  usernameExists(username: string): Promise<boolean>;
  emailExists(email: string): Promise<boolean>;
}

/**
 * Prisma implementation of the User Repository.
 */
export class UserRepository implements IUserRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { email },
    });
  }

  async findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { username },
    });
  }

  async findByGitHubId(githubId: string): Promise<User | null> {
    return this.prisma.user.findFirst({
      where: { githubId },
    });
  }

  async findByIdWithApiKeys(id: string): Promise<UserWithApiKeys | null> {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        apiKeys: {
          select: {
            id: true,
            name: true,
            keyPrefix: true,
            createdAt: true,
            lastUsedAt: true,
            expiresAt: true,
            revokedAt: true,
          },
        },
      },
    });
  }

  async create(data: Prisma.UserCreateInput): Promise<User> {
    return this.prisma.user.create({ data });
  }

  async update(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data,
    });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.user.delete({ where: { id } });
  }

  async usernameExists(username: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true },
    });
    return user !== null;
  }

  async emailExists(email: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    return user !== null;
  }
}

// Factory function for creating repository with injected dependencies
export function createUserRepository(prisma: PrismaClient): IUserRepository {
  return new UserRepository(prisma);
}
