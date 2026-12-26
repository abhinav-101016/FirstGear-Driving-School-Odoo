'use strict';

const crypto = require('node:crypto');
const { ForbiddenError, UnauthorizedError } = require('../utils/errors');
const { EVENT_TYPES } = require('../events/eventBus');
const { ROLES } = require('../modules/billing/constants');

function base64UrlDecode(str) {
  if (typeof str !== 'string' || !/^[A-Za-z0-9_-]*$/.test(str)) {
    throw new UnauthorizedError('Malformed token encoding', 'INVALID_TOKEN');
  }
  const padLen = (4 - (str.length % 4)) % 4;
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen), 'base64');
}

function verifyJwt(token, { secret, issuer, audience }) {
  if (typeof token !== 'string' || !token.trim()) {
    throw new UnauthorizedError('Missing authentication token', 'MISSING_TOKEN');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new UnauthorizedError('Malformed JWT', 'INVALID_TOKEN');
  }
  const [encodedHeader, encodedBody, encodedSig] = parts;

  let header;
  try {
    header = JSON.parse(base64UrlDecode(encodedHeader).toString('utf8'));
  } catch {
    throw new UnauthorizedError('Invalid JWT header', 'INVALID_TOKEN');
  }
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new UnauthorizedError('Unsupported JWT algorithm or type', 'INVALID_TOKEN_ALG');
  }

  const expectedSig = crypto.createHmac('sha256', secret).update(`${encodedHeader}.${encodedBody}`).digest();
  const actualSig = base64UrlDecode(encodedSig);
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    throw new UnauthorizedError('Invalid JWT signature', 'INVALID_TOKEN_SIGNATURE');
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode(encodedBody).toString('utf8'));
  } catch {
    throw new UnauthorizedError('Invalid JWT payload', 'INVALID_TOKEN');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || nowSec >= payload.exp) {
    throw new UnauthorizedError('Authentication token has expired', 'TOKEN_EXPIRED');
  }
  if (issuer && payload.iss !== issuer) {
    throw new UnauthorizedError('Invalid JWT issuer', 'INVALID_TOKEN_ISSUER');
  }
  if (audience && payload.aud !== audience) {
    throw new UnauthorizedError('Invalid JWT audience', 'INVALID_TOKEN_AUDIENCE');
  }
  if (!payload.userId || !payload.role) {
    throw new UnauthorizedError('JWT missing required identity claims', 'INVALID_TOKEN_CLAIMS');
  }
  return payload;
}

function isParentLinked(user, learnerId) {
  if (!user || user.role !== ROLES.PARENT) return false;
  if (Array.isArray(user.linkedLearnerIds) && user.linkedLearnerIds.includes(learnerId)) {
    return true;
  }
  return user.linkedLearnerId === learnerId;
}

function createAuthMiddleware({ config, eventBus }) {
  const emitDenied = (req, reason, extra = {}) => {
    if (!eventBus) return;
    eventBus.publish(EVENT_TYPES.ACCESS_DENIED, {
      userId: req.user?.userId || null,
      role: req.user?.role || null,
      method: req.method,
      path: req.path,
      reason,
      ...extra,
    });
  };

  function securityHeaders(req, res, next) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-XSS-Protection', '0');
    return next();
  }

  function authenticate(req, res, next) {
    try {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedError('Missing or malformed Authorization Bearer header', 'MISSING_TOKEN');
      }
      const claims = verifyJwt(authHeader.slice(7).trim(), {
        secret: config.jwtSecret,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      });
      req.user = {
        userId: claims.userId,
        role: claims.role,
        linkedLearnerId: claims.linkedLearnerId,
        linkedLearnerIds: claims.linkedLearnerIds,
        mustChangePassword: Boolean(claims.mustChangePassword),
        profileComplete: claims.profileComplete !== false,
      };
      return next();
    } catch (err) {
      return next(err);
    }
  }

  function requirePasswordChanged(req, res, next) {
    if (req.user?.mustChangePassword) {
      emitDenied(req, 'PASSWORD_CHANGE_REQUIRED');
      return next(new ForbiddenError('Password change required before accessing billing', 'PASSWORD_CHANGE_REQUIRED'));
    }
    return next();
  }

  /**
   * Hard global guard: CHILD role ALWAYS receives 403 Forbidden on every billing/payment route.
   */
  function blockChild(req, res, next) {
    if (req.user?.role === ROLES.CHILD) {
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

  function authorize(...allowedRoles) {
    const allowed = new Set(allowedRoles);
    return (req, res, next) => {
      if (!req.user) return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      if (!allowed.has(req.user.role)) {
        emitDenied(req, 'ROLE_NOT_ALLOWED', { allowedRoles });
        return next(new ForbiddenError(`Role '${req.user.role}' cannot access this billing resource`, 'ROLE_FORBIDDEN'));
      }
      return next();
    };
  }

  function requireLearnerBillingAccess({ paramName = 'learnerId' } = {}) {
    return (req, res, next) => {
      if (!req.user) return next(new UnauthorizedError('Authentication required', 'UNAUTHORIZED'));
      if (req.user.role === ROLES.CHILD) {
        emitDenied(req, 'CHILD_BILLING_BLOCKED');
        return next(new ForbiddenError('CHILD accounts cannot access billing or payments', 'CHILD_BILLING_FORBIDDEN'));
      }
      const targetLearnerId = req.params[paramName];
      if (req.user.role === ROLES.ADMIN || req.user.role === ROLES.OFFICE_STAFF) return next();
      if (req.user.role === ROLES.SELF && req.user.userId === targetLearnerId) return next();
      if (req.user.role === ROLES.PARENT && isParentLinked(req.user, targetLearnerId)) return next();

      emitDenied(req, 'IDOR_BILLING_FORBIDDEN', { targetLearnerId });
      return next(new ForbiddenError('You are not permitted to access this learner\'s billing records', 'FORBIDDEN'));
    };
  }

  function assertCanAccessLearner(user, learnerId) {
    if (!user) throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
    if (user.role === ROLES.CHILD) {
      throw new ForbiddenError('CHILD accounts cannot access billing or payments', 'CHILD_BILLING_FORBIDDEN');
    }
    if (user.role === ROLES.ADMIN || user.role === ROLES.OFFICE_STAFF) return;
    if (user.role === ROLES.SELF && user.userId === learnerId) return;
    if (user.role === ROLES.PARENT && isParentLinked(user, learnerId)) return;
    throw new ForbiddenError('You are not permitted to access this learner\'s billing records', 'FORBIDDEN');
  }

  return {
    securityHeaders,
    authenticate,
    requirePasswordChanged,
    blockChild,
    authorize,
    requireLearnerBillingAccess,
    assertCanAccessLearner,
  };
}

module.exports = { createAuthMiddleware, verifyJwt, isParentLinked };
