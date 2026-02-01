export type ErrorCode =
  // Authentication & Authorization
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'INVALID_TOKEN'
  | 'TOKEN_EXPIRED'
  | 'INVALID_API_KEY'
  // Validation
  | 'VALIDATION_ERROR'
  | 'INVALID_INPUT'
  | 'MISSING_REQUIRED_FIELD'
  // Configuration
  | 'CONFIG_ERROR'
  // Resources
  | 'NOT_FOUND'
  | 'SKILL_NOT_FOUND'
  | 'USER_NOT_FOUND'
  | 'VERSION_NOT_FOUND'
  | 'ORGANIZATION_NOT_FOUND'
  // Conflicts
  | 'CONFLICT'
  | 'SKILL_EXISTS'
  | 'VERSION_EXISTS'
  | 'USERNAME_TAKEN'
  | 'EMAIL_TAKEN'
  // Rate Limiting
  | 'RATE_LIMITED'
  | 'TOO_MANY_REQUESTS'
  // Payments
  | 'PAYMENT_REQUIRED'
  | 'PAYMENT_FAILED'
  | 'SUBSCRIPTION_INACTIVE'
  // Security
  | 'SECURITY_SCAN_FAILED'
  | 'MALICIOUS_CONTENT'
  // External Services
  | 'EXTERNAL_SERVICE_ERROR'
  // Server
  | 'INTERNAL_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'DATABASE_ERROR'
  // Publishing
  | 'INVALID_MANIFEST'
  | 'INVALID_PACKAGE'
  | 'PUBLISH_FAILED';

export interface ErrorDetails {
  field?: string;
  value?: unknown;
  reason?: string;
  [key: string]: unknown;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: ErrorDetails;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    code: ErrorCode,
    statusCode: number = 500,
    details?: ErrorDetails,
    isOperational: boolean = true
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.isOperational = isOperational;

    Error.captureStackTrace(this, this.constructor);
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        details: this.details,
      },
    };
  }
}

// Pre-configured error factories
export const Errors = {
  // 400 Bad Request
  validation: (message: string, details?: ErrorDetails) =>
    new AppError(message, 'VALIDATION_ERROR', 400, details),

  invalidInput: (field: string, reason?: string) =>
    new AppError(`Invalid input for field: ${field}`, 'INVALID_INPUT', 400, { field, reason }),

  invalidManifest: (reason: string) =>
    new AppError(`Invalid skill manifest: ${reason}`, 'INVALID_MANIFEST', 400, { reason }),

  // 401 Unauthorized
  unauthorized: (message = 'Authentication required') =>
    new AppError(message, 'UNAUTHORIZED', 401),

  invalidToken: () =>
    new AppError('Invalid or malformed token', 'INVALID_TOKEN', 401),

  tokenExpired: () =>
    new AppError('Token has expired', 'TOKEN_EXPIRED', 401),

  invalidApiKey: () =>
    new AppError('Invalid API key', 'INVALID_API_KEY', 401),

  // 403 Forbidden
  forbidden: (message = 'Access denied') =>
    new AppError(message, 'FORBIDDEN', 403),

  // 404 Not Found
  notFound: (resource: string) =>
    new AppError(`${resource} not found`, 'NOT_FOUND', 404),

  skillNotFound: (name: string) =>
    new AppError(`Skill not found: ${name}`, 'SKILL_NOT_FOUND', 404, { name }),

  userNotFound: (identifier: string) =>
    new AppError(`User not found: ${identifier}`, 'USER_NOT_FOUND', 404, { identifier }),

  versionNotFound: (skill: string, version: string) =>
    new AppError(`Version ${version} not found for skill ${skill}`, 'VERSION_NOT_FOUND', 404, {
      skill,
      version,
    }),

  // 409 Conflict
  conflict: (message: string, details?: ErrorDetails) =>
    new AppError(message, 'CONFLICT', 409, details),

  skillExists: (name: string) =>
    new AppError(`Skill already exists: ${name}`, 'SKILL_EXISTS', 409, { name }),

  versionExists: (skill: string, version: string) =>
    new AppError(`Version ${version} already exists for skill ${skill}`, 'VERSION_EXISTS', 409, {
      skill,
      version,
    }),

  // 402 Payment Required
  paymentRequired: (message = 'Payment required to access this resource') =>
    new AppError(message, 'PAYMENT_REQUIRED', 402),

  // 429 Too Many Requests
  rateLimited: (retryAfter?: number) =>
    new AppError('Too many requests', 'RATE_LIMITED', 429, { retryAfter }),

  // 500 Internal Error
  internal: (message = 'An unexpected error occurred') =>
    new AppError(message, 'INTERNAL_ERROR', 500, undefined, false),

  database: (message = 'Database error') =>
    new AppError(message, 'DATABASE_ERROR', 500, undefined, false),

  // 503 Service Unavailable
  serviceUnavailable: (service: string) =>
    new AppError(`Service unavailable: ${service}`, 'SERVICE_UNAVAILABLE', 503, { service }),

  // Configuration errors (500 - indicates misconfiguration)
  config: (message: string) =>
    new AppError(message, 'CONFIG_ERROR', 500, undefined, false),

  // External service errors (502 Bad Gateway)
  external: (message: string, details?: ErrorDetails) =>
    new AppError(message, 'EXTERNAL_SERVICE_ERROR', 502, details),
};

// Type guard for AppError
export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

// Convert unknown errors to AppError
export function normalizeError(error: unknown): AppError {
  if (isAppError(error)) {
    return error;
  }

  if (error instanceof Error) {
    return new AppError(error.message, 'INTERNAL_ERROR', 500, undefined, false);
  }

  return new AppError(String(error), 'INTERNAL_ERROR', 500, undefined, false);
}
