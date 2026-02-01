import { describe, it, expect } from 'vitest';
import { 
  AppError, 
  Errors, 
  isAppError, 
  normalizeError,
  type ErrorCode,
} from '../errors';

describe('AppError', () => {
  describe('constructor', () => {
    it('should create error with required fields', () => {
      const error = new AppError('Test message', 'NOT_FOUND', 404);

      expect(error.message).toBe('Test message');
      expect(error.code).toBe('NOT_FOUND');
      expect(error.statusCode).toBe(404);
      expect(error.isOperational).toBe(true);
      expect(error.details).toBeUndefined();
    });

    it('should create error with details', () => {
      const error = new AppError('Test', 'VALIDATION_ERROR', 400, { field: 'email' });

      expect(error.details).toEqual({ field: 'email' });
    });

    it('should mark non-operational errors', () => {
      const error = new AppError('Critical failure', 'INTERNAL_ERROR', 500, undefined, false);

      expect(error.isOperational).toBe(false);
    });

    it('should default status code to 500', () => {
      const error = new AppError('Error', 'INTERNAL_ERROR' as ErrorCode);

      expect(error.statusCode).toBe(500);
    });
  });

  describe('toJSON', () => {
    it('should serialize error correctly', () => {
      const error = new AppError('Not found', 'NOT_FOUND', 404, { id: '123' });
      const json = error.toJSON();

      expect(json).toEqual({
        error: {
          code: 'NOT_FOUND',
          message: 'Not found',
          details: { id: '123' },
        },
      });
    });

    it('should handle missing details', () => {
      const error = new AppError('Error', 'INTERNAL_ERROR', 500);
      const json = error.toJSON();

      expect(json.error.details).toBeUndefined();
    });
  });
});

