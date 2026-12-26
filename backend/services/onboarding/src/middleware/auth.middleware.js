import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from './error.middleware.js';

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  return header.slice(7).trim();
}

function verifyToken(token) {
  return jwt.verify(token, env.JWT_SECRET, {
    issuer: env.JWT_ISSUER,
  });
}

export function requireAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    return next(new AppError(401, 'Authentication token required', 'UNAUTHORIZED'));
  }

  try {
    const decoded = verifyToken(token);
    req.user = {
      userId: decoded.userId || decoded.sub,
      role: decoded.role,
      linkedLearnerId: decoded.linkedLearnerId || null,
      email: decoded.email || null,
    };
    if (!req.user.userId || !req.user.role) {
      return next(new AppError(401, 'Invalid token claims', 'INVALID_TOKEN'));
    }
    return next();
  } catch (err) {
    return next(
      new AppError(
        401,
        err.name === 'TokenExpiredError' ? 'Authentication token expired' : 'Invalid authentication token',
        'INVALID_TOKEN'
      )
    );
  }
}

export function optionalAuth(req, _res, next) {
  const token = extractBearerToken(req);
  if (!token) {
    req.user = null;
    return next();
  }

  try {
    const decoded = verifyToken(token);
    req.user = {
      userId: decoded.userId || decoded.sub,
      role: decoded.role,
      linkedLearnerId: decoded.linkedLearnerId || null,
      email: decoded.email || null,
    };
    return next();
  } catch {
    return next(new AppError(401, 'Invalid authentication token', 'INVALID_TOKEN'));
  }
}
