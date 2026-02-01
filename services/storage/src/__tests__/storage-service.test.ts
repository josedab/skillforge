import { describe, it, expect, vi, beforeEach } from 'vitest';

// Create mock functions before vi.mock
const mockSendFn = vi.fn();

// Mock AWS SDK
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn().mockImplementation(() => ({
    send: mockSendFn,
  })),
  PutObjectCommand: vi.fn().mockImplementation((params) => ({ type: 'put', ...params })),
  GetObjectCommand: vi.fn().mockImplementation((params) => ({ type: 'get', ...params })),
  DeleteObjectCommand: vi.fn().mockImplementation((params) => ({ type: 'delete', ...params })),
  HeadObjectCommand: vi.fn().mockImplementation((params) => ({ type: 'head', ...params })),
  ListObjectsV2Command: vi.fn().mockImplementation((params) => ({ type: 'list', ...params })),
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: vi.fn().mockResolvedValue('https://signed-url.example.com/file'),
}));

// Mock logger
vi.mock('@skillforge/shared/logger', () => ({
  createChildLogger: vi.fn().mockReturnValue({
    info: vi.fn(),
    debug: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  }),
}));

// Mock errors
vi.mock('@skillforge/shared/errors', () => ({
  Errors: {
    internal: vi.fn().mockImplementation((msg: string) => {
      const err = new Error(msg);
      err.name = 'InternalError';
      return err;
    }),
    notFound: vi.fn().mockImplementation((resource: string) => {
      const err = new Error(`${resource} not found`);
      err.name = 'NotFoundError';
      return err;
    }),
  },
}));

