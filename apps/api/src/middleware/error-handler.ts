import { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';

import { createLogger } from '@skillforge/shared/logger';
import { isAppError, Errors } from '@skillforge/shared/errors';

const logger = createLogger({ name: 'error-handler' });

export async function errorHandler(
  error: FastifyError | Error,
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  // Handle AppError (our custom errors)
  if (isAppError(error)) {
    if (!error.isOperational) {
      logger.error({ error, request: { method: request.method, url: request.url } }, 
        'Non-operational error occurred');
    }

    return reply.status(error.statusCode).send(error.toJSON());
  }

  // Handle Zod validation errors
  if (error instanceof ZodError) {
    const validationError = Errors.validation('Validation failed', {
      issues: error.issues.map((issue) => ({
        field: issue.path.join('.'),
        message: issue.message,
      })),
    });
    return reply.status(400).send(validationError.toJSON());
  }

  // Handle Fastify validation errors
  if ('validation' in error && error.validation) {
    const validationError = Errors.validation('Validation failed', {
      issues: error.validation,
    });
    return reply.status(400).send(validationError.toJSON());
  }

  // Handle rate limit errors
  if ('statusCode' in error && error.statusCode === 429) {
    const rateLimitError = Errors.rateLimited();
    return reply.status(429).send(rateLimitError.toJSON());
  }

  // Log unexpected errors
  logger.error(
    {
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack,
      },
      request: {
        method: request.method,
        url: request.url,
        ip: request.ip,
      },
    },
    'Unexpected error occurred'
  );

  // Return generic error for unexpected errors
  const internalError = Errors.internal();
  return reply.status(500).send(internalError.toJSON());
}
