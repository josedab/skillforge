import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

import type { GitHubUser } from './types';

const logger = createChildLogger('github-oauth');

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID;
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET;
const GITHUB_CALLBACK_URL = process.env.GITHUB_CALLBACK_URL;

export interface GitHubTokenResponse {
  access_token: string;
  token_type: string;
  scope: string;
}

export function getGitHubAuthUrl(state: string): string {
  if (!GITHUB_CLIENT_ID) {
    throw Errors.internal('GitHub OAuth not configured');
  }

  const params = new URLSearchParams({
    client_id: GITHUB_CLIENT_ID,
    redirect_uri: GITHUB_CALLBACK_URL || '',
    scope: 'read:user user:email',
    state,
  });

  return `https://github.com/login/oauth/authorize?${params.toString()}`;
}

export async function exchangeCodeForToken(code: string): Promise<GitHubTokenResponse> {
  if (!GITHUB_CLIENT_ID || !GITHUB_CLIENT_SECRET) {
    throw Errors.internal('GitHub OAuth not configured');
  }

  const response = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      client_id: GITHUB_CLIENT_ID,
      client_secret: GITHUB_CLIENT_SECRET,
      code,
    }),
  });

  if (!response.ok) {
    logger.error({ status: response.status }, 'GitHub token exchange failed');
    throw Errors.internal('Failed to exchange GitHub code for token');
  }

  const data = await response.json() as GitHubTokenResponse & { error?: string };
  
  if (data.error) {
    logger.error({ error: data.error }, 'GitHub OAuth error');
    throw Errors.unauthorized('GitHub authentication failed');
  }

  return data;
}

export async function getGitHubUser(accessToken: string): Promise<GitHubUser> {
  const response = await fetch('https://api.github.com/user', {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Accept': 'application/vnd.github.v3+json',
    },
  });

  if (!response.ok) {
    logger.error({ status: response.status }, 'GitHub user fetch failed');
    throw Errors.internal('Failed to fetch GitHub user');
  }

  const user = await response.json() as GitHubUser;

  // Get primary email if not public
  if (!user.email) {
    const emailResponse = await fetch('https://api.github.com/user/emails', {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'Accept': 'application/vnd.github.v3+json',
      },
    });

    if (emailResponse.ok) {
      const emails = await emailResponse.json() as Array<{ email: string; primary: boolean; verified: boolean }>;
      const primaryEmail = emails.find(e => e.primary && e.verified);
      if (primaryEmail) {
        user.email = primaryEmail.email;
      }
    }
  }

  return user;
}
