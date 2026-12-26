'use strict';

const http = require('node:http');
const https = require('node:https');
const crypto = require('node:crypto');
const { createConfig } = require('./config');
const { verifyHs256Jwt } = require('./jwt');
const { matchRoute, ROUTE_RULES } = require('./routes');

function sendJson(res, statusCode, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    ...extraHeaders,
  });
  res.end(payload);
}

function setSecurityAndCorsHeaders(req, res, corsOrigin) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  const allowedOrigin = corsOrigin === '*' ? req.headers.origin || '*' : corsOrigin;
  res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, X-Request-Id, X-Idempotency-Key'
  );
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
}

function createRateLimiter({ windowMs, maxRequests }) {
  const buckets = new Map();
  return function check(ip) {
    const now = Date.now();
    let entry = buckets.get(ip);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(ip, entry);
    }
    entry.count += 1;
    return {
      allowed: entry.count <= maxRequests,
      remaining: Math.max(0, maxRequests - entry.count),
      resetAt: entry.resetAt,
    };
  };
}

function probeServiceHealth(name, baseUrl, timeoutMs) {
  return new Promise((resolve) => {
    const target = new URL('/health', baseUrl);
    const client = target.protocol === 'https:' ? https : http;
    const started = Date.now();

    const req = client.request(
      {
        hostname: target.hostname,
        port: target.port || (target.protocol === 'https:' ? 443 : 80),
        path: target.pathname,
        method: 'GET',
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        resolve({
          service: name,
          url: baseUrl,
          status: res.statusCode >= 200 && res.statusCode < 300 ? 'up' : 'degraded',
          httpStatus: res.statusCode,
          latencyMs: Date.now() - started,
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({
        service: name,
        url: baseUrl,
        status: 'timeout',
        latencyMs: Date.now() - started,
      });
    });

    req.on('error', (err) => {
      resolve({
        service: name,
        url: baseUrl,
        status: 'unreachable',
        latencyMs: Date.now() - started,
        error: err.message,
      });
    });

    req.end();
  });
}

function proxyRequest(req, res, { targetBaseUrl, targetPath, serviceName, requestId, user, timeoutMs }) {
  const target = new URL(targetPath, targetBaseUrl);
  const client = target.protocol === 'https:' ? https : http;

  const headers = { ...req.headers };
  headers.host = target.host;
  headers['x-request-id'] = requestId;
  headers['x-forwarded-by'] = 'firstgear-api-gateway';
  headers['x-forwarded-for'] = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '';

  if (user) {
    headers['x-user-id'] = String(user.userId);
    headers['x-user-role'] = String(user.role);
    if (user.linkedLearnerId) {
      headers['x-linked-learner-id'] = String(user.linkedLearnerId);
    }
  }

  const upstreamReq = client.request(
    {
      hostname: target.hostname,
      port: target.port || (target.protocol === 'https:' ? 443 : 80),
      path: `${target.pathname}${target.search}`,
      method: req.method,
      headers,
      timeout: timeoutMs,
    },
    (upstreamRes) => {
      const responseHeaders = { ...upstreamRes.headers };
      responseHeaders['x-request-id'] = requestId;
      responseHeaders['x-upstream-service'] = serviceName;
      res.writeHead(upstreamRes.statusCode || 502, responseHeaders);
      upstreamRes.pipe(res);
    }
  );

  upstreamReq.on('timeout', () => {
    upstreamReq.destroy();
    if (!res.headersSent) {
      sendJson(res, 504, {
        success: false,
        error: {
          code: 'UPSTREAM_TIMEOUT',
          message: `Upstream service "${serviceName}" timed out.`,
          service: serviceName,
          requestId,
        },
      });
    }
  });

  upstreamReq.on('error', (err) => {
    if (!res.headersSent) {
      sendJson(res, 503, {
        success: false,
        error: {
          code: 'UPSTREAM_UNAVAILABLE',
          message: `Upstream service "${serviceName}" is currently unavailable.`,
          service: serviceName,
          detail: err.message,
          requestId,
        },
      });
    }
  });

  req.pipe(upstreamReq);
}

function createGatewayApp(configOverrides = {}) {
  const config = createConfig(configOverrides);
  const rateLimit = createRateLimiter({
    windowMs: config.rateLimitWindowMs,
    maxRequests: config.rateLimitMaxRequests,
  });

  const server = http.createServer(async (req, res) => {
    const requestId = req.headers['x-request-id'] || crypto.randomUUID();
    res.setHeader('X-Request-Id', requestId);
    setSecurityAndCorsHeaders(req, res, config.corsOrigin);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    // Rate limiting
    const ip = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
    const rl = rateLimit(ip);
    res.setHeader('X-RateLimit-Remaining', String(rl.remaining));
    if (!rl.allowed) {
      sendJson(res, 429, {
        success: false,
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many requests; please retry shortly.', requestId },
      });
      return;
    }

    // Gateway aggregated health endpoint
    if (pathname === '/health' && req.method === 'GET') {
      const checks = await Promise.all(
        Object.entries(config.services).map(([name, baseUrl]) =>
          probeServiceHealth(name, baseUrl, config.healthCheckTimeoutMs)
        )
      );
      const services = Object.fromEntries(checks.map((c) => [c.service, c]));
      const allUp = checks.every((c) => c.status === 'up');
      sendJson(res, 200, {
        service: 'firstgear-api-gateway',
        status: allUp ? 'ok' : 'degraded',
        timestamp: new Date().toISOString(),
        requestId,
        services,
      });
      return;
    }

    // Route catalog endpoint for discoverability
    if (pathname === '/gateway/routes' && req.method === 'GET') {
      sendJson(res, 200, {
        service: 'firstgear-api-gateway',
        services: config.services,
        routes: ROUTE_RULES,
      });
      return;
    }

    // Match downstream service
    const route = matchRoute(pathname);
    if (!route) {
      sendJson(res, 404, {
        success: false,
        error: {
          code: 'ROUTE_NOT_FOUND',
          message: `No gateway route matches ${req.method} ${pathname}`,
          requestId,
        },
      });
      return;
    }

    const baseUrl = config.services[route.service];
    let verifiedUser = null;

    if (route.requireAuth) {
      const authHeader = req.headers.authorization || '';
      if (!authHeader.startsWith('Bearer ')) {
        sendJson(res, 401, {
          success: false,
          error: {
            code: 'UNAUTHORIZED',
            message: 'Missing Authorization Bearer token.',
            requestId,
          },
        });
        return;
      }

      const token = authHeader.slice(7).trim();
      try {
        verifiedUser = verifyHs256Jwt(token, {
          secret: config.jwtSecret,
          issuer: config.jwtIssuer,
          audience: config.jwtAudience,
        });
      } catch (err) {
        sendJson(res, 401, {
          success: false,
          error: {
            code: 'INVALID_TOKEN',
            message: `JWT verification failed: ${err.message}`,
            requestId,
          },
        });
        return;
      }

      // Hard Rule: CHILD role is strictly blocked (403) on ALL billing & payment routes
      if (
        route.blockChild &&
        (verifiedUser.role === 'CHILD' || verifiedUser.role === 'LEARNER_CHILD')
      ) {
        sendJson(res, 403, {
          success: false,
          error: {
            code: 'CHILD_BILLING_FORBIDDEN',
            message: 'CHILD role is strictly forbidden from accessing billing or payment routes.',
            requestId,
          },
        });
        return;
      }

      // Strict ADMIN-only guard on profit analytics & immutable audit logs
      if (route.adminOnly && verifiedUser.role !== 'ADMIN') {
        sendJson(res, 403, {
          success: false,
          error: {
            code: 'ADMIN_ONLY',
            message: `Role ${verifiedUser.role} is forbidden from accessing ${pathname}.`,
            requestId,
          },
        });
        return;
      }

      // Role blocklist & allowlist enforcement for the 4 profile groups
      if (Array.isArray(route.blockRoles) && route.blockRoles.includes(verifiedUser.role)) {
        sendJson(res, 403, {
          success: false,
          error: {
            code: 'ROLE_FORBIDDEN',
            message: `Role ${verifiedUser.role} is forbidden from accessing ${pathname}.`,
            requestId,
          },
        });
        return;
      }

      if (Array.isArray(route.allowedRoles) && !route.allowedRoles.includes(verifiedUser.role)) {
        sendJson(res, 403, {
          success: false,
          error: {
            code: 'ROLE_FORBIDDEN',
            message: `Role ${verifiedUser.role} is forbidden from accessing ${pathname}.`,
            requestId,
          },
        });
        return;
      }
    }

    let targetPath = `${pathname}${url.search}`;
    if (route.rewriteFrom && route.rewriteTo) {
      targetPath = `${pathname.replace(route.rewriteFrom, route.rewriteTo)}${url.search}`;
    }

    proxyRequest(req, res, {
      targetBaseUrl: baseUrl,
      targetPath,
      serviceName: route.service,
      requestId,
      user: verifiedUser,
      timeoutMs: config.proxyTimeoutMs,
    });
  });

  return { server, config };
}

module.exports = { createGatewayApp };
