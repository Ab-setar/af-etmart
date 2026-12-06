export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const validationError = (details: unknown) =>
  new AppError(422, 'VALIDATION_ERROR', 'Request validation failed', details);

export const unauthorizedError = (message = 'Authentication required') =>
  new AppError(401, 'UNAUTHORIZED', message);

export const forbiddenError = (message = 'You are not allowed to do this') =>
  new AppError(403, 'FORBIDDEN', message);

export const notFoundError = (message = 'Resource not found') =>
  new AppError(404, 'NOT_FOUND', message);

export const conflictError = (message: string, code = 'CONFLICT', details?: unknown) =>
  new AppError(409, code, message, details);
