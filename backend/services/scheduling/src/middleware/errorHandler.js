import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';

/**
 * Translate PostgreSQL constraint violations into clean HTTP 409/400 responses.
 */
function mapPostgresError(err) {
  if (!err?.code) return null;

  // 23505 = unique_violation (partial UNIQUE indexes)
  if (err.code === '23505') {
    const constraint = err.constraint || '';
    if (constraint.includes('payment_invoice')) {
      return new AppError(
        'This payment invoice has already been used to unlock another enrollment.',
        409,
        'INVOICE_ALREADY_USED',
        { constraint, detail: err.detail }
      );
    }
    if (constraint.includes('instructor')) {
      return new AppError(
        'Double-booking conflict: this instructor is already booked at the selected date and time.',
        409,
        'INSTRUCTOR_CONFLICT',
        { constraint, detail: err.detail }
      );
    }
    if (constraint.includes('vehicle')) {
      return new AppError(
        'Double-booking conflict: this vehicle is already assigned at the selected date and time.',
        409,
        'VEHICLE_CONFLICT',
        { constraint, detail: err.detail }
      );
    }
    if (constraint.includes('learner')) {
      return new AppError(
        'Double-booking conflict: this learner already has a lesson booked at the selected date and time.',
        409,
        'LEARNER_CONFLICT',
        { constraint, detail: err.detail }
      );
    }
    return new AppError('Duplicate booking or record conflict.', 409, 'UNIQUE_CONFLICT', {
      constraint,
      detail: err.detail,
    });
  }

  // 23P01 = exclusion_violation (GiST overlapping time-range constraints)
  if (err.code === '23P01') {
    const constraint = err.constraint || '';
    if (constraint.includes('instructor')) {
      return new AppError(
        'Time-overlap conflict: this instructor already has an overlapping lesson in that time window.',
        409,
        'INSTRUCTOR_OVERLAP_CONFLICT',
        { constraint, detail: err.detail }
      );
    }
    if (constraint.includes('vehicle')) {
      return new AppError(
        'Time-overlap conflict: this vehicle already has an overlapping lesson in that time window.',
        409,
        'VEHICLE_OVERLAP_CONFLICT',
        { constraint, detail: err.detail }
      );
    }
    if (constraint.includes('learner')) {
      return new AppError(
        'Time-overlap conflict: this learner already has an overlapping lesson in that time window.',
        409,
        'LEARNER_OVERLAP_CONFLICT',
        { constraint, detail: err.detail }
      );
    }
    return new AppError('Overlapping lesson slot conflict.', 409, 'OVERLAP_CONFLICT', {
      constraint,
      detail: err.detail,
    });
  }

  // 23503 = foreign_key_violation
  if (err.code === '23503') {
    return new AppError('Referenced instructor, vehicle, or enrollment was not found.', 404, 'REFERENCE_NOT_FOUND', {
      constraint: err.constraint,
      detail: err.detail,
    });
  }

  // 23514 = check_violation
  if (err.code === '23514') {
    return new AppError('Database business rule violation.', 400, 'CHECK_VIOLATION', {
      constraint: err.constraint,
      detail: err.detail,
    });
  }

  // 22P02 = invalid_text_representation (e.g., invalid UUID)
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
    stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
  });

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred.',
    },
  });
}
