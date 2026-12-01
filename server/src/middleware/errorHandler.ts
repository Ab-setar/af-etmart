import type { ErrorRequestHandler } from 'express';
import { AppError, conflictError } from '../lib/errors.ts';
import type { Logger } from '../lib/logger.ts';

// Known body parser errors: [status, code, message]
const BODY_ERRORS: Record<string, [number, string, string]> = {
  'entity.parse.failed': [400, 'INVALID_JSON', 'Request body is not valid JSON'],
  'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'Request body is too large'],
};

// Known PostgreSQL error codes
const DATABASE_ERRORS: Record<string, string> = {
  '23505': 'This record already exists',
  '23503': 'This action conflicts with a related record',
};

interface ThrownError {
  type?: string;
  code?: string;
  status?: number;
  expose?: boolean;
}

// Reads only the table's own keys, never inherited ones such as "toString".
function lookup<T>(table: Record<string, T>, key: string | undefined): T | undefined {
  return key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;
}

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  if (typeof error !== 'object' || error === null) return null;

  const { type, code, status, expose } = error as ThrownError;

  const bodyError = lookup(BODY_ERRORS, type);
  if (bodyError) return new AppError(...bodyError);

  const databaseMessage = lookup(DATABASE_ERRORS, code);
  if (databaseMessage) return conflictError(databaseMessage);

  // Other client errors raised by Express itself
  if (expose && status !== undefined && status >= 400 && status < 500) {
    return new AppError(status, 'BAD_REQUEST', 'Request could not be processed');
  }

  return null;
}

export function createErrorHandler(logger: Logger = console): ErrorRequestHandler {
  // Express recognizes an error handler by its four parameters.
  return function errorHandler(error, req, res, next) {
    if (res.headersSent) {
      next(error);
      return;
    }

    let appError = toAppError(error);

    if (!appError) {
      // Full details go to the log only, never to the client.
      const detail = error instanceof Error ? (error.stack ?? error.message) : String(error);
      logger.error(`[${req.id ?? '-'}] ${detail}`);
      appError = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
    }

    res.status(appError.status).json({
      error: {
        code: appError.code,
        message: appError.message,
        details: appError.details,
        requestId: req.id,
      },
    });
  };
}
