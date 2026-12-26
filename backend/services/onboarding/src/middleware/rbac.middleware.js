import { ROLES } from '../config/constants.js';
import { AppError } from './error.middleware.js';

export function requireRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          `Role ${req.user.role} is not permitted to perform this action`,
          'FORBIDDEN'
        )
      );
    }
    return next();
  };
}

/**
 * Enforces ownership on learner-scoped resources (documents, profile view, e-sign).
 * - ADMIN & OFFICE_STAFF: allowed
 * - INSTRUCTOR: allowed when `allowInstructorRead` is true
 * - PARENT / SELF / CHILD: only allowed when linkedLearnerId matches target learnerId
 * - FIELD_STAFF: always 403 (hard restriction on learner enrollment data)
 */
export function enforceLearnerScope({ param = 'learnerId', allowChildWrite = false, allowInstructor = false } = {}) {
  return (req, _res, next) => {
    const user = req.user;
    if (!user) {
      return next(new AppError(401, 'Authentication required', 'UNAUTHORIZED'));
    }

    if (user.role === ROLES.FIELD_STAFF) {
      return next(
        new AppError(403, 'Field Staff cannot access learner enrollment records', 'FORBIDDEN')
      );
    }

    if (user.role === ROLES.ADMIN || user.role === ROLES.OFFICE_STAFF) {
      return next();
    }

    if (user.role === ROLES.INSTRUCTOR && allowInstructor) {
      return next();
    }

    const targetLearnerId = req.params[param] || req.body?.learnerId || req.query?.learnerId;
    if (!targetLearnerId) {
      return next(new AppError(400, 'learnerId is required', 'MISSING_LEARNER_ID'));
    }

    if (user.role === ROLES.CHILD && !allowChildWrite && req.method !== 'GET') {
      return next(
        new AppError(403, 'Child learner account has read-only access', 'FORBIDDEN')
      );
    }

    if (
      (user.role === ROLES.PARENT && user.linkedLearnerId === targetLearnerId) ||
      ((user.role === ROLES.SELF || user.role === ROLES.CHILD) &&
        (user.linkedLearnerId || user.userId) === targetLearnerId)
    ) {
      return next();
    }

    return next(
      new AppError(403, 'You do not have permission to access this learner record', 'FORBIDDEN')
    );
  };
}
