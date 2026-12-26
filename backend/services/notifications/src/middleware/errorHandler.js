import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404, 'NOT_FOUND'));
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error(err.message, { path: req.originalUrl, code: err.code });
    }
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }
  if (err?.code === '23505') {
    return res.status(409).json({
      success: false,
      error: { code: 'DUPLICATE_NOTIFICATION', message: 'A notification with this idempotency key already exists.' },
    });
  }
  if (err?.code === '22P02') {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_FORMAT', message: 'Invalid identifier or input format.' },
    });
  }

  logger.error('Unhandled server error', { path: req.originalUrl, message: err.message });
  return res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected internal error occurred.' },
  });
}
