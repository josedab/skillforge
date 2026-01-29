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
  MEILISEARCH_URL: z.string().url(),
  MEILISEARCH_API_KEY: z.string(),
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
});

// Combined config schema
export const configSchema = baseConfigSchema
  .merge(databaseConfigSchema)
  .merge(redisConfigSchema)
  .merge(s3ConfigSchema)
  .merge(searchConfigSchema)
  .merge(authConfigSchema)
  .merge(stripeConfigSchema)
  .merge(apiConfigSchema);

export type Config = z.infer<typeof configSchema>;

// Parse and validate config from environment
export function loadConfig(): Config {
  const result = configSchema.safeParse(process.env);

  if (!result.success) {
    const errors = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.')}: ${issue.message}`
    );
    throw new Error(`Configuration validation failed:\n${errors.join('\n')}`);
  }

  return result.data;
}

// Get specific config sections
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
  return stripeConfigSchema.parse(process.env);
}

export function getApiConfig() {
  return apiConfigSchema.parse(process.env);
}
