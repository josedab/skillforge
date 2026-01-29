import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify, { FastifyInstance } from 'fastify';

// Mock modules before imports
vi.mock('@skillforge/auth-service', () => ({
  authService: {
    login: vi.fn(),
    register: vi.fn(),
    verifyToken: vi.fn(),
    verifyApiKeyAuth: vi.fn(),
    loginWithGitHub: vi.fn(),
    refreshToken: vi.fn(),
  },
  createApiKey: vi.fn(),
  listApiKeys: vi.fn(),
  revokeApiKey: vi.fn(),
}));

vi.mock('@skillforge/database', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    skill: {
      findMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    $queryRaw: vi.fn(),
  },
}));

vi.mock('@skillforge/search-service', () => ({
  searchService: {
    search: vi.fn(),
    getRecommendations: vi.fn(),
  },
}));

import { authService, createApiKey } from '@skillforge/auth-service';
import { prisma } from '@skillforge/database';
import { healthRoutes } from '../routes/health';

describe('API Routes', () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.clearAllMocks();
    app = Fastify();
  });

  describe('Health Routes', () => {
    beforeEach(async () => {
      await app.register(healthRoutes);
      await app.ready();
    });

    it('GET / should return healthy status', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.status).toBe('healthy');
      expect(body.timestamp).toBeDefined();
    });

    it('GET /ready should return readiness status', async () => {
      vi.mocked(prisma.$queryRaw).mockResolvedValue([{ '?column?': 1 }]);

      const response = await app.inject({
        method: 'GET',
        url: '/ready',
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      expect(body.ready).toBeDefined();
      expect(body.checks).toBeDefined();
    });
  });
});

describe('Auth service mocking', () => {
  it('authService mock should be available', () => {
    expect(authService).toBeDefined();
    expect(authService.login).toBeDefined();
    expect(vi.isMockFunction(authService.login)).toBe(true);
  });

  it('createApiKey mock should be available', () => {
    expect(createApiKey).toBeDefined();
    expect(vi.isMockFunction(createApiKey)).toBe(true);
  });
});
