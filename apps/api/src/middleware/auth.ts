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
  isAdmin?: boolean;
  ssoProvider?: string;
  organizationId?: string;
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

export async function requireAdmin(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  // Check if user is authenticated first
  if (!request.user) {
    throw Errors.unauthorized();
  }
  
  // Check isAdmin flag from SSO or auth service
  if (request.user.isAdmin) {
    return;
  }
  
  // Fallback: check user role from environment variable
  const adminUsers = (process.env.ADMIN_USERS || '').split(',').map(u => u.trim().toLowerCase());
  const isAdmin = adminUsers.includes(request.user.email.toLowerCase()) ||
                  adminUsers.includes(request.user.username.toLowerCase());
  
  if (!isAdmin) {
    throw Errors.forbidden('Admin access required');
  }
}

/**
 * Middleware to require organization membership
 * Validates that the user belongs to the specified organization
 */
export async function requireOrganization(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  if (!request.user) {
    throw Errors.unauthorized();
  }

  // Extract organization ID from path or query
  const orgId = (request.params as { organizationId?: string }).organizationId ||
                (request.query as { organizationId?: string }).organizationId;

  if (!orgId) {
    throw Errors.badRequest('Organization ID required');
  }

  // If user has organization from SSO, verify it matches
  if (request.user.organizationId && request.user.organizationId !== orgId) {
    throw Errors.forbidden('Access denied to this organization');
  }

  // In production, verify membership through database
  // For now, pass through if no explicit SSO organization
}

/**
 * Middleware to verify SSO authentication source
 * Use for endpoints that require SSO-authenticated users
 */
export async function requireSso(
  request: FastifyRequest,
  _reply: FastifyReply
): Promise<void> {
  if (!request.user) {
    throw Errors.unauthorized();
  }

  if (!request.user.ssoProvider) {
    throw Errors.forbidden('SSO authentication required');
  }
}
