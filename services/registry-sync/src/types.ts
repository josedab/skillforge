import { z } from 'zod';

// ============================================================================
// Enums
// ============================================================================

export type RegistryType = 'NPM' | 'PYPI' | 'MAVEN' | 'NUGET' | 'RUBYGEMS' | 'CARGO' | 'GO' | 'GITHUB' | 'GITLAB' | 'CUSTOM';
export type ConnectionStatus = 'CONNECTED' | 'DISCONNECTED' | 'ERROR' | 'SYNCING' | 'PENDING';
export type SyncDirection = 'IMPORT' | 'EXPORT' | 'BIDIRECTIONAL';
export type SyncStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export type ConflictResolution = 'LOCAL_WINS' | 'REMOTE_WINS' | 'MANUAL' | 'NEWEST_WINS';
export type PackageStatus = 'SYNCED' | 'MODIFIED' | 'CONFLICT' | 'PENDING' | 'ERROR';

// ============================================================================
// External Registries
// ============================================================================

export interface ExternalRegistry {
  id: string;
  type: RegistryType;
  name: string;
  displayName: string;
  url: string;
  apiUrl?: string;
  logoUrl?: string;
  description: string;
  features: RegistryFeatures;
  authMethods: AuthMethod[];
  rateLimit?: RateLimitConfig;
  isBuiltin: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface RegistryFeatures {
  supportsVersioning: boolean;
  supportsScoped: boolean;
  supportsPrivate: boolean;
  supportsWebhooks: boolean;
  supportsSearch: boolean;
  supportsMetadata: boolean;
  maxPackageSize?: number; // MB
}

export interface AuthMethod {
  type: 'API_KEY' | 'OAUTH' | 'TOKEN' | 'BASIC' | 'SSH';
  name: string;
  required: boolean;
  fields: AuthField[];
}

export interface AuthField {
  name: string;
  label: string;
  type: 'TEXT' | 'PASSWORD' | 'URL' | 'FILE';
  required: boolean;
  placeholder?: string;
  help?: string;
}

export interface RateLimitConfig {
  requests: number;
  windowSeconds: number;
  retryAfterSeconds: number;
}

// ============================================================================
// Registry Connections
// ============================================================================

export interface RegistryConnection {
  id: string;
  organizationId: string;
  registryId: string;
  registryType: RegistryType;
  registryName: string;
  name: string;
  status: ConnectionStatus;
  direction: SyncDirection;
  conflictResolution: ConflictResolution;
  credentials: RegistryCredentials;
  syncConfig: SyncConfig;
  mappings: PackageMapping[];
  stats: ConnectionStats;
  lastSyncAt?: Date;
  lastErrorAt?: Date;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface RegistryCredentials {
  authMethod: string;
  encryptedCredentials: Record<string, unknown>;
  scope?: string;
  expiresAt?: Date;
}

export interface SyncConfig {
  autoSync: boolean;
  syncIntervalMinutes: number;
  syncOnPublish: boolean;
  syncOnWebhook: boolean;
  filters: SyncFilters;
  transformations: PackageTransformation[];
}

export interface SyncFilters {
  includePatterns: string[];
  excludePatterns: string[];
  minVersion?: string;
  maxVersion?: string;
  tags?: string[];
  licenses?: string[];
}

export interface PackageTransformation {
  type: 'RENAME' | 'ADD_PREFIX' | 'REMOVE_PREFIX' | 'SCOPE' | 'UNSCOPE' | 'METADATA';
  config: Record<string, string>;
}

export interface PackageMapping {
  id: string;
  localPackage: string;
  remotePackage: string;
  localVersion?: string;
  remoteVersion?: string;
  direction: SyncDirection;
  status: PackageStatus;
  lastSyncedAt?: Date;
}

export interface ConnectionStats {
  totalPackages: number;
  syncedPackages: number;
  pendingPackages: number;
  errorPackages: number;
  lastSyncDuration?: number; // seconds
  totalSyncs: number;
  failedSyncs: number;
}

// ============================================================================
// Synced Packages
// ============================================================================

export interface SyncedPackage {
  id: string;
  connectionId: string;
  localSkillId: string;
  localVersion: string;
  remotePackage: string;
  remoteVersion: string;
  status: PackageStatus;
  metadata: PackageMetadata;
  syncHistory: SyncHistoryEntry[];
  lastSyncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PackageMetadata {
  name: string;
  description?: string;
  author?: string;
  license?: string;
  homepage?: string;
  repository?: string;
  keywords?: string[];
  dependencies?: Record<string, string>;
  checksum?: string;
  size?: number;
}

export interface SyncHistoryEntry {
  timestamp: Date;
  action: 'IMPORT' | 'EXPORT' | 'UPDATE' | 'CONFLICT_RESOLVED';
  fromVersion: string;
  toVersion: string;
  status: 'SUCCESS' | 'FAILED';
  error?: string;
  metadata?: Record<string, unknown>;
}

// ============================================================================
// Sync Jobs
// ============================================================================

export interface SyncJob {
  id: string;
  connectionId: string;
  status: SyncStatus;
  direction: SyncDirection;
  trigger: 'MANUAL' | 'SCHEDULED' | 'WEBHOOK' | 'PUBLISH';
  packages: SyncJobPackage[];
  progress: SyncProgress;
  logs: SyncLogEntry[];
  startedAt: Date;
  completedAt?: Date;
  error?: string;
}

export interface SyncJobPackage {
  localPackage: string;
  remotePackage: string;
  version: string;
  status: 'PENDING' | 'SYNCING' | 'COMPLETED' | 'FAILED' | 'SKIPPED';
  error?: string;
}

export interface SyncProgress {
  total: number;
  completed: number;
  failed: number;
  skipped: number;
  percentage: number;
  currentPackage?: string;
  estimatedTimeRemaining?: number; // seconds
}

export interface SyncLogEntry {
  timestamp: Date;
  level: 'INFO' | 'WARNING' | 'ERROR' | 'DEBUG';
  message: string;
  package?: string;
  details?: Record<string, unknown>;
}

// ============================================================================
// Conflicts
// ============================================================================

export interface SyncConflict {
  id: string;
  connectionId: string;
  packageId: string;
  localPackage: string;
  remotePackage: string;
  localVersion: string;
  remoteVersion: string;
  conflictType: 'VERSION' | 'CONTENT' | 'METADATA' | 'DEPENDENCY';
  localChanges: ChangeSet;
  remoteChanges: ChangeSet;
  resolvedAt?: Date;
  resolvedBy?: string;
  resolution?: 'LOCAL' | 'REMOTE' | 'MERGED';
  createdAt: Date;
}

export interface ChangeSet {
  additions: string[];
  modifications: string[];
  deletions: string[];
  metadata?: Record<string, unknown>;
}

// ============================================================================
// Webhooks
// ============================================================================

export interface RegistryWebhook {
  id: string;
  connectionId: string;
  url: string;
  secret: string;
  events: string[];
  isActive: boolean;
  lastTriggeredAt?: Date;
  failureCount: number;
  createdAt: Date;
}

// ============================================================================
// Input Schemas
// ============================================================================

export const CreateConnectionInputSchema = z.object({
  organizationId: z.string(),
  registryId: z.string(),
  name: z.string().min(3).max(100),
  direction: z.enum(['IMPORT', 'EXPORT', 'BIDIRECTIONAL']),
  conflictResolution: z.enum(['LOCAL_WINS', 'REMOTE_WINS', 'MANUAL', 'NEWEST_WINS']).default('MANUAL'),
  credentials: z.object({
    authMethod: z.string(),
    values: z.record(z.string()),
    scope: z.string().optional(),
  }),
  syncConfig: z.object({
    autoSync: z.boolean().default(true),
    syncIntervalMinutes: z.number().min(5).max(1440).default(60),
    syncOnPublish: z.boolean().default(true),
    syncOnWebhook: z.boolean().default(true),
    filters: z.object({
      includePatterns: z.array(z.string()).default(['*']),
      excludePatterns: z.array(z.string()).default([]),
      minVersion: z.string().optional(),
      maxVersion: z.string().optional(),
      tags: z.array(z.string()).optional(),
      licenses: z.array(z.string()).optional(),
    }).optional(),
  }).optional(),
});
export type CreateConnectionInput = z.infer<typeof CreateConnectionInputSchema>;

export const StartSyncInputSchema = z.object({
  connectionId: z.string(),
  direction: z.enum(['IMPORT', 'EXPORT', 'BIDIRECTIONAL']).optional(),
  packages: z.array(z.string()).optional(),
  force: z.boolean().default(false),
});
export type StartSyncInput = z.infer<typeof StartSyncInputSchema>;

export const ResolveConflictInputSchema = z.object({
  conflictId: z.string(),
  resolution: z.enum(['LOCAL', 'REMOTE', 'MERGED']),
  mergedContent: z.string().optional(),
});
export type ResolveConflictInput = z.infer<typeof ResolveConflictInputSchema>;

export const AddMappingInputSchema = z.object({
  connectionId: z.string(),
  localPackage: z.string(),
  remotePackage: z.string(),
  direction: z.enum(['IMPORT', 'EXPORT', 'BIDIRECTIONAL']).default('BIDIRECTIONAL'),
});
export type AddMappingInput = z.infer<typeof AddMappingInputSchema>;

// ============================================================================
// Built-in Registries
// ============================================================================

export const BUILTIN_REGISTRIES: Omit<ExternalRegistry, 'id' | 'createdAt' | 'updatedAt'>[] = [
  {
    type: 'NPM',
    name: 'npm',
    displayName: 'npm Registry',
    url: 'https://www.npmjs.com',
    apiUrl: 'https://registry.npmjs.org',
    logoUrl: 'https://static.npmjs.com/da3ab40fb0861d15c83854c29f5f2571.png',
    description: 'The official npm registry for JavaScript packages',
    features: {
      supportsVersioning: true,
      supportsScoped: true,
      supportsPrivate: true,
      supportsWebhooks: true,
      supportsSearch: true,
      supportsMetadata: true,
      maxPackageSize: 500,
    },
    authMethods: [
      {
        type: 'TOKEN',
        name: 'npm Token',
        required: true,
        fields: [
          { name: 'token', label: 'Access Token', type: 'PASSWORD', required: true, help: 'Generate from npm.js/settings/tokens' },
        ],
      },
    ],
    rateLimit: { requests: 1000, windowSeconds: 60, retryAfterSeconds: 60 },
    isBuiltin: true,
  },
  {
    type: 'PYPI',
    name: 'pypi',
    displayName: 'Python Package Index',
    url: 'https://pypi.org',
    apiUrl: 'https://pypi.org/pypi',
    logoUrl: 'https://pypi.org/static/images/logo-large.png',
    description: 'The official Python package repository',
    features: {
      supportsVersioning: true,
      supportsScoped: false,
      supportsPrivate: false,
      supportsWebhooks: false,
      supportsSearch: true,
      supportsMetadata: true,
      maxPackageSize: 100,
    },
    authMethods: [
      {
        type: 'API_KEY',
        name: 'PyPI API Token',
        required: true,
        fields: [
          { name: 'token', label: 'API Token', type: 'PASSWORD', required: true, help: 'Generate from pypi.org/manage/account/token/' },
        ],
      },
    ],
    rateLimit: { requests: 100, windowSeconds: 60, retryAfterSeconds: 300 },
    isBuiltin: true,
  },
  {
    type: 'GITHUB',
    name: 'github',
    displayName: 'GitHub Packages',
    url: 'https://github.com',
    apiUrl: 'https://api.github.com',
    logoUrl: 'https://github.githubassets.com/images/modules/logos_page/GitHub-Mark.png',
    description: 'GitHub Packages for npm, Docker, Maven, and more',
    features: {
      supportsVersioning: true,
      supportsScoped: true,
      supportsPrivate: true,
      supportsWebhooks: true,
      supportsSearch: true,
      supportsMetadata: true,
    },
    authMethods: [
      {
        type: 'TOKEN',
        name: 'Personal Access Token',
        required: true,
        fields: [
          { name: 'token', label: 'GitHub Token', type: 'PASSWORD', required: true, help: 'Create token with packages:read/write scopes' },
        ],
      },
    ],
    rateLimit: { requests: 5000, windowSeconds: 3600, retryAfterSeconds: 60 },
    isBuiltin: true,
  },
  {
    type: 'MAVEN',
    name: 'maven-central',
    displayName: 'Maven Central',
    url: 'https://search.maven.org',
    apiUrl: 'https://repo1.maven.org/maven2',
    logoUrl: 'https://maven.apache.org/images/maven-logo-black-on-white.png',
    description: 'Central repository for Java/JVM packages',
    features: {
      supportsVersioning: true,
      supportsScoped: true,
      supportsPrivate: false,
      supportsWebhooks: false,
      supportsSearch: true,
      supportsMetadata: true,
    },
    authMethods: [
      {
        type: 'BASIC',
        name: 'Maven Credentials',
        required: false,
        fields: [
          { name: 'username', label: 'Username', type: 'TEXT', required: true },
          { name: 'password', label: 'Password', type: 'PASSWORD', required: true },
        ],
      },
    ],
    isBuiltin: true,
  },
  {
    type: 'NUGET',
    name: 'nuget',
    displayName: 'NuGet Gallery',
    url: 'https://www.nuget.org',
    apiUrl: 'https://api.nuget.org/v3',
    logoUrl: 'https://www.nuget.org/Content/gallery/img/logo-header.svg',
    description: 'Package manager for .NET',
    features: {
      supportsVersioning: true,
      supportsScoped: false,
      supportsPrivate: false,
      supportsWebhooks: false,
      supportsSearch: true,
      supportsMetadata: true,
    },
    authMethods: [
      {
        type: 'API_KEY',
        name: 'NuGet API Key',
        required: true,
        fields: [
          { name: 'apiKey', label: 'API Key', type: 'PASSWORD', required: true, help: 'Generate from nuget.org/account/apikeys' },
        ],
      },
    ],
    isBuiltin: true,
  },
];
