'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, SAMPLE_SIGNUP_DOCS } = require('./helpers');
const { signJwt } = require('../src/modules/auth/crypto');
const { PgAuthRepository } = require('../src/modules/auth/repository');
const { hasPermission, PERMISSIONS } = require('../src/gateway/permissions');
const { ROLES } = require('../src/modules/auth/constants');
const { EVENT_TYPES } = require('../src/events/eventBus');

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8')
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

describe('JWT hardening, security headers, rate limiting, resilience, and Pg adapter', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await startTestApp();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('rejects alg:none, tampered payload, wrong secret, wrong issuer/audience, and expired JWTs', async () => {
    const signup = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: { email: 'jwt@firstgear.in', phone: '+919888888801', fullName: 'JWT User', password: 'StrongPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });
    const userId = signup.body.user.id;
    const validParts = signup.body.accessToken.split('.');

    // 1. alg: none attack
    const algNone = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ userId, role: 'ADMIN', exp: Math.floor(Date.now() / 1000) + 3600 })}.`;
    const rNone = await ctx.request('GET', '/api/v1/auth/admin/users', { token: algNone });
    assert.equal(rNone.status, 401);

    // 2. Role escalation via tampered payload keeping original signature
    const forgedBody = b64url({ userId, role: 'ADMIN', tokenVersion: 0, iss: ctx.app.config.jwtIssuer, aud: ctx.app.config.jwtAudience, exp: Math.floor(Date.now() / 1000) + 3600 });
    const tampered = `${validParts[0]}.${forgedBody}.${validParts[2]}`;
    const rTampered = await ctx.request('GET', '/api/v1/auth/admin/users', { token: tampered });
    assert.equal(rTampered.status, 401);

    // 3. Wrong secret
    const wrongSecret = signJwt({ userId, role: 'ADMIN', tokenVersion: 0 }, {
      secret: 'different-secret-that-is-also-very-long-1234',
      issuer: ctx.app.config.jwtIssuer,
      audience: ctx.app.config.jwtAudience,
      ttlSec: 300,
    });
    assert.equal((await ctx.request('GET', '/api/v1/auth/me', { token: wrongSecret })).status, 401);

    // 4. Wrong issuer
    const wrongIss = signJwt({ userId, role: 'SELF', tokenVersion: 0 }, {
      secret: ctx.app.config.jwtSecret,
      issuer: 'evil-issuer',
      audience: ctx.app.config.jwtAudience,
      ttlSec: 300,
    });
    assert.equal((await ctx.request('GET', '/api/v1/auth/me', { token: wrongIss })).status, 401);

    // 5. Wrong audience
    const wrongAud = signJwt({ userId, role: 'SELF', tokenVersion: 0 }, {
      secret: ctx.app.config.jwtSecret,
      issuer: ctx.app.config.jwtIssuer,
      audience: 'other-api',
      ttlSec: 300,
    });
    assert.equal((await ctx.request('GET', '/api/v1/auth/me', { token: wrongAud })).status, 401);

    // 6. Expired token
    const expired = signJwt({ userId, role: 'SELF', tokenVersion: 0 }, {
      secret: ctx.app.config.jwtSecret,
      issuer: ctx.app.config.jwtIssuer,
      audience: ctx.app.config.jwtAudience,
      ttlSec: -10,
    });
    const rExp = await ctx.request('GET', '/api/v1/auth/me', { token: expired });
    assert.equal(rExp.status, 401);
    assert.equal(rExp.body.error.code, 'TOKEN_EXPIRED');
  });

  it('sets security headers and enforces auth rate limiting (429)', async () => {
    const limited = await startTestApp({ authRateLimitMaxRequests: 2, rateLimitWindowMs: 60000 });
    try {
      const r1 = await limited.request('POST', '/api/v1/auth/login', { body: { email: 'x@firstgear.in', password: 'Wrong@1' } });
      const r2 = await limited.request('POST', '/api/v1/auth/login', { body: { email: 'x@firstgear.in', password: 'Wrong@1' } });
      const r3 = await limited.request('POST', '/api/v1/auth/login', { body: { email: 'x@firstgear.in', password: 'Wrong@1' } });

      assert.equal(r1.headers['x-content-type-options'], 'nosniff');
      assert.equal(r1.headers['x-frame-options'], 'DENY');
      assert.equal(r1.status, 401);
      assert.equal(r2.status, 401);
      assert.equal(r3.status, 429);
      assert.ok(r3.headers['retry-after']);
    } finally {
      await limited.close();
    }
  });

  it('keeps Auth working when Audit and Notification workers are completely down (DLQ isolation)', async () => {
    ctx.app.modules.audit.setSimulatedFailure(true);
    ctx.app.modules.notifications.setSimulatedFailure(true);

    const signup = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: { email: 'resilient@firstgear.in', phone: '+919899999901', fullName: 'Resilient Learner', password: 'StrongPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });
    assert.equal(signup.status, 201);

    const login = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'resilient@firstgear.in', password: 'StrongPassword@1' },
    });
    assert.equal(login.status, 200);

    const forgot = await ctx.request('POST', '/api/v1/auth/forgot-password', {
      body: { email: 'resilient@firstgear.in' },
    });
    assert.equal(forgot.status, 200);

    await ctx.app.eventBus.flush();
    assert.ok(ctx.app.eventBus.deadLetters.length >= 3);
  });

  it('never leaks raw temporaryPassword or resetToken into audit logs', async () => {
    const admin = await ctx.app.authService.seedAdmin({
      email: 'sec@firstgear.in',
      phone: '+919899999910',
      fullName: 'Sec Admin',
      password: 'AdminPassword@1',
    });
    const login = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'sec@firstgear.in', password: 'AdminPassword@1' },
    });
    await ctx.request('POST', '/api/v1/auth/admin/staff', {
      token: login.body.accessToken,
      body: { role: ROLES.OFFICE_STAFF, email: 'off.sec@firstgear.in', phone: '+919899999911', fullName: 'Off Sec' },
    });
    await ctx.request('POST', '/api/v1/auth/forgot-password', {
      body: { email: 'sec@firstgear.in' },
    });
    await ctx.app.eventBus.flush();

    const staffLogs = ctx.app.modules.audit.getLogs({ eventType: EVENT_TYPES.STAFF_CREDENTIALS_CREATED });
    assert.equal(staffLogs.length, 1);
    assert.equal(staffLogs[0].payload.temporaryPassword, undefined);

    const resetLogs = ctx.app.modules.audit.getLogs({ eventType: EVENT_TYPES.PASSWORD_RESET_REQUESTED });
    assert.equal(resetLogs.length, 1);
    assert.equal(resetLogs[0].payload.resetToken, undefined);
    assert.ok(admin.id);
  });

  it('verifies permission matrix default-deny rules', () => {
    assert.equal(hasPermission(ROLES.ADMIN, PERMISSIONS.AUDIT_LOGS_READ), true);
    assert.equal(hasPermission(ROLES.ADMIN, 'any:future:permission'), true);
    assert.equal(hasPermission(ROLES.FIELD_STAFF, PERMISSIONS.INSTRUCTOR_EVALUATION_WRITE), true);
    assert.equal(hasPermission(ROLES.FIELD_STAFF, PERMISSIONS.PAYMENTS_READ), false);
    assert.equal(hasPermission(ROLES.CHILD, PERMISSIONS.SCHEDULE_LEARNER_READ), true);
    assert.equal(hasPermission(ROLES.CHILD, PERMISSIONS.PAYMENTS_READ), false);
    assert.equal(hasPermission(ROLES.CHILD, PERMISSIONS.PAYMENTS_WRITE), false);
    assert.equal(hasPermission(ROLES.CHILD, PERMISSIONS.BILLING_INVOICES_READ), false);
    assert.equal(hasPermission(ROLES.CHILD, PERMISSIONS.SCHEDULE_EXTRA_BOOK), false);
    assert.equal(hasPermission('UNKNOWN_ROLE', PERMISSIONS.SCHEDULE_LEARNER_READ), false);
  });

  it('verifies PgAuthRepository transaction rollback and unique constraint error mapping', async () => {
    const queries = [];
    let released = false;
    const fakeClient = {
      async query(sql, params) {
        queries.push({ sql, params });
        if (sql.includes('INSERT INTO auth.users')) {
          const err = new Error('duplicate key');
          err.code = '23505';
          throw err;
        }
        return { rows: [], rowCount: 0 };
      },
      release() {
        released = true;
      },
    };
    const fakePool = {
      async connect() {
        return fakeClient;
      },
      query: fakeClient.query,
    };

    const pgRepo = new PgAuthRepository(fakePool);
    await assert.rejects(
      () =>
        pgRepo.withTransaction(async (tx) => {
          await tx.createUser({
            loginId: 'FG-1',
            email: 'dup@firstgear.in',
            phone: null,
            fullName: 'Dup',
            passwordHash: 'scrypt$hash',
            role: ROLES.SELF,
          });
        }),
      (err) => err.statusCode === 409 && err.code === 'DUPLICATE_USER'
    );

    assert.equal(queries[0].sql, 'BEGIN');
    assert.equal(queries[queries.length - 1].sql, 'ROLLBACK');
    assert.equal(released, true);
  });
});
