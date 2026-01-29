import { FastifyInstance } from 'fastify';
import { z } from 'zod';

import { Errors } from '@skillforge/shared/errors';
import { authService, createApiKey, listApiKeys, revokeApiKey } from '@skillforge/auth-service';
import { authenticate } from '../middleware/auth';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

const registerSchema = z.object({
  email: z.string().email(),
  username: z.string().min(3).max(30).regex(/^[a-zA-Z0-9_-]+$/),
  password: z.string().min(8),
  displayName: z.string().min(1).max(100),
});

const createApiKeySchema = z.object({
  name: z.string().min(1).max(100),
  scopes: z.array(z.enum(['read', 'write', 'publish', 'admin'])).default(['read']),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // Login with email/password
  app.post('/login', {
    schema: {
      description: 'Login with email and password',
      tags: ['Authentication'],
      body: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string', format: 'email' },
          password: { type: 'string', minLength: 8 },
        },
      },
      response: {
        200: {
          type: 'object',
          properties: {
            token: { type: 'string' },
            refreshToken: { type: 'string' },
            expiresIn: { type: 'number' },
            user: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                email: { type: 'string' },
                username: { type: 'string' },
                displayName: { type: 'string' },
              },
            },
          },
        },
      },
    },
  }, async (request) => {
    const body = loginSchema.parse(request.body);
    
    const { user, tokens } = await authService.login({
      email: body.email,
      password: body.password,
    });

    return {
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName,
      },
    };
  });

  // Register new user
  app.post('/register', {
    schema: {
      description: 'Register a new user',
      tags: ['Authentication'],
      body: {
        type: 'object',
        required: ['email', 'username', 'password', 'displayName'],
        properties: {
          email: { type: 'string', format: 'email' },
          username: { type: 'string' },
          password: { type: 'string', minLength: 8 },
          displayName: { type: 'string' },
        },
      },
    },
  }, async (request, reply) => {
    const body = registerSchema.parse(request.body);
    
    const { user, tokens } = await authService.register({
      email: body.email,
      username: body.username,
      password: body.password,
      displayName: body.displayName,
    });

    return reply.status(201).send({
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName,
      },
    });
  });

  // GitHub OAuth callback
  app.get('/github/callback', {
    schema: {
      description: 'GitHub OAuth callback',
      tags: ['Authentication'],
      querystring: {
        type: 'object',
        properties: {
          code: { type: 'string' },
          state: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { code } = request.query as { code?: string; state?: string };
    
    if (!code) {
      throw Errors.invalidInput('code', 'Missing OAuth code');
    }

    const { user, tokens, isNewUser } = await authService.loginWithGitHub(code);

    return {
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
      isNewUser,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
      },
    };
  });

  // Get current user
  app.get('/me', {
    preHandler: authenticate,
    schema: {
      description: 'Get current authenticated user',
      tags: ['Authentication'],
      security: [{ bearerAuth: [] }, { apiKey: [] }],
      response: {
        200: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            username: { type: 'string' },
            displayName: { type: 'string' },
          },
        },
      },
    },
  }, async (request) => {
    return request.user;
  });

  // Refresh token
  app.post('/refresh', {
    schema: {
      description: 'Refresh access token',
      tags: ['Authentication'],
      body: {
        type: 'object',
        required: ['refreshToken'],
        properties: {
          refreshToken: { type: 'string' },
        },
      },
    },
  }, async (request) => {
    const { refreshToken } = request.body as { refreshToken: string };

    const tokens = await authService.refreshToken(refreshToken);

    return {
      token: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresIn: tokens.expiresIn,
    };
  });

  // Create API key
  app.post('/api-keys', {
    preHandler: authenticate,
    schema: {
      description: 'Create a new API key',
      tags: ['Authentication'],
      security: [{ bearerAuth: [] }],
      body: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string' },
          scopes: { type: 'array', items: { type: 'string' } },
          expiresInDays: { type: 'integer' },
        },
      },
    },
  }, async (request, reply) => {
    const body = createApiKeySchema.parse(request.body);
    const user = request.user!;

    const apiKey = await createApiKey({
      userId: user.id,
      name: body.name,
      scopes: body.scopes,
      expiresInDays: body.expiresInDays,
    });

    return reply.status(201).send({
      message: 'API key created',
      apiKey: {
        id: apiKey.id,
        name: apiKey.name,
        keyPrefix: apiKey.keyPrefix,
        key: apiKey.key, // Only shown once
        scopes: apiKey.scopes,
        createdAt: apiKey.createdAt.toISOString(),
        expiresAt: apiKey.expiresAt?.toISOString() || null,
      },
    });
  });

  // List API keys
  app.get('/api-keys', {
    preHandler: authenticate,
    schema: {
      description: 'List all API keys for the current user',
      tags: ['Authentication'],
      security: [{ bearerAuth: [] }],
    },
  }, async (request) => {
    const user = request.user!;

    const keys = await listApiKeys(user.id);

    return {
      apiKeys: keys.map(key => ({
        id: key.id,
        name: key.name,
        keyPrefix: key.keyPrefix,
        scopes: key.scopes,
        createdAt: key.createdAt.toISOString(),
        expiresAt: key.expiresAt?.toISOString() || null,
        lastUsedAt: key.lastUsedAt?.toISOString() || null,
      })),
    };
  });

  // Revoke API key
  app.delete('/api-keys/:id', {
    preHandler: authenticate,
    schema: {
      description: 'Revoke an API key',
      tags: ['Authentication'],
      security: [{ bearerAuth: [] }],
      params: {
        type: 'object',
        properties: {
          id: { type: 'string' },
        },
        required: ['id'],
      },
    },
  }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user!;

    await revokeApiKey(id, user.id);

    return reply.status(204).send();
  });
}
