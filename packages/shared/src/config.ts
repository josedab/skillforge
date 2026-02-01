import { z } from 'zod';

// Environment validation schemas
const baseConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error', 'fatal']).default('info'),
});

const databaseConfigSchema = z.object({
  DATABASE_URL: z.string().url(),
});

const redisConfigSchema = z.object({
  REDIS_URL: z.string().url(),
});

const s3ConfigSchema = z.object({
  S3_ENDPOINT: z.string().url(),
  S3_BUCKET: z.string(),
  S3_ACCESS_KEY: z.string(),
  S3_SECRET_KEY: z.string(),
  S3_REGION: z.string().default('us-east-1'),
});

const searchConfigSchema = z.object({
  MEILISEARCH_URL: z.string().url().default('http://localhost:7700'),
  MEILISEARCH_API_KEY: z.string().optional(),
});

const authConfigSchema = z.object({
  JWT_SECRET: z.string().min(32),
  JWT_EXPIRES_IN: z.string().default('7d'),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_CALLBACK_URL: z.string().url().optional(),
});

const stripeConfigSchema = z.object({
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_CONNECT_CLIENT_ID: z.string().optional(),
});

const apiConfigSchema = z.object({
  API_PORT: z.coerce.number().default(4000),
  API_URL: z.string().url().default('http://localhost:4000'),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  // Rate limiting configuration
  RATE_LIMIT_MAX: z.coerce.number().default(100),
  RATE_LIMIT_WINDOW: z.string().default('1 minute'),
  // Auth rate limiting (stricter)
  AUTH_RATE_LIMIT_MAX: z.coerce.number().default(10),
  AUTH_RATE_LIMIT_WINDOW: z.string().default('15 minutes'),
});

const aiConfigSchema = z.object({
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
});

// Combined config schema for full validation
export const configSchema = baseConfigSchema
  .merge(databaseConfigSchema)
  .merge(redisConfigSchema)
  .merge(s3ConfigSchema)
  .merge(searchConfigSchema)
  .merge(authConfigSchema)
  .merge(stripeConfigSchema)
  .merge(apiConfigSchema)
  .merge(aiConfigSchema);

export type Config = z.infer<typeof configSchema>;

// Cached config instance
let cachedConfig: Config | null = null;

/**
 * Parse and validate config from environment.
 * Throws descriptive errors on validation failure.
 */
export function loadConfig(): Config {
  if (cachedConfig) {
    return cachedConfig;
  }

  const result = configSchema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.')}: ${issue.message}`
    );
    throw new Error(`Configuration validation failed:\n${errors.join('\n')}`);
  }

  cachedConfig = result.data;
  return cachedConfig;
}

/**
 * Validate that a required environment variable exists.
 * Use this for critical variables that must be present at startup.
 */
export function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) {
    throw new Error(`Required environment variable ${key} is not set`);
  }
  return value;
}

/**
 * Get an optional environment variable with a default value.
 */
export function getEnv(key: string, defaultValue: string): string {
  return process.env[key] || defaultValue;
}

/**
 * Check if running in development mode.
 */
export function isDevelopment(): boolean {
  return process.env.NODE_ENV === 'development';
}

/**
 * Check if running in production mode.
 */
export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/**
 * Check if running in test mode.
 */
export function isTest(): boolean {
  return process.env.NODE_ENV === 'test';
}

// Type-safe config section getters with optional partial validation
export function getDatabaseConfig() {
  return databaseConfigSchema.parse(process.env);
}

export function getRedisConfig() {
  return redisConfigSchema.parse(process.env);
}

export function getS3Config() {
  return s3ConfigSchema.parse(process.env);
}

export function getSearchConfig() {
  return searchConfigSchema.parse(process.env);
}

export function getAuthConfig() {
  return authConfigSchema.parse(process.env);
}

export function getStripeConfig() {
  const config = stripeConfigSchema.parse(process.env);
  
  // Warn if Stripe is not configured in production
  if (isProduction() && !config.STRIPE_SECRET_KEY) {
    console.warn('Warning: STRIPE_SECRET_KEY not configured. Payment features will be disabled.');
  }
  
  return config;
}

export function getApiConfig() {
  return apiConfigSchema.parse(process.env);
}

export function getAIConfig() {
  const config = aiConfigSchema.parse(process.env);
  
  // Check if at least one AI provider is configured
  const hasProvider = config.OPENAI_API_KEY || config.ANTHROPIC_API_KEY;
  if (!hasProvider && !isTest()) {
    console.warn('Warning: No AI provider API key configured. AI generation features will use mock provider.');
  }
  
  return config;
}

/**
 * Validate all configuration at application startup.
 * Call this early in the application lifecycle to fail fast on misconfiguration.
 */
export function validateConfigAtStartup(): void {
  try {
    // In development/test, use partial validation
    if (isDevelopment() || isTest()) {
      getSearchConfig();
      getApiConfig();
      return;
    }

    // In production, validate all required configs
    loadConfig();
  } catch (error) {
    console.error('Configuration validation failed at startup:');
    console.error(error);
    process.exit(1);
  }
}
