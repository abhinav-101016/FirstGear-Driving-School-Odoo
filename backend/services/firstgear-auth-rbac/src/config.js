'use strict';

const crypto = require('node:crypto');

function parsePositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function createConfig(overrides = {}) {
  const env = process.env.NODE_ENV || 'development';
  const defaultSecret =
    env === 'production'
      ? null
      : crypto.createHash('sha256').update('firstgear-dev-only-jwt-secret').digest('hex');

  const jwtSecret = overrides.jwtSecret || process.env.JWT_SECRET || defaultSecret;

  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set and at least 32 characters long');
  }

  return Object.freeze({
    env,
    port: parsePositiveInt(overrides.port ?? process.env.PORT, 3000),
    jwtSecret,
    jwtIssuer: overrides.jwtIssuer || process.env.JWT_ISSUER || 'firstgear-auth',
    jwtAudience: overrides.jwtAudience || process.env.JWT_AUDIENCE || 'firstgear-api',
    accessTokenTtlSec: parsePositiveInt(
      overrides.accessTokenTtlSec ?? process.env.ACCESS_TOKEN_TTL_SEC,
      900
    ),
    refreshTokenTtlSec: parsePositiveInt(
      overrides.refreshTokenTtlSec ?? process.env.REFRESH_TOKEN_TTL_SEC,
      7 * 24 * 60 * 60
    ),
    passwordResetTtlSec: parsePositiveInt(
      overrides.passwordResetTtlSec ?? process.env.PASSWORD_RESET_TTL_SEC,
      30 * 60
    ),
    maxLoginAttempts: parsePositiveInt(
      overrides.maxLoginAttempts ?? process.env.MAX_LOGIN_ATTEMPTS,
      5
    ),
    lockoutDurationSec: parsePositiveInt(
      overrides.lockoutDurationSec ?? process.env.LOCKOUT_DURATION_SEC,
      15 * 60
    ),
    rateLimitWindowMs: parsePositiveInt(
      overrides.rateLimitWindowMs ?? process.env.RATE_LIMIT_WINDOW_MS,
      60 * 1000
    ),
    rateLimitMaxRequests: parsePositiveInt(
      overrides.rateLimitMaxRequests ?? process.env.RATE_LIMIT_MAX_REQUESTS,
      100
    ),
    authRateLimitMaxRequests: parsePositiveInt(
      overrides.authRateLimitMaxRequests ?? process.env.AUTH_RATE_LIMIT_MAX_REQUESTS,
      20
    ),
    usePostgres: (overrides.usePostgres ?? process.env.USE_POSTGRES) === 'true' || overrides.usePostgres === true,
    useRedis: (overrides.useRedis ?? process.env.USE_REDIS) === 'true' || overrides.useRedis === true,
  });
}

module.exports = { createConfig };
