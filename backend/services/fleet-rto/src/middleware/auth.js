import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { ROLES } from '../config/constants.js';
import { AppError } from '../utils/AppError.js';

function normalizeRole(role) {
  if (role === 'CHILD') return ROLES.LEARNER_CHILD;
  if (role === 'SELF') return ROLES.LEARNER_SELF;
  return String(role);
}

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
    req.rawToken = token;
    return next();
  } catch (err) {
    return next(new AppError(`Authentication failed: ${err.message}`, 401, 'INVALID_TOKEN'));
  }
}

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

export function canAccessLearner(user, targetLearnerId) {
  if (!user) return false;
  if (
    user.role === ROLES.ADMIN ||
    user.role === ROLES.OFFICE_STAFF ||
    user.role === ROLES.INSTRUCTOR
  ) {
    return true;
  }
  if (user.role === ROLES.PARENT) {
    if (user.linkedLearnerId && user.linkedLearnerId === targetLearnerId) return true;
    return Array.isArray(user.linkedLearnerIds) && user.linkedLearnerIds.includes(targetLearnerId);
  }
  if (user.role === ROLES.LEARNER_SELF || user.role === ROLES.LEARNER_CHILD) {
    return (user.linkedLearnerId || user.userId) === targetLearnerId;
  }
  return false;
}

export function signDevToken(claims) {
  return jwt.sign(claims, env.jwtSecret, {
    algorithm: 'HS256',
    issuer: env.jwtIssuer,
    audience: env.jwtAudience,
    expiresIn: '12h',
  });
}
