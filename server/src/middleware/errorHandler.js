import { AppError, conflictError } from '../lib/errors.js';

// Known body parser errors: [status, code, message]
const BODY_ERRORS = {
  'entity.parse.failed': [400, 'INVALID_JSON', 'Request body is not valid JSON'],
  'entity.too.large': [413, 'PAYLOAD_TOO_LARGE', 'Request body is too large'],
};

// Known PostgreSQL error codes
const DATABASE_ERRORS = {
  23505: 'This record already exists',
  23503: 'This action conflicts with a related record',
};

function toAppError(error) {
  if (error instanceof AppError) return error;

  if (Object.hasOwn(BODY_ERRORS, error?.type)) {
    return new AppError(...BODY_ERRORS[error.type]);
  }

  if (Object.hasOwn(DATABASE_ERRORS, error?.code)) {
    return conflictError(DATABASE_ERRORS[error.code]);
  }

  // Other client errors raised by Express itself
  if (error?.expose && error.status >= 400 && error.status < 500) {
    return new AppError(error.status, 'BAD_REQUEST', 'Request could not be processed');
  }

  return null;
}

export function createErrorHandler(logger = console) {
  // Express recognizes an error handler by its four parameters.
  return function errorHandler(error, req, res, next) {
    if (res.headersSent) return next(error);

    let appError = toAppError(error);

    if (!appError) {
      // Full details go to the log only, never to the client.
      logger.error(`[${req.id ?? '-'}] ${error?.stack ?? error}`);
      appError = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong');
    }

    return res.status(appError.status).json({
      error: {
        code: appError.code,
        message: appError.message,
        details: appError.details,
        requestId: req.id,
      },
    });
  };
}
