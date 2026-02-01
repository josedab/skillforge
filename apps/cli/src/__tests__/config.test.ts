import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

describe('Config Utils', () => {
  let mockStore: Map<string, unknown>;

  beforeEach(() => {
    vi.resetModules();
    mockStore = new Map();
    mockStore.set('apiUrl', 'https://api.skillforge.dev');

    // Mock Conf class
    vi.doMock('conf', () => ({
      default: vi.fn().mockImplementation(() => ({
        get: (key: string) => mockStore.get(key),
        set: (key: string, value: unknown) => mockStore.set(key, value),
        delete: (key: string) => mockStore.delete(key),
      })),
    }));
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('getConfig', () => {
    it('should return config object with defaults', async () => {
      const { getConfig } = await import('../utils/config');
      const config = getConfig();

      expect(config).toEqual({
        apiUrl: 'https://api.skillforge.dev',
        authToken: undefined,
        apiKey: undefined,
        username: undefined,
      });
    });

    it('should return stored values', async () => {
      mockStore.set('authToken', 'test-token');
      mockStore.set('username', 'testuser');

      const { getConfig } = await import('../utils/config');
      const config = getConfig();

      expect(config.authToken).toBe('test-token');
      expect(config.username).toBe('testuser');
    });
  });

  describe('setConfig', () => {
    it('should set config value', async () => {
      const { setConfig, getConfig } = await import('../utils/config');
      
      setConfig('authToken', 'new-token');
      
      expect(mockStore.get('authToken')).toBe('new-token');
    });

    it('should delete config value when set to undefined', async () => {
      mockStore.set('authToken', 'test-token');
      
      const { setConfig } = await import('../utils/config');
      setConfig('authToken', undefined);
      
      expect(mockStore.has('authToken')).toBe(false);
    });
  });

  describe('clearAuth', () => {
    it('should clear all auth-related config', async () => {
      mockStore.set('authToken', 'test-token');
      mockStore.set('apiKey', 'test-key');
      mockStore.set('username', 'testuser');

      const { clearAuth } = await import('../utils/config');
      clearAuth();

      expect(mockStore.has('authToken')).toBe(false);
      expect(mockStore.has('apiKey')).toBe(false);
      expect(mockStore.has('username')).toBe(false);
    });
  });

  describe('isAuthenticated', () => {
    it('should return false when not authenticated', async () => {
      const { isAuthenticated } = await import('../utils/config');
      expect(isAuthenticated()).toBe(false);
    });

    it('should return true when authToken is set', async () => {
      mockStore.set('authToken', 'test-token');
      
      const { isAuthenticated } = await import('../utils/config');
      expect(isAuthenticated()).toBe(true);
    });

    it('should return true when apiKey is set', async () => {
      mockStore.set('apiKey', 'sk_test_123');
      
      const { isAuthenticated } = await import('../utils/config');
      expect(isAuthenticated()).toBe(true);
    });
  });

  describe('getSkillsDir', () => {
    it('should return path relative to cwd', async () => {
      const originalCwd = process.cwd;
      process.cwd = () => '/home/user/project';

      const { getSkillsDir } = await import('../utils/config');
      const dir = getSkillsDir();

      expect(dir).toContain('.skillforge');
      expect(dir).toContain('node_modules');

      process.cwd = originalCwd;
    });
  });
});
