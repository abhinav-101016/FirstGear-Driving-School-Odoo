import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

function mapPostgresError(err) {
  if (!err?.code) return null;
  if (err.code === '23505') {
    return new AppError('Duplicate record conflict.', 409, 'UNIQUE_CONFLICT', {
      constraint: err.constraint,
      detail: err.detail,
    });
  }
  if (err.code === '23503') {
    return new AppError('Referenced vehicle or RTO record was not found.', 404, 'REFERENCE_NOT_FOUND', {
      constraint: err.constraint,
    });
  }
  if (err.code === '23514') {
    return new AppError('Database business rule violation.', 400, 'CHECK_VIOLATION', {
      constraint: err.constraint,
    });
  }
  if (err.code === '22P02') {
    return new AppError('Invalid identifier or input format.', 400, 'INVALID_FORMAT');
  }
  return null;
}

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, req, res, _next) {
  const mapped = err instanceof AppError ? err : mapPostgresError(err);
  if (mapped) {
    if (mapped.statusCode >= 500) {
      logger.error(mapped.message, { path: req.originalUrl, code: mapped.code });
    }
    return res.status(mapped.statusCode).json({
      success: false,
      error: {
        code: mapped.code,
        message: mapped.message,
        ...(mapped.details ? { details: mapped.details } : {}),
      },
    });
  }

  logger.error('Unhandled server error', {
    path: req.originalUrl,
    method: req.method,
    message: err.message,
  });

  return res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected internal error occurred.' },
  });
}