describe('Errors factories', () => {
  describe('validation errors (400)', () => {
    it('should create validation error', () => {
      const error = Errors.validation('Invalid data', { field: 'name' });

      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.statusCode).toBe(400);
      expect(error.details).toEqual({ field: 'name' });
    });

    it('should create invalidInput error', () => {
      const error = Errors.invalidInput('email', 'must be valid email');

      expect(error.code).toBe('INVALID_INPUT');
      expect(error.statusCode).toBe(400);
      expect(error.message).toContain('email');
      expect(error.details?.field).toBe('email');
      expect(error.details?.reason).toBe('must be valid email');
    });

    it('should create invalidManifest error', () => {
      const error = Errors.invalidManifest('missing name field');

      expect(error.code).toBe('INVALID_MANIFEST');
      expect(error.statusCode).toBe(400);
      expect(error.message).toContain('missing name field');
    });
  });

  describe('authentication errors (401)', () => {
    it('should create unauthorized error', () => {
      const error = Errors.unauthorized();

      expect(error.code).toBe('UNAUTHORIZED');
      expect(error.statusCode).toBe(401);
    });

    it('should create unauthorized error with custom message', () => {
      const error = Errors.unauthorized('Session expired');

      expect(error.message).toBe('Session expired');
    });

    it('should create invalidToken error', () => {
      const error = Errors.invalidToken();

      expect(error.code).toBe('INVALID_TOKEN');
      expect(error.statusCode).toBe(401);
    });

    it('should create tokenExpired error', () => {
      const error = Errors.tokenExpired();

      expect(error.code).toBe('TOKEN_EXPIRED');
      expect(error.statusCode).toBe(401);
    });

    it('should create invalidApiKey error', () => {
      const error = Errors.invalidApiKey();

      expect(error.code).toBe('INVALID_API_KEY');
      expect(error.statusCode).toBe(401);
    });
  });

  describe('authorization errors (403)', () => {
    it('should create forbidden error', () => {
      const error = Errors.forbidden();

      expect(error.code).toBe('FORBIDDEN');
      expect(error.statusCode).toBe(403);
    });

    it('should create forbidden error with custom message', () => {
      const error = Errors.forbidden('You cannot access this resource');

      expect(error.message).toBe('You cannot access this resource');
    });
  });

  describe('not found errors (404)', () => {
    it('should create notFound error', () => {
      const error = Errors.notFound('Resource');

      expect(error.code).toBe('NOT_FOUND');
      expect(error.statusCode).toBe(404);
      expect(error.message).toBe('Resource not found');
    });

    it('should create skillNotFound error', () => {
      const error = Errors.skillNotFound('@acme/skill');

      expect(error.code).toBe('SKILL_NOT_FOUND');
      expect(error.statusCode).toBe(404);
      expect(error.details?.name).toBe('@acme/skill');
    });

    it('should create userNotFound error', () => {
      const error = Errors.userNotFound('user@example.com');

      expect(error.code).toBe('USER_NOT_FOUND');
      expect(error.statusCode).toBe(404);
      expect(error.details?.identifier).toBe('user@example.com');
    });

    it('should create versionNotFound error', () => {
      const error = Errors.versionNotFound('@acme/skill', '1.0.0');

      expect(error.code).toBe('VERSION_NOT_FOUND');
      expect(error.statusCode).toBe(404);
      expect(error.details?.skill).toBe('@acme/skill');
      expect(error.details?.version).toBe('1.0.0');
    });
  });

  describe('conflict errors (409)', () => {
    it('should create conflict error', () => {
      const error = Errors.conflict('Resource conflict');

      expect(error.code).toBe('CONFLICT');
      expect(error.statusCode).toBe(409);
    });

    it('should create skillExists error', () => {
      const error = Errors.skillExists('@acme/skill');

      expect(error.code).toBe('SKILL_EXISTS');
      expect(error.statusCode).toBe(409);
      expect(error.details?.name).toBe('@acme/skill');
    });

    it('should create versionExists error', () => {
      const error = Errors.versionExists('@acme/skill', '1.0.0');

      expect(error.code).toBe('VERSION_EXISTS');
      expect(error.statusCode).toBe(409);
      expect(error.details?.skill).toBe('@acme/skill');
      expect(error.details?.version).toBe('1.0.0');
    });
  });

  describe('payment errors (402)', () => {
    it('should create paymentRequired error', () => {
      const error = Errors.paymentRequired();

      expect(error.code).toBe('PAYMENT_REQUIRED');
      expect(error.statusCode).toBe(402);
    });
  });

  describe('rate limit errors (429)', () => {
    it('should create rateLimited error', () => {
      const error = Errors.rateLimited(60);

      expect(error.code).toBe('RATE_LIMITED');
      expect(error.statusCode).toBe(429);
      expect(error.details?.retryAfter).toBe(60);
    });
  });

  describe('server errors (5xx)', () => {
    it('should create internal error as non-operational', () => {
      const error = Errors.internal('Something went wrong');

      expect(error.code).toBe('INTERNAL_ERROR');
      expect(error.statusCode).toBe(500);
      expect(error.isOperational).toBe(false);
    });

    it('should create database error as non-operational', () => {
      const error = Errors.database('Connection failed');

      expect(error.code).toBe('DATABASE_ERROR');
      expect(error.statusCode).toBe(500);
      expect(error.isOperational).toBe(false);
    });

    it('should create serviceUnavailable error', () => {
      const error = Errors.serviceUnavailable('search');

      expect(error.code).toBe('SERVICE_UNAVAILABLE');
      expect(error.statusCode).toBe(503);
      expect(error.details?.service).toBe('search');
    });
  });
});

describe('isAppError', () => {
  it('should return true for AppError instances', () => {
    const error = new AppError('Test', 'NOT_FOUND', 404);

    expect(isAppError(error)).toBe(true);
  });

  it('should return false for regular Error', () => {
    const error = new Error('Test');

    expect(isAppError(error)).toBe(false);
  });

  it('should return false for non-errors', () => {
    expect(isAppError('string')).toBe(false);
    expect(isAppError(null)).toBe(false);
    expect(isAppError(undefined)).toBe(false);
    expect(isAppError({})).toBe(false);
  });
});

describe('normalizeError', () => {
  it('should return AppError as-is', () => {
    const error = Errors.notFound('Test');
    const normalized = normalizeError(error);

    expect(normalized).toBe(error);
  });

  it('should convert regular Error to AppError', () => {
    const error = new Error('Something failed');
    const normalized = normalizeError(error);

    expect(normalized).toBeInstanceOf(AppError);
    expect(normalized.message).toBe('Something failed');
    expect(normalized.code).toBe('INTERNAL_ERROR');
    expect(normalized.statusCode).toBe(500);
    expect(normalized.isOperational).toBe(false);
  });

  it('should convert string to AppError', () => {
    const normalized = normalizeError('string error');

    expect(normalized).toBeInstanceOf(AppError);
    expect(normalized.message).toBe('string error');
    expect(normalized.code).toBe('INTERNAL_ERROR');
  });

  it('should convert unknown values to AppError', () => {
    const normalized = normalizeError(42);

    expect(normalized).toBeInstanceOf(AppError);
    expect(normalized.message).toBe('42');
  });
});
