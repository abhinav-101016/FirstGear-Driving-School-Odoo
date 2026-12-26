'use strict';

const { ForbiddenError, UnauthorizedError } = require('../utils/errors');
const { EVENT_TYPES } = require('../events/eventBus');
const { ROLES } = require('../modules/auth/constants');
const { verifyJwt } = require('../modules/auth/crypto');
const { hasPermission } = require('./permissions');
const { createRateLimiter } = require('./rateLimiter');

const PROTECTED_PAYMENT_PREFIXES = ['/payments', '/billing', '/api/v1/payments', '/api/v1/billing'];

function isPaymentOrBillingPath(normalizedPath) {
  const lower = normalizedPath.toLowerCase();
  return PROTECTED_PAYMENT_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`)
  );
}

function createGateway({ config, authService, eventBus, schedulingService = null }) {
  const emitDenied = (req, reason, extra = {}) => {
    if (!eventBus) return;
    eventBus.publish(
      EVENT_TYPES.ACCESS_DENIED,
      {
        userId: req.user?.userId || null,
        role: req.user?.role || null,
        method: req.method,
        path: req.path,
        reason,
        ...extra,
      },
      { ipAddress: req.ip || null }
    );
  };

  function securityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    return next();
  }

  const globalRateLimit = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxRequests,
    keyPrefix: 'global',
  });

  const authRateLimit = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.authRateLimitMaxRequests,
    keyPrefix: 'auth',
  });

  /**
   * Verifies Bearer JWT signature/claims and validates live account status & tokenVersion
   * so deactivated accounts and revoked sessions fail immediately (not after JWT expiry).
   */
  async function authenticate(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or malformed Authorization Bearer header', 'MISSING_TOKEN');
      }

      const token = authHeader.slice(7).trim();
      const claims = verifyJwt(token, {
        secret: config.jwtSecret,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      });

      const liveState = await authService.getAuthStateForToken(claims.userId);
      if (!liveState || !liveState.isActive) {
        throw new UnauthorizedError('Account is inactive or no longer exists', 'ACCOUNT_DISABLED');
      }
      if (typeof claims.tokenVersion !== 'number' || claims.tokenVersion !== liveState.tokenVersion) {
        throw new UnauthorizedError('Session has been revoked. Please log in again.', 'TOKEN_REVOKED');
      }

      req.user = {
        userId: liveState.id,
        role: liveState.role,
        linkedLearnerId: liveState.linkedLearnerId,
        linkedLearnerIds: liveState.linkedLearnerIds,
        mustChangePassword: liveState.mustChangePassword,
        profileComplete: liveState.profileComplete,
        tokenVersion: liveState.tokenVersion,
        jti: claims.jti,
      };

      return next();
    } catch (err) {
      return next(err);
    }
  }

  /**
   * Blocks users with a temporary password from accessing business routes until changed.
   */
  function requirePasswordChanged(req, res, next) {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
    }
    if (req.user.mustChangePassword) {
      emitDenied(req, 'PASSWORD_CHANGE_REQUIRED');
      return next(
        new ForbiddenError(
          'You must change your temporary password before accessing this resource',
          'PASSWORD_CHANGE_REQUIRED'
        )
      );
    }
    return next();
  }

  /**
   * Flow B: Blocks newly created INSTRUCTOR accounts from scheduling/progress routes
   * until they finish completing their profile (shift timings, vehicle type, details).
   */
  function requireProfileComplete(req, res, next) {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
    }
    if (req.user.role === ROLES.INSTRUCTOR && !req.user.profileComplete) {
      emitDenied(req, 'PROFILE_INCOMPLETE');
      return next(
        new ForbiddenError(
          'Please complete your instructor profile before accessing this resource',
          'PROFILE_INCOMPLETE'
        )
      );
    }
    return next();
  }

  /**
   * Strict allow-list RBAC guard (default deny).
   */
  function authorize(...allowedRoles) {
    const allowedSet = new Set(allowedRoles);
    return function authorizeMiddleware(req, res, next) {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      }
      if (!allowedSet.has(req.user.role)) {
        emitDenied(req, 'ROLE_NOT_ALLOWED', { allowedRoles });
        return next(
          new ForbiddenError(
            `Role '${req.user.role}' is not permitted to access this resource`,
            'ROLE_FORBIDDEN'
          )
        );
      }
      return next();
    };
  }

  /**
   * Explicit role deny guard.
   */
  function denyRoles(...deniedRoles) {
    const deniedSet = new Set(deniedRoles);
    return function denyMiddleware(req, res, next) {
      if (req.user && deniedSet.has(req.user.role)) {
        emitDenied(req, 'ROLE_EXPLICITLY_DENIED', { deniedRoles });
        return next(
          new ForbiddenError(
            `Role '${req.user.role}' is explicitly forbidden from this resource`,
            'ROLE_FORBIDDEN'
          )
        );
      }
      return next();
    };
  }

  /**
   * Fine-grained permission guard backed by src/gateway/permissions.js.
   */
  function requirePermission(permission) {
    return function permissionMiddleware(req, res, next) {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      }
      if (!hasPermission(req.user.role, permission)) {
        emitDenied(req, 'MISSING_PERMISSION', { permission });
        return next(
          new ForbiddenError(
            `Missing required permission '${permission}'`,
            'PERMISSION_FORBIDDEN'
          )
        );
      }
      return next();
    };
  }

  /**
   * Gateway-level hard guard: ANY request from a CHILD role to /payments/* or /billing/*
   * (including /api/v1/payments/* and /api/v1/billing/*) ALWAYS returns 403 Forbidden.
   */
  function blockChildBillingRoutes(req, res, next) {
    if (req.user && req.user.role === ROLES.CHILD && isPaymentOrBillingPath(req.path)) {
      emitDenied(req, 'CHILD_BILLING_BLOCKED');
      return next(
        new ForbiddenError(
          'CHILD accounts are strictly forbidden from accessing payment or billing routes',
          'CHILD_BILLING_FORBIDDEN'
        )
      );
    }
    return next();
  }

  /**
   * Object-level authorization (IDOR protection) for learner-scoped routes.
   */
  function requireLearnerAccess({ paramName = 'learnerId', allowInstructorAssigned = true } = {}) {
    return async function learnerAccessMiddleware(req, res, next) {
      try {
        if (!req.user) {
          throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
        }
        const targetLearnerId = req.params[paramName];
        const { role, userId } = req.user;

        if (role === ROLES.ADMIN || role === ROLES.OFFICE_STAFF) {
          return next();
        }
        if (role === ROLES.SELF || role === ROLES.CHILD) {
          if (userId === targetLearnerId) return next();
          emitDenied(req, 'IDOR_LEARNER_MISMATCH', { targetLearnerId });
          throw new ForbiddenError('You can only access your own learner records', 'FORBIDDEN');
        }
        if (role === ROLES.PARENT) {
          const isLinked = await authService.isParentLinkedToChild(userId, targetLearnerId);
          if (isLinked) return next();
          emitDenied(req, 'IDOR_UNLINKED_CHILD', { targetLearnerId });
          throw new ForbiddenError('You can only access records for your linked child', 'FORBIDDEN');
        }
        if (role === ROLES.INSTRUCTOR && allowInstructorAssigned) {
          const assigned =
            schedulingService && typeof schedulingService.isInstructorAssignedToLearner === 'function'
              ? await schedulingService.isInstructorAssignedToLearner(userId, targetLearnerId)
              : false;
          if (assigned) return next();
          emitDenied(req, 'IDOR_UNASSIGNED_LEARNER', { targetLearnerId });
          throw new ForbiddenError('You can only access learners assigned to you', 'FORBIDDEN');
        }

        emitDenied(req, 'LEARNER_ACCESS_DENIED', { targetLearnerId });
        throw new ForbiddenError('Access to learner records is forbidden for your role', 'FORBIDDEN');
      } catch (err) {
        return next(err);
      }
    };
  }

  /**
   * Object-level authorization for instructor-scoped routes.
   */
  function requireInstructorAccess({ paramName = 'instructorId', allowOfficeStaff = true } = {}) {
    return function instructorAccessMiddleware(req, res, next) {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      }
      const targetInstructorId = req.params[paramName];
      const { role, userId } = req.user;

      if (role === ROLES.ADMIN) return next();
      if (allowOfficeStaff && role === ROLES.OFFICE_STAFF) return next();
      if (role === ROLES.INSTRUCTOR && userId === targetInstructorId) return next();

      emitDenied(req, 'IDOR_INSTRUCTOR_MISMATCH', { targetInstructorId });
      return next(new ForbiddenError('You can only access your own instructor schedule', 'FORBIDDEN'));
    };
  }

  /**
   * Payment/billing access guard:
   * - CHILD: always 403 Forbidden
   * - ADMIN / OFFICE_STAFF: allowed
   * - SELF: own learnerId only
   * - PARENT: linked child learnerId only
   * - FIELD_STAFF / INSTRUCTOR: denied
   */
  function requirePaymentAccess({ paramName = 'learnerId' } = {}) {
    return async function paymentAccessMiddleware(req, res, next) {
      try {
        if (!req.user) {
          throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
        }
        const { role, userId } = req.user;
        if (role === ROLES.CHILD) {
          emitDenied(req, 'CHILD_BILLING_BLOCKED');
          throw new ForbiddenError(
            'CHILD accounts are strictly forbidden from accessing payment or billing routes',
            'CHILD_BILLING_FORBIDDEN'
          );
        }

        const targetLearnerId = req.params[paramName];
        if (role === ROLES.ADMIN || role === ROLES.OFFICE_STAFF) {
          return next();
        }
        if (role === ROLES.SELF && userId === targetLearnerId) {
          return next();
        }
        if (role === ROLES.PARENT) {
          const isLinked = await authService.isParentLinkedToChild(userId, targetLearnerId);
          if (isLinked) return next();
          emitDenied(req, 'IDOR_PAYMENT_UNLINKED_CHILD', { targetLearnerId });
          throw new ForbiddenError('Parents can only manage payments for their linked child', 'FORBIDDEN');
        }

        emitDenied(req, 'PAYMENT_ACCESS_DENIED', { targetLearnerId });
        throw new ForbiddenError('You are not permitted to access this payment resource', 'FORBIDDEN');
      } catch (err) {
        return next(err);
      }
    };
  }

  return {
    securityHeaders,
    globalRateLimit,
    authRateLimit,
    authenticate,
    requirePasswordChanged,
    requireProfileComplete,
    authorize,
    denyRoles,
    requirePermission,
    blockChildBillingRoutes,
    requireLearnerAccess,
    requireInstructorAccess,
    requirePaymentAccess,
    isPaymentOrBillingPath,
  };
}

module.exports = { createGateway, isPaymentOrBillingPath };
