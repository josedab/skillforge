import bcrypt from 'bcryptjs';

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import { generateTokenPair, verifyAccessToken, verifyRefreshToken } from './jwt';
import { verifyApiKey } from './api-keys';
import { exchangeCodeForToken, getGitHubUser } from './github-oauth';
import type { AuthUser, TokenPair } from './types';

const logger = createChildLogger('auth-service');

const SALT_ROUNDS = 12;

export interface RegisterInput {
  email: string;
  username: string;
  password: string;
  displayName: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export class AuthService {
  async register(input: RegisterInput): Promise<{ user: AuthUser; tokens: TokenPair }> {
    const { email, username, password, displayName } = input;

    // Check if email or username already exists
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email }, { username }],
      },
    });

    if (existingUser) {
      if (existingUser.email === email) {
        throw Errors.conflict('Email already registered', { field: 'email' });
      }
      throw Errors.conflict('Username already taken', { field: 'username' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Create user
    const user = await prisma.user.create({
      data: {
        email,
        username,
        displayName,
        passwordHash,
      },
    });

    logger.info({ userId: user.id, username }, 'User registered');

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
    };

    const tokens = generateTokenPair(authUser);

    return { user: authUser, tokens };
  }

  async login(input: LoginInput): Promise<{ user: AuthUser; tokens: TokenPair }> {
    const { email, password } = input;

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.passwordHash) {
      throw Errors.unauthorized('Invalid credentials');
    }

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      throw Errors.unauthorized('Invalid credentials');
    }

    // Update last login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    logger.info({ userId: user.id }, 'User logged in');

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
    };

    const tokens = generateTokenPair(authUser);

    return { user: authUser, tokens };
  }

  async loginWithGitHub(code: string): Promise<{ user: AuthUser; tokens: TokenPair; isNewUser: boolean }> {
    // Exchange code for token
    const tokenResponse = await exchangeCodeForToken(code);
    
    // Get GitHub user info
    const githubUser = await getGitHubUser(tokenResponse.access_token);

    if (!githubUser.email) {
      throw Errors.validation('GitHub account must have a verified email');
    }

    // Check if user exists
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { githubId: githubUser.id.toString() },
          { email: githubUser.email },
        ],
      },
    });

    let isNewUser = false;

    if (!user) {
      // Create new user
      isNewUser = true;
      
      // Generate unique username from GitHub login
      let username = githubUser.login;
      let counter = 0;
      while (await prisma.user.findUnique({ where: { username } })) {
        counter++;
        username = `${githubUser.login}${counter}`;
      }

      user = await prisma.user.create({
        data: {
          email: githubUser.email,
          username,
          displayName: githubUser.name || githubUser.login,
          avatarUrl: githubUser.avatar_url,
          githubId: githubUser.id.toString(),
          githubUsername: githubUser.login,
          emailVerified: new Date(), // GitHub emails are verified
          lastLoginAt: new Date(),
        },
      });

      logger.info({ userId: user.id, githubId: githubUser.id }, 'User registered via GitHub');
    } else {
      // Update existing user
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          githubId: githubUser.id.toString(),
          githubUsername: githubUser.login,
          avatarUrl: user.avatarUrl || githubUser.avatar_url,
          lastLoginAt: new Date(),
        },
      });

      logger.info({ userId: user.id }, 'User logged in via GitHub');
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
      githubId: user.githubId || undefined,
    };

    const tokens = generateTokenPair(authUser);

    return { user: authUser, tokens, isNewUser };
  }

  async refreshToken(refreshToken: string): Promise<TokenPair> {
    const payload = verifyRefreshToken(refreshToken);

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user) {
      throw Errors.unauthorized('User not found');
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
    };

    return generateTokenPair(authUser);
  }

  async verifyToken(token: string): Promise<AuthUser> {
    const payload = verifyAccessToken(token);

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
    });

    if (!user) {
      throw Errors.unauthorized('User not found');
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
    };
  }

  async verifyApiKeyAuth(key: string): Promise<AuthUser> {
    const keyPayload = await verifyApiKey(key);

    const user = await prisma.user.findUnique({
      where: { id: keyPayload.userId },
    });

    if (!user) {
      throw Errors.unauthorized('User not found');
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
    };
  }

  async getUserById(userId: string): Promise<AuthUser | null> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl || undefined,
    };
  }
}

export const authService = new AuthService();
