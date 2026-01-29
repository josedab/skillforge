import { createHash, randomBytes } from 'crypto';

import { prisma } from '@skillforge/database';
import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import type { ApiKeyPayload } from './types';

const logger = createChildLogger('api-keys');

const API_KEY_PREFIX = 'sf_';
const API_KEY_LENGTH = 32;

export interface CreateApiKeyOptions {
  userId: string;
  name: string;
  scopes?: string[];
  expiresInDays?: number;
}

export interface ApiKeyResult {
  id: string;
  name: string;
  keyPrefix: string;
  key: string;  // Full key, only returned on creation
  scopes: string[];
  createdAt: Date;
  expiresAt: Date | null;
}

function generateApiKey(): string {
  const randomPart = randomBytes(API_KEY_LENGTH).toString('base64url');
  return `${API_KEY_PREFIX}${randomPart}`;
}

function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export async function createApiKey(options: CreateApiKeyOptions): Promise<ApiKeyResult> {
  const { userId, name, scopes = ['read'], expiresInDays } = options;

  const key = generateApiKey();
  const keyHash = hashApiKey(key);
  const keyPrefix = key.substring(0, 12);

  const expiresAt = expiresInDays
    ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  const apiKey = await prisma.apiKey.create({
    data: {
      userId,
      name,
      keyHash,
      keyPrefix,
      scopes,
      expiresAt,
    },
  });

  logger.info({ userId, keyId: apiKey.id, name }, 'API key created');

  return {
    id: apiKey.id,
    name: apiKey.name,
    keyPrefix: apiKey.keyPrefix,
    key, // Only returned here
    scopes: apiKey.scopes,
    createdAt: apiKey.createdAt,
    expiresAt: apiKey.expiresAt,
  };
}

export async function verifyApiKey(key: string): Promise<ApiKeyPayload> {
  if (!key.startsWith(API_KEY_PREFIX)) {
    throw Errors.invalidApiKey();
  }

  const keyHash = hashApiKey(key);

  const apiKey = await prisma.apiKey.findUnique({
    where: { keyHash },
    include: { user: true },
  });

  if (!apiKey) {
    throw Errors.invalidApiKey();
  }

  if (apiKey.revokedAt) {
    throw Errors.invalidApiKey();
  }

  if (apiKey.expiresAt && apiKey.expiresAt < new Date()) {
    throw Errors.tokenExpired();
  }

  // Update last used timestamp
  await prisma.apiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() },
  });

  return {
    userId: apiKey.userId,
    keyId: apiKey.id,
    scopes: apiKey.scopes,
  };
}

export async function revokeApiKey(keyId: string, userId: string): Promise<void> {
  const apiKey = await prisma.apiKey.findUnique({
    where: { id: keyId },
  });

  if (!apiKey || apiKey.userId !== userId) {
    throw Errors.notFound('API key');
  }

  await prisma.apiKey.update({
    where: { id: keyId },
    data: { revokedAt: new Date() },
  });

  logger.info({ userId, keyId }, 'API key revoked');
}

export async function listApiKeys(userId: string) {
  const keys = await prisma.apiKey.findMany({
    where: {
      userId,
      revokedAt: null,
    },
    select: {
      id: true,
      name: true,
      keyPrefix: true,
      scopes: true,
      createdAt: true,
      expiresAt: true,
      lastUsedAt: true,
    },
    orderBy: { createdAt: 'desc' },
  });

  return keys;
}