// Import dynamically to avoid hoisting issues
describe('StorageService', () => {
  let StorageService: typeof import('../storage-service.js').StorageService;
  let service: InstanceType<typeof StorageService>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const mod = await import('../storage-service.js');
    StorageService = mod.StorageService;
    service = new StorageService({
      bucket: 'test-bucket',
      accessKeyId: 'test-key',
      secretAccessKey: 'test-secret',
    });
  });

  describe('upload', () => {
    it('should upload a buffer successfully', async () => {
      mockSendFn.mockResolvedValue({});

      const result = await service.upload('test/file.txt', Buffer.from('hello world'));

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        type: 'put',
        Bucket: 'test-bucket',
        Key: 'test/file.txt',
      }));
      expect(result).toContain('test-bucket');
      expect(result).toContain('test/file.txt');
    });

    it('should upload a string successfully', async () => {
      mockSendFn.mockResolvedValue({});

      await service.upload('test/file.txt', 'hello world');

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        type: 'put',
        Key: 'test/file.txt',
      }));
    });

    it('should apply content type option', async () => {
      mockSendFn.mockResolvedValue({});

      await service.upload('test/file.json', '{}', { contentType: 'application/json' });

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        ContentType: 'application/json',
      }));
    });

    it('should apply metadata option', async () => {
      mockSendFn.mockResolvedValue({});

      await service.upload('test/file.txt', 'content', {
        metadata: { 'x-custom': 'value' },
      });

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        Metadata: { 'x-custom': 'value' },
      }));
    });

    it('should throw on upload failure', async () => {
      mockSendFn.mockRejectedValue(new Error('S3 error'));

      await expect(service.upload('test/file.txt', Buffer.from('data')))
        .rejects.toThrow();
    });
  });

  describe('download', () => {
    it('should download a file successfully', async () => {
      const chunks = [Buffer.from('hello'), Buffer.from(' world')];
      mockSendFn.mockResolvedValue({
        Body: (async function* () {
          for (const chunk of chunks) {
            yield chunk;
          }
        })(),
      });

      const result = await service.download('test/file.txt');

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        type: 'get',
        Key: 'test/file.txt',
      }));
      expect(result.toString()).toBe('hello world');
    });

    it('should throw on empty body', async () => {
      mockSendFn.mockResolvedValue({ Body: null });

      await expect(service.download('test/file.txt')).rejects.toThrow();
    });

    it('should throw on download failure', async () => {
      mockSendFn.mockRejectedValue(new Error('Not found'));

      await expect(service.download('nonexistent')).rejects.toThrow('not found');
    });
  });

  describe('delete', () => {
    it('should delete a file successfully', async () => {
      mockSendFn.mockResolvedValue({});

      await service.delete('test/file.txt');

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        type: 'delete',
        Key: 'test/file.txt',
      }));
    });

    it('should throw on delete failure', async () => {
      mockSendFn.mockRejectedValue(new Error('Delete failed'));

      await expect(service.delete('test/file.txt')).rejects.toThrow();
    });
  });

  describe('exists', () => {
    it('should return true if file exists', async () => {
      mockSendFn.mockResolvedValue({});

      const result = await service.exists('test/file.txt');

      expect(result).toBe(true);
      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        type: 'head',
        Key: 'test/file.txt',
      }));
    });

    it('should return false if file does not exist', async () => {
      mockSendFn.mockRejectedValue(new Error('Not found'));

      const result = await service.exists('nonexistent');

      expect(result).toBe(false);
    });
  });

  describe('getMetadata', () => {
    it('should return file metadata', async () => {
      const lastModified = new Date();
      mockSendFn.mockResolvedValue({
        ContentLength: 1024,
        ContentType: 'text/plain',
        LastModified: lastModified,
      });

      const result = await service.getMetadata('test/file.txt');

      expect(result.size).toBe(1024);
      expect(result.contentType).toBe('text/plain');
      expect(result.lastModified).toBe(lastModified);
    });

    it('should throw if file not found', async () => {
      mockSendFn.mockRejectedValue(new Error('Not found'));

      await expect(service.getMetadata('nonexistent')).rejects.toThrow('not found');
    });
  });

  describe('list', () => {
    it('should list files with prefix', async () => {
      mockSendFn.mockResolvedValue({
        Contents: [
          { Key: 'prefix/file1.txt' },
          { Key: 'prefix/file2.txt' },
        ],
      });

      const result = await service.list('prefix/');

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        type: 'list',
        Prefix: 'prefix/',
      }));
      expect(result).toEqual(['prefix/file1.txt', 'prefix/file2.txt']);
    });

    it('should return empty array if no files', async () => {
      mockSendFn.mockResolvedValue({ Contents: [] });

      const result = await service.list('empty/');

      expect(result).toEqual([]);
    });

    it('should throw on list failure', async () => {
      mockSendFn.mockRejectedValue(new Error('List failed'));

      await expect(service.list('prefix/')).rejects.toThrow();
    });
  });

  describe('getSignedUploadUrl', () => {
    it('should generate a signed upload URL', async () => {
      const result = await service.getSignedUploadUrl('test/file.txt');

      expect(result).toBe('https://signed-url.example.com/file');
    });

    it('should accept custom expiration', async () => {
      const { getSignedUrl } = await import('@aws-sdk/s3-request-presigner');
      
      await service.getSignedUploadUrl('test/file.txt', { expiresIn: 7200 });

      expect(getSignedUrl).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        { expiresIn: 7200 }
      );
    });
  });

  describe('getSignedDownloadUrl', () => {
    it('should generate a signed download URL', async () => {
      const result = await service.getSignedDownloadUrl('test/file.txt');

      expect(result).toBe('https://signed-url.example.com/file');
    });
  });

  describe('uploadPackage', () => {
    it('should upload package with correct key format', async () => {
      mockSendFn.mockResolvedValue({});

      await service.uploadPackage('@acme/my-skill', '1.0.0', Buffer.from('package data'));

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        type: 'put',
        Key: 'packages/acme-my-skill/1.0.0/package.tgz',
        ContentType: 'application/gzip',
      }));
    });

    it('should include skill metadata', async () => {
      mockSendFn.mockResolvedValue({});

      await service.uploadPackage('@acme/skill', '2.0.0', Buffer.from('data'));

      expect(mockSendFn).toHaveBeenCalledWith(expect.objectContaining({
        Metadata: {
          'x-skill-name': '@acme/skill',
          'x-skill-version': '2.0.0',
        },
      }));
    });
  });

  describe('getPackageUrl', () => {
    it('should return signed URL for package', async () => {
      const result = await service.getPackageUrl('@acme/my-skill', '1.0.0');

      expect(result).toBe('https://signed-url.example.com/file');
    });
  });
});
