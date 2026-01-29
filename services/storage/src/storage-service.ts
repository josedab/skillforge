import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

import { createChildLogger } from '@skillforge/shared/logger';
import { Errors } from '@skillforge/shared/errors';

const logger = createChildLogger('storage-service');

export interface StorageConfig {
  endpoint?: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
}

export interface UploadOptions {
  contentType?: string;
  metadata?: Record<string, string>;
}

export interface SignedUrlOptions {
  expiresIn?: number; // seconds
}

export class StorageService {
  private client: S3Client;
  private bucket: string;

  constructor(config?: Partial<StorageConfig>) {
    const endpoint = config?.endpoint || process.env.S3_ENDPOINT;
    const bucket = config?.bucket || process.env.S3_BUCKET || 'skillforge-packages';
    const accessKeyId = config?.accessKeyId || process.env.S3_ACCESS_KEY || '';
    const secretAccessKey = config?.secretAccessKey || process.env.S3_SECRET_KEY || '';
    const region = config?.region || process.env.S3_REGION || 'us-east-1';

    this.bucket = bucket;
    
    this.client = new S3Client({
      endpoint,
      region,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
      forcePathStyle: !!endpoint, // Required for MinIO
    });
  }

  async upload(key: string, body: Buffer | string, options?: UploadOptions): Promise<string> {
    try {
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: typeof body === 'string' ? Buffer.from(body) : body,
        ContentType: options?.contentType || 'application/octet-stream',
        Metadata: options?.metadata,
      }));

      logger.info({ key, bucket: this.bucket }, 'File uploaded');
      
      return this.getPublicUrl(key);
    } catch (error) {
      logger.error({ error, key }, 'Upload failed');
      throw Errors.internal('Failed to upload file');
    }
  }

  async download(key: string): Promise<Buffer> {
    try {
      const response = await this.client.send(new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }));

      if (!response.Body) {
        throw new Error('Empty response body');
      }

      const chunks: Uint8Array[] = [];
      for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
        chunks.push(chunk);
      }

      return Buffer.concat(chunks);
    } catch (error) {
      logger.error({ error, key }, 'Download failed');
      throw Errors.notFound('File');
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }));

      logger.info({ key }, 'File deleted');
    } catch (error) {
      logger.error({ error, key }, 'Delete failed');
      throw Errors.internal('Failed to delete file');
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await this.client.send(new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }));
      return true;
    } catch {
      return false;
    }
  }

  async getMetadata(key: string): Promise<{ size: number; contentType?: string; lastModified?: Date }> {
    try {
      const response = await this.client.send(new HeadObjectCommand({
        Bucket: this.bucket,
        Key: key,
      }));

      return {
        size: response.ContentLength || 0,
        contentType: response.ContentType,
        lastModified: response.LastModified,
      };
    } catch {
      throw Errors.notFound('File');
    }
  }

  async list(prefix: string): Promise<string[]> {
    try {
      const response = await this.client.send(new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
      }));

      return (response.Contents || []).map(obj => obj.Key!).filter(Boolean);
    } catch (error) {
      logger.error({ error, prefix }, 'List failed');
      throw Errors.internal('Failed to list files');
    }
  }

  async getSignedUploadUrl(key: string, options?: SignedUrlOptions): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    return getSignedUrl(this.client, command, {
      expiresIn: options?.expiresIn || 3600,
    });
  }

  async getSignedDownloadUrl(key: string, options?: SignedUrlOptions): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
    });

    return getSignedUrl(this.client, command, {
      expiresIn: options?.expiresIn || 3600,
    });
  }

  private getPublicUrl(key: string): string {
    const endpoint = process.env.S3_ENDPOINT;
    if (endpoint) {
      return `${endpoint}/${this.bucket}/${key}`;
    }
    return `https://${this.bucket}.s3.amazonaws.com/${key}`;
  }

  // Package-specific helpers
  async uploadPackage(skillName: string, version: string, data: Buffer): Promise<string> {
    const key = `packages/${skillName.replace('@', '').replace('/', '-')}/${version}/package.tgz`;
    return this.upload(key, data, {
      contentType: 'application/gzip',
      metadata: {
        'x-skill-name': skillName,
        'x-skill-version': version,
      },
    });
  }

  async getPackageUrl(skillName: string, version: string): Promise<string> {
    const key = `packages/${skillName.replace('@', '').replace('/', '-')}/${version}/package.tgz`;
    return this.getSignedDownloadUrl(key, { expiresIn: 3600 });
  }
}

export const storageService = new StorageService();
