/**
 * User mapping utilities to eliminate duplication
 * across auth service methods
 */

import type { AuthUser } from './types';

/**
 * Database user record shape (partial - only fields needed for mapping)
 */
export interface UserRecord {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  githubId?: string | null;
}

/**
 * Maps a database user record to an AuthUser object
 */
export function toAuthUser(user: UserRecord): AuthUser {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl || undefined,
    githubId: user.githubId || undefined,
  };
}

/**
 * Maps a partial user record (e.g., from select query) to AuthUser
 * Throws if required fields are missing
 */
export function toAuthUserFromPartial(user: Partial<UserRecord> & { id: string }): AuthUser {
  if (!user.email || !user.username || !user.displayName) {
    throw new Error('Missing required user fields for AuthUser mapping');
  }

  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl || undefined,
    githubId: user.githubId || undefined,
  };
}
