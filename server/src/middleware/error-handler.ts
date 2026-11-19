import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { ErrorResponse } from '@screener/shared';
import { ZodError } from 'zod';
import { AppError, NotFoundError } from '../lib/errors.js';
import type { Logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new NotFoundError('Route not found'));
};

/** Errors thrown by body-parser carry a `type` and `status`. */
function isBodyParserError(err: unknown): err is { type: string; status: number } {
  return typeof err === 'object' && err !== null && 'type' in err && 'status' in err;
}

function toResponse(err: unknown): { status: number; body: ErrorResponse } {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details === undefined ? {} : { details: err.details }),
        },
      },
    };
  }
  if (err instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: { code: 'VALIDATION_ERROR', message: 'Invalid request', details: err.issues },
      },
    };
  }
  if (isBodyParserError(err)) {
    if (err.type === 'entity.parse.failed') {
      return { status: 400, body: { error: { code: 'BAD_REQUEST', message: 'Malformed JSON' } } };
    }
    if (err.type === 'entity.too.large') {
      return {
        status: 413,
        body: { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' } },
      };
    }
  }
  return {
    status: 500,
    body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } },
  };
}

export function errorHandler(logger: Logger): ErrorRequestHandler {
  return (err: unknown, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const { status, body } = toResponse(err);
    if (status >= 500) {
      logger.error({ err, method: req.method, path: req.path }, 'unhandled error');
    }
    res.status(status).json(body);
  };
}
