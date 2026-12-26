'use strict';

function createConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  return Object.freeze({
    port: Number(env.PORT || 8080),
    nodeEnv: env.NODE_ENV || 'development',
    jwtSecret: env.JWT_SECRET || 'firstgear-dev-jwt-secret-change-in-production',
    jwtIssuer: env.JWT_ISSUER || 'firstgear-auth',
    jwtAudience: env.JWT_AUDIENCE || 'firstgear-api',
    proxyTimeoutMs: Number(env.PROXY_TIMEOUT_MS || 10000),
    healthCheckTimeoutMs: Number(env.HEALTH_CHECK_TIMEOUT_MS || 2000),
    rateLimitWindowMs: Number(env.RATE_LIMIT_WINDOW_MS || 60000),
    rateLimitMaxRequests: Number(env.RATE_LIMIT_MAX_REQUESTS || 300),
    corsOrigin: env.CORS_ORIGIN || '*',
    services: Object.freeze({
      auth: (env.AUTH_SERVICE_URL || 'http://localhost:3000').replace(/\/$/, ''),
      onboarding: (env.ONBOARDING_SERVICE_URL || 'http://localhost:3002').replace(/\/$/, ''),
      scheduling: (env.SCHEDULING_SERVICE_URL || 'http://localhost:4003').replace(/\/$/, ''),
      billing: (env.BILLING_SERVICE_URL || 'http://localhost:3004').replace(/\/$/, ''),
      fleet: (env.FLEET_SERVICE_URL || 'http://localhost:4005').replace(/\/$/, ''),
      audit: (env.AUDIT_SERVICE_URL || 'http://localhost:4006').replace(/\/$/, ''),
      notifications: (env.NOTIFICATION_SERVICE_URL || 'http://localhost:4007').replace(/\/$/, ''),
    }),
  });
}

module.exports = { createConfig };
