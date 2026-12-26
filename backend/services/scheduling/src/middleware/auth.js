import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ROLES } from '../config/constants.js';
import { AppError } from '../utils/AppError.js';

/**
 * Normalize role aliases so tokens from firstgear-auth-rbac (CHILD / SELF)
 * and legacy aliases (LEARNER_CHILD / LEARNER_SELF) behave identically.
 */
function normalizeRole(role) {
  if (role === 'CHILD') return ROLES.LEARNER_CHILD;
  if (role === 'SELF') return ROLES.LEARNER_SELF;
  return String(role);
}

/**
 * Verify JWT bearer token issued by firstgear-auth-rbac.
 * Expected claims: { userId, role, linkedLearnerId?, linkedLearnerIds?, mustChangePassword?, profileComplete?, tokenVersion?, instructorId? }
 */
export function authenticate(req, _res, next) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    return next(new AppError('Missing or invalid Authorization Bearer token', 401, 'UNAUTHORIZED'));
  }

  const token = header.slice(7).trim();
  if (!token) {
    return next(new AppError('Empty bearer token', 401, 'UNAUTHORIZED'));
  }

  try {
    const verifyOpts = { algorithms: ['HS256'] };
    if (env.jwtIssuer) verifyOpts.issuer = env.jwtIssuer;
    if (env.jwtAudience) verifyOpts.audience = env.jwtAudience;

    const payload = jwt.verify(token, env.jwtSecret, verifyOpts);
    if (!payload?.userId || !payload?.role) {
      return next(new AppError('Invalid token payload: missing userId or role', 401, 'INVALID_TOKEN'));
    }

    const linkedLearnerIds = Array.isArray(payload.linkedLearnerIds)
      ? payload.linkedLearnerIds.map(String)
      : payload.linkedLearnerId
        ? [String(payload.linkedLearnerId)]
        : [];

    req.user = {
      userId: String(payload.userId),
      role: normalizeRole(payload.role),
      rawRole: String(payload.role),
      name: payload.name || null,
      linkedLearnerId: payload.linkedLearnerId
        ? String(payload.linkedLearnerId)
        : linkedLearnerIds[0] || null,
      linkedLearnerIds,
      instructorId: payload.instructorId ? String(payload.instructorId) : null,
      mustChangePassword: Boolean(payload.mustChangePassword),
      profileComplete: payload.profileComplete !== false,
      tokenVersion: payload.tokenVersion ?? 0,
    };
    return next();
  } catch (err) {
    return next(new AppError(`Authentication failed: ${err.message}`, 401, 'INVALID_TOKEN'));
  }
}

/**
 * Restrict route access to specific roles (accepts canonical CHILD/SELF or LEARNER_CHILD/LEARNER_SELF).
 */
export function authorizeRoles(...allowedRoles) {
  const allowed = new Set(allowedRoles.map(normalizeRole));
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Unauthenticated request', 401, 'UNAUTHORIZED'));
    }
    if (!allowed.has(req.user.role)) {
      return next(
        new AppError(
          `Role ${req.user.rawRole || req.user.role} is forbidden from performing this action`,
          403,
          'FORBIDDEN'
        )
      );
    }
    return next();
  };
}

/**
 * Check whether the authenticated user owns or can access a target learnerId.
 * - ADMIN / OFFICE_STAFF: any learnerId
 * - PARENT: linkedLearnerId or any ID in linkedLearnerIds
 * - SELF / CHILD: only their own userId (or linkedLearnerId)
 */
export function canAccessLearner(user, targetLearnerId) {
  if (!user) return false;
  if (user.role === ROLES.ADMIN || user.role === ROLES.OFFICE_STAFF) return true;
  if (user.role === ROLES.PARENT) {
    if (user.linkedLearnerId && user.linkedLearnerId === targetLearnerId) return true;
    return Array.isArray(user.linkedLearnerIds) && user.linkedLearnerIds.includes(targetLearnerId);
  }
  if (user.role === ROLES.LEARNER_SELF || user.role === ROLES.LEARNER_CHILD) {
    const ownId = user.linkedLearnerId || user.userId;
    return ownId === targetLearnerId;
  }
  return false;
}

/**
 * Issue a signed HS256 JWT token matching firstgear-auth-rbac claims (dev only).
 */
export function signDevToken(claims) {
  return jwt.sign(claims, env.jwtSecret, {
    algorithm: 'HS256',
    issuer: env.jwtIssuer,
    audience: env.jwtAudience,
    expiresIn: '12h',
  });
}
