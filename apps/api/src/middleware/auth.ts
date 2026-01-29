import { FastifyReply, FastifyRequest } from 'fastify';
import { createLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';
import { authService } from '@skillforge/auth-service';

const logger = createLogger({ name: 'auth-middleware' });

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName?: string;
  avatarUrl?: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export async function authenticate(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  const apiKey = request.headers['x-api-key'];

  if (!authHeader && !apiKey) {
    throw Errors.unauthorized();
  }

  try {
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const user = await authService.verifyToken(token);
      request.user = user;
    } else if (apiKey) {
      const user = await authService.verifyApiKeyAuth(apiKey.toString());
      request.user = user;
    } else {
      throw Errors.unauthorized('Invalid authentication method');
    }
  } catch (error) {
    logger.warn({ error }, 'Authentication failed');
    throw Errors.unauthorized();
  }
}

export async function optionalAuth(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  const authHeader = request.headers.authorization;
  const apiKey = request.headers['x-api-key'];

  if (!authHeader && !apiKey) {
    return; // No auth provided, continue without user
  }

  try {
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      const user = await authService.verifyToken(token);
      request.user = user;
    } else if (apiKey) {
      const user = await authService.verifyApiKeyAuth(apiKey.toString());
      request.user = user;
    }
  } catch {
    // Ignore auth errors for optional auth
  }
}
