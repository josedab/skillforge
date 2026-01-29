export interface AuthUser {
  id: string;
  email: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  githubId?: string;
}

export interface JwtPayload {
  sub: string;  // user id
  email: string;
  username: string;
  type: 'access' | 'refresh';
  iat: number;
  exp: number;
}

export interface ApiKeyPayload {
  userId: string;
  keyId: string;
  scopes: string[];
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface GitHubUser {
  id: number;
  login: string;
  name: string | null;
  email: string | null;
  avatar_url: string;
}
