import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Mock the config module
vi.mock('../utils/config', () => ({
  getConfig: vi.fn(() => ({
    apiUrl: 'https://api.skillforge.dev',
    authToken: undefined,
    apiKey: undefined,
    username: undefined,
  })),
  setConfig: vi.fn(),
  clearAuth: vi.fn(),
  isAuthenticated: vi.fn(() => false),
  getSkillsDir: vi.fn(() => '/tmp/.skillforge'),
  getConfigDir: vi.fn(() => '/tmp/.skillforge-config'),
}));

// Mock fetch globally
const mockFetch = vi.fn();
global.fetch = mockFetch;

describe('ApiClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetModules();
  });

  describe('get', () => {
    it('should make GET request with correct headers', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ data: 'test' }),
      });

      const { ApiClient } = await import('../utils/api');
      const client = new ApiClient();
      const result = await client.get('/test');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.skillforge.dev/test',
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
          }),
        })
      );
      expect(result).toEqual({ data: 'test' });
    });

    it('should throw error on non-ok response', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ message: 'Not found' }),
      });

      const { ApiClient } = await import('../utils/api');
      const client = new ApiClient();

      await expect(client.get('/test')).rejects.toThrow('Not found');
    });

    it('should handle error response with nested error object', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        json: () => Promise.resolve({ error: { message: 'Skill not found' } }),
      });

      const { ApiClient } = await import('../utils/api');
      const client = new ApiClient();

      await expect(client.get('/skills/unknown')).rejects.toThrow('Skill not found');
    });
  });

  describe('post', () => {
    it('should make POST request with body', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      });

      const { ApiClient } = await import('../utils/api');
      const client = new ApiClient();
      const result = await client.post('/test', { name: 'test' });

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.skillforge.dev/test',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ name: 'test' }),
        })
      );
      expect(result).toEqual({ success: true });
    });

    it('should handle POST without body', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ success: true }),
      });

      const { ApiClient } = await import('../utils/api');
      const client = new ApiClient();
      await client.post('/test');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.skillforge.dev/test',
        expect.objectContaining({
          method: 'POST',
          body: undefined,
        })
      );
    });
  });

  describe('download', () => {
    it('should download file as buffer', async () => {
      const testData = new Uint8Array([1, 2, 3, 4]);
      mockFetch.mockResolvedValueOnce({
        ok: true,
        arrayBuffer: () => Promise.resolve(testData.buffer),
      });

      const { ApiClient } = await import('../utils/api');
      const client = new ApiClient();
      const result = await client.download('https://example.com/file.tgz');

      expect(result).toBeInstanceOf(Buffer);
      expect(result.length).toBe(4);
    });

    it('should throw error on download failure', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
      });

      const { ApiClient } = await import('../utils/api');
      const client = new ApiClient();

      await expect(client.download('https://example.com/file.tgz')).rejects.toThrow('Download failed');
    });
  });
});

describe('ApiClient with authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should include Bearer token when authToken is set', async () => {
    vi.doMock('../utils/config', () => ({
      getConfig: vi.fn(() => ({
        apiUrl: 'https://api.skillforge.dev',
        authToken: 'test-token',
        apiKey: undefined,
        username: 'testuser',
      })),
    }));

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ data: 'test' }),
    });

    // Re-import to get new mock
    vi.resetModules();
    const { ApiClient } = await import('../utils/api');
    const client = new ApiClient();
    await client.get('/test');

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          'Authorization': 'Bearer test-token',
        }),
      })
    );
  });

  it('should include X-API-Key when apiKey is set', async () => {
    vi.doMock('../utils/config', () => ({
      getConfig: vi.fn(() => ({
        apiUrl: 'https://api.skillforge.dev',
        authToken: undefined,
        apiKey: 'sk_test_123',
        username: undefined,
      })),
    }));

    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: () => Promise.resolve({ data: 'test' }),
    });

    vi.resetModules();
    const { ApiClient } = await import('../utils/api');
    const client = new ApiClient();
    await client.get('/test');

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          'X-API-Key': 'sk_test_123',
        }),
      })
    );
  });
});
