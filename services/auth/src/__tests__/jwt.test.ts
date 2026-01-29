import { describe, it, expect } from 'vitest';
import { generateTokenPair, verifyAccessToken, verifyRefreshToken, decodeToken } from '../jwt';
import type { AuthUser } from '../types';

describe('JWT utilities', () => {
  const mockUser: AuthUser = {
    id: 'user-123',
    email: 'test@example.com',
    username: 'testuser',
    displayName: 'Test User',
  };

  describe('generateTokenPair', () => {
    it('should generate access and refresh tokens', () => {
      const tokens = generateTokenPair(mockUser);

      expect(tokens.accessToken).toBeDefined();
      expect(tokens.refreshToken).toBeDefined();
      expect(tokens.expiresIn).toBe(15 * 60); // 15 minutes
    });

    it('should generate different tokens for access and refresh', () => {
      const tokens = generateTokenPair(mockUser);

      expect(tokens.accessToken).not.toBe(tokens.refreshToken);
    });

    it('should include user info in tokens', () => {
      const tokens = generateTokenPair(mockUser);
      const decoded = decodeToken(tokens.accessToken);

      expect(decoded?.sub).toBe(mockUser.id);
      expect(decoded?.email).toBe(mockUser.email);
      expect(decoded?.username).toBe(mockUser.username);
    });

    it('should set correct token types', () => {
      const tokens = generateTokenPair(mockUser);
      
      const accessDecoded = decodeToken(tokens.accessToken);
      const refreshDecoded = decodeToken(tokens.refreshToken);

      expect(accessDecoded?.type).toBe('access');
      expect(refreshDecoded?.type).toBe('refresh');
    });
  });

  describe('verifyAccessToken', () => {
    it('should verify valid access token', () => {
      const tokens = generateTokenPair(mockUser);
      const payload = verifyAccessToken(tokens.accessToken);

      expect(payload.sub).toBe(mockUser.id);
      expect(payload.type).toBe('access');
    });

    it('should reject refresh token as access token', () => {
      const tokens = generateTokenPair(mockUser);

      expect(() => verifyAccessToken(tokens.refreshToken)).toThrow();
    });

    it('should reject invalid token', () => {
      expect(() => verifyAccessToken('invalid-token')).toThrow();
    });

    it('should reject tampered token', () => {
      const tokens = generateTokenPair(mockUser);
      const tamperedToken = tokens.accessToken + 'tampered';

      expect(() => verifyAccessToken(tamperedToken)).toThrow();
    });
  });

  describe('verifyRefreshToken', () => {
    it('should verify valid refresh token', () => {
      const tokens = generateTokenPair(mockUser);
      const payload = verifyRefreshToken(tokens.refreshToken);

      expect(payload.sub).toBe(mockUser.id);
      expect(payload.type).toBe('refresh');
    });

    it('should reject access token as refresh token', () => {
      const tokens = generateTokenPair(mockUser);

      expect(() => verifyRefreshToken(tokens.accessToken)).toThrow();
    });

    it('should reject invalid token', () => {
      expect(() => verifyRefreshToken('invalid-token')).toThrow();
    });
  });

  describe('decodeToken', () => {
    it('should decode valid token without verification', () => {
      const tokens = generateTokenPair(mockUser);
      const decoded = decodeToken(tokens.accessToken);

      expect(decoded).not.toBeNull();
      expect(decoded?.sub).toBe(mockUser.id);
    });

    it('should return null for invalid token', () => {
      const decoded = decodeToken('not-a-jwt');

      expect(decoded).toBeNull();
    });

    it('should return null for empty string', () => {
      const decoded = decodeToken('');

      expect(decoded).toBeNull();
    });
  });
});
