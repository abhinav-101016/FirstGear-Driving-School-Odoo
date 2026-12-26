'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, SAMPLE_SIGNUP_DOCS } = require('./helpers');
const { verifyJwt } = require('../src/modules/auth/crypto');
const { EVENT_TYPES } = require('../src/events/eventBus');
const { ROLES } = require('../src/modules/auth/constants');

describe('Auth & RBAC core flows', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await startTestApp({ maxLoginAttempts: 3, lockoutDurationSec: 30 });
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('supports login by email (case-insensitive), phone, and loginId with proper JWT claims', async () => {
    const admin = await ctx.app.authService.seedAdmin({
      email: 'owner@firstgear.in',
      phone: '+919811111111',
      fullName: 'Owner',
      password: 'StrongPassword@1',
    });

    for (const body of [
      { email: 'OWNER@FirstGear.in', password: 'StrongPassword@1' },
      { phone: '+919811111111', password: 'StrongPassword@1' },
      { loginId: admin.loginId.toLowerCase(), password: 'StrongPassword@1' },
    ]) {
      const res = await ctx.request('POST', '/api/v1/auth/login', { body });
      assert.equal(res.status, 200);
      assert.equal(res.body.tokenType, 'Bearer');
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.equal(res.body.user.passwordHash, undefined);

      const claims = verifyJwt(res.body.accessToken, {
        secret: ctx.app.config.jwtSecret,
        issuer: ctx.app.config.jwtIssuer,
        audience: ctx.app.config.jwtAudience,
      });
      assert.equal(claims.userId, admin.id);
      assert.equal(claims.role, ROLES.ADMIN);
      assert.equal(claims.tokenVersion, 0);
      assert.equal(claims.linkedLearnerId, undefined);
    }
  });

  it('rotates refresh tokens and revokes entire family + JWTs on reuse attack', async () => {
    const signup = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: { email: 'rot@firstgear.in', phone: '+919822222221', fullName: 'Rot User', password: 'StrongPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });
    assert.equal(signup.status, 201);
    const rt1 = signup.body.refreshToken;
    const at1 = signup.body.accessToken;

    const r1 = await ctx.request('POST', '/api/v1/auth/refresh', { body: { refreshToken: rt1 } });
    assert.equal(r1.status, 200);
    const rt2 = r1.body.refreshToken;
    const at2 = r1.body.accessToken;
    assert.notEqual(rt1, rt2);

    // Replay old revoked rt1 -> reuse detection!
    const replay = await ctx.request('POST', '/api/v1/auth/refresh', { body: { refreshToken: rt1 } });
    assert.equal(replay.status, 401);
    assert.equal(replay.body.error.code, 'REFRESH_TOKEN_REUSED');

    // Legitimate rt2 in same family is now revoked too
    const afterReuse = await ctx.request('POST', '/api/v1/auth/refresh', { body: { refreshToken: rt2 } });
    assert.equal(afterReuse.status, 401);

    // Existing access tokens are immediately invalidated because tokenVersion bumped
    const me1 = await ctx.request('GET', '/api/v1/auth/me', { token: at1 });
    const me2 = await ctx.request('GET', '/api/v1/auth/me', { token: at2 });
    assert.equal(me1.status, 401);
    assert.equal(me2.status, 401);

    await ctx.app.eventBus.flush();
    const reuseLogs = ctx.app.modules.audit.getLogs({ eventType: EVENT_TYPES.REFRESH_TOKEN_REUSE_DETECTED });
    // Both the replayed rt1 and the subsequently rejected revoked rt2 are recorded
    assert.equal(reuseLogs.length, 2);
  });

  it('locks account after repeated failed logins and prevents password leakage', async () => {
    await ctx.app.authService.seedAdmin({
      email: 'lock@firstgear.in',
      phone: '+919822222222',
      fullName: 'Lock User',
      password: 'StrongPassword@1',
    });

    const f1 = await ctx.request('POST', '/api/v1/auth/login', { body: { email: 'lock@firstgear.in', password: 'Wrong@1' } });
    const f2 = await ctx.request('POST', '/api/v1/auth/login', { body: { email: 'lock@firstgear.in', password: 'Wrong@2' } });
    const f3 = await ctx.request('POST', '/api/v1/auth/login', { body: { email: 'lock@firstgear.in', password: 'Wrong@3' } });
    assert.equal(f1.status, 401);
    assert.equal(f2.status, 401);
    assert.equal(f3.status, 423);
    assert.equal(f3.body.error.code, 'ACCOUNT_LOCKED');

    // Even right password is blocked while locked
    const blocked = await ctx.request('POST', '/api/v1/auth/login', { body: { email: 'lock@firstgear.in', password: 'StrongPassword@1' } });
    assert.equal(blocked.status, 423);

    // Unknown user returns same 401 INVALID_CREDENTIALS (no user enumeration)
    const unknown = await ctx.request('POST', '/api/v1/auth/login', { body: { email: 'nobody@firstgear.in', password: 'Wrong@1' } });
    assert.equal(unknown.status, 401);
    assert.equal(unknown.body.error.code, 'INVALID_CREDENTIALS');

    await ctx.app.eventBus.flush();
    assert.equal(ctx.app.modules.audit.getFailedLoginAttempts(), 5);

    // Unauthenticated rejected
    assert.equal((await ctx.request('GET', '/api/v1/audit/failed-logins')).status, 401);

    // Admin can read single counter from both /failed-logins and /dashboard
    await ctx.app.authService.seedAdmin({
      loginId: 'FG-ADMIN-002',
      email: 'audit.admin@firstgear.in',
      phone: '+919822222299',
      fullName: 'Audit Admin',
      password: 'AdminPassword@1',
    });
    const adminLogin = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'audit.admin@firstgear.in', password: 'AdminPassword@1' },
    });
    const failedRes = await ctx.request('GET', '/api/v1/audit/failed-logins', { token: adminLogin.body.accessToken });
    assert.equal(failedRes.status, 200);
    assert.deepEqual(failedRes.body, { failedLoginAttempts: 5 });

    const dashRes = await ctx.request('GET', '/api/v1/audit/dashboard', { token: adminLogin.body.accessToken });
    assert.equal(dashRes.status, 200);
    assert.equal(dashRes.body.metrics.failedLoginAttempts, 5);
  });

  it('handles logout, logout-all, and immediate deactivation revocation', async () => {
    const admin = await ctx.app.authService.seedAdmin({
      email: 'adm@firstgear.in',
      phone: '+919833333300',
      fullName: 'Admin',
      password: 'AdminPassword@1',
    });
    const adminLogin = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'adm@firstgear.in', password: 'AdminPassword@1' },
    });

    // Self cannot be deactivated
    const selfDisable = await ctx.request('PATCH', `/api/v1/auth/admin/users/${admin.id}/status`, {
      token: adminLogin.body.accessToken,
      body: { isActive: false },
    });
    assert.equal(selfDisable.status, 409);

    const self = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: { email: 'sess@firstgear.in', phone: '+919833333301', fullName: 'Sess User', password: 'StrongPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });
    const login2 = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'sess@firstgear.in', password: 'StrongPassword@1' },
    });

    // Single logout revokes only session 1 refresh token
    await ctx.request('POST', '/api/v1/auth/logout', { body: { refreshToken: self.body.refreshToken } });
    const r1 = await ctx.request('POST', '/api/v1/auth/refresh', { body: { refreshToken: self.body.refreshToken } });
    assert.equal(r1.status, 401);
    const r2 = await ctx.request('POST', '/api/v1/auth/refresh', { body: { refreshToken: login2.body.refreshToken } });
    assert.equal(r2.status, 200);

    // Logout-all revokes active access token immediately
    await ctx.request('POST', '/api/v1/auth/logout-all', { token: r2.body.accessToken });
    const afterLogoutAll = await ctx.request('GET', '/api/v1/auth/me', { token: r2.body.accessToken });
    assert.equal(afterLogoutAll.status, 401);

    // Re-login then Admin deactivates -> active JWT immediately invalidated & login returns 403
    const login3 = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'sess@firstgear.in', password: 'StrongPassword@1' },
    });
    const deactivate = await ctx.request('PATCH', `/api/v1/auth/admin/users/${self.body.user.id}/status`, {
      token: adminLogin.body.accessToken,
      body: { isActive: false },
    });
    assert.equal(deactivate.status, 200);
    assert.equal(deactivate.body.user.isActive, false);

    const meDisabled = await ctx.request('GET', '/api/v1/auth/me', { token: login3.body.accessToken });
    assert.equal(meDisabled.status, 401);

    const reloginDisabled = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'sess@firstgear.in', password: 'StrongPassword@1' },
    });
    assert.equal(reloginDisabled.status, 403);
  });

  it('completes forgot-password and single-use reset-password without user enumeration', async () => {
    const signup = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: { email: 'reset@firstgear.in', phone: '+919844444401', fullName: 'Reset User', password: 'OldPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });

    const known = await ctx.request('POST', '/api/v1/auth/forgot-password', { body: { email: 'reset@firstgear.in' } });
    const unknown = await ctx.request('POST', '/api/v1/auth/forgot-password', { body: { email: 'missing@firstgear.in' } });
    assert.equal(known.status, 200);
    assert.equal(unknown.status, 200);
    assert.deepEqual(known.body, unknown.body);
    assert.equal(known.body.resetToken, undefined);

    await ctx.app.eventBus.flush();
    const notif = ctx.app.modules.notifications.getQueue().find((n) => n.toEmail === 'reset@firstgear.in' && n.type === EVENT_TYPES.PASSWORD_RESET_REQUESTED);
    assert.ok(notif?.payload?.resetToken);

    // Weak password rejected
    const weak = await ctx.request('POST', '/api/v1/auth/reset-password', {
      body: { token: notif.payload.resetToken, newPassword: 'weak' },
    });
    assert.equal(weak.status, 400);

    // Valid reset succeeds and revokes old JWT
    const resetOk = await ctx.request('POST', '/api/v1/auth/reset-password', {
      body: { token: notif.payload.resetToken, newPassword: 'NewPassword@2' },
    });
    assert.equal(resetOk.status, 200);

    const oldJwt = await ctx.request('GET', '/api/v1/auth/me', { token: signup.body.accessToken });
    assert.equal(oldJwt.status, 401);

    // Reusing the same reset token fails
    const reuseReset = await ctx.request('POST', '/api/v1/auth/reset-password', {
      body: { token: notif.payload.resetToken, newPassword: 'NewPassword@3' },
    });
    assert.equal(reuseReset.status, 400);

    // Login works with new password only
    const badLogin = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'reset@firstgear.in', password: 'OldPassword@1' },
    });
    assert.equal(badLogin.status, 401);
    const goodLogin = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'reset@firstgear.in', password: 'NewPassword@2' },
    });
    assert.equal(goodLogin.status, 200);
  });

  it('prevents mass-assignment privilege escalation on public signup', async () => {
    const res = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: {
        email: 'hacker@firstgear.in',
        phone: '+919855555501',
        fullName: 'Sneaky User',
        password: 'StrongPassword@1',
        documents: SAMPLE_SIGNUP_DOCS,
        role: ROLES.ADMIN,
        isActive: true,
        mustChangePassword: false,
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.user.role, ROLES.SELF);

    const adminRoute = await ctx.request('GET', '/api/v1/auth/admin/users', { token: res.body.accessToken });
    assert.equal(adminRoute.status, 403);
  });

  it('executes Flow B end-to-end (FIELD_STAFF -> PASS -> INSTRUCTOR creds -> pwd change -> profile complete) idempotently', async () => {
    await ctx.app.authService.seedAdmin({
      email: 'admin@firstgear.in',
      phone: '+919866666600',
      fullName: 'Admin',
      password: 'AdminPassword@1',
    });
    const adminLogin = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'admin@firstgear.in', password: 'AdminPassword@1' },
    });

    // Admin seeds FIELD_STAFF
    const seedField = await ctx.request('POST', '/api/v1/auth/admin/staff', {
      token: adminLogin.body.accessToken,
      body: { role: ROLES.FIELD_STAFF, email: 'field1@firstgear.in', phone: '+919866666601', fullName: 'Field One' },
    });
    assert.equal(seedField.status, 201);
    assert.equal(seedField.body.user.mustChangePassword, true);

    // Temp password blocks non-auth business routes
    const fieldTemp = await ctx.request('POST', '/api/v1/auth/login', {
      body: { email: 'field1@firstgear.in', password: seedField.body.temporaryPassword },
    });
    const blockedEval = await ctx.request('POST', '/api/v1/onboarding/evaluations', {
      token: fieldTemp.body.accessToken,
      body: { candidate: { fullName: 'Skip', email: 'skip@firstgear.in' }, result: 'FAIL' },
    });
    assert.equal(blockedEval.status, 403);
    assert.equal(blockedEval.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

    // Change temp password -> now allowed to evaluate
    const fieldReady = await ctx.request('POST', '/api/v1/auth/change-password', {
      token: fieldTemp.body.accessToken,
      body: { currentPassword: seedField.body.temporaryPassword, newPassword: 'FieldPassword@1' },
    });
    assert.equal(fieldReady.status, 200);

    // Old temp JWT is immediately revoked
    const oldTempMe = await ctx.request('GET', '/api/v1/auth/me', { token: fieldTemp.body.accessToken });
    assert.equal(oldTempMe.status, 401);

    // FAIL candidate creates NO account
    const failRes = await ctx.request('POST', '/api/v1/onboarding/evaluations', {
      token: fieldReady.body.accessToken,
      body: { candidate: { fullName: 'Failed Candidate', email: 'fail.inst@firstgear.in', phone: '+919866666602' }, result: 'FAIL' },
    });
    assert.equal(failRes.status, 201);
    await ctx.app.eventBus.flush();
    assert.equal(await ctx.app.authRepo.findUserByIdentifier('fail.inst@firstgear.in'), null);

    // PASS candidate triggers INSTRUCTOR_PASSED -> Auth creates creds -> Notification queued
    const passRes = await ctx.request('POST', '/api/v1/onboarding/evaluations', {
      token: fieldReady.body.accessToken,
      body: { candidate: { fullName: 'Suresh Patil', email: 'suresh@firstgear.in', phone: '+919866666603' }, result: 'PASS' },
    });
    assert.equal(passRes.status, 201);
    await ctx.app.eventBus.flush();

    const insNotif = ctx.app.modules.notifications.getQueue().find((n) => n.toEmail === 'suresh@firstgear.in');
    assert.ok(insNotif);
    assert.equal(insNotif.payload.mustChangePassword, true);
    assert.equal(insNotif.payload.profileComplete, false);

    // Duplicate INSTRUCTOR_PASSED event with same eventId is idempotently skipped
    const dupRes = await ctx.app.eventBus.publishAndWait(
      EVENT_TYPES.INSTRUCTOR_PASSED,
      { fullName: 'Suresh Patil', email: 'suresh@firstgear.in', phone: '+919866666603' },
      { eventId: insNotif.id } // different eventId test below using actual sourceEventId
    );
    assert.ok(dupRes);
    const createdEvent = ctx.app.modules.audit.getLogs({ eventType: EVENT_TYPES.INSTRUCTOR_PASSED })[0];
    const replaySameId = await ctx.app.authService.handleInstructorPassed({
      eventId: createdEvent.id,
      payload: { fullName: 'Suresh Patil', email: 'suresh@firstgear.in', phone: '+919866666603' },
    });
    assert.deepEqual(replaySameId, { skipped: true, reason: 'ALREADY_PROCESSED' });

    // Instructor logs in -> mustChangePassword blocks profile & schedule
    const insTemp = await ctx.request('POST', '/api/v1/auth/login', {
      body: { loginId: insNotif.payload.loginId, password: insNotif.payload.temporaryPassword },
    });
    assert.equal(insTemp.status, 200);
    assert.equal(insTemp.body.user.role, ROLES.INSTRUCTOR);
    assert.equal(insTemp.body.user.mustChangePassword, true);
    assert.equal(insTemp.body.user.profileComplete, false);

    const blockedProfileBeforePwd = await ctx.request('PUT', '/api/v1/onboarding/instructor/profile', {
      token: insTemp.body.accessToken,
      body: { shift: 'EVENING', vehicleType: 'CAR' },
    });
    assert.equal(blockedProfileBeforePwd.status, 403);
    assert.equal(blockedProfileBeforePwd.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

    // Change password -> scheduling still blocked because profileComplete=false!
    const insPwdDone = await ctx.request('POST', '/api/v1/auth/change-password', {
      token: insTemp.body.accessToken,
      body: { currentPassword: insNotif.payload.temporaryPassword, newPassword: 'InstructorPassword@1' },
    });
    const blockedSched = await ctx.request('GET', `/api/v1/scheduling/instructors/${insTemp.body.user.id}/schedule`, {
      token: insPwdDone.body.accessToken,
    });
    assert.equal(blockedSched.status, 403);
    assert.equal(blockedSched.body.error.code, 'PROFILE_INCOMPLETE');

    // Complete profile -> Auth marks profileComplete=true via internal service method -> scheduling unlocked!
    const profRes = await ctx.request('PUT', '/api/v1/onboarding/instructor/profile', {
      token: insPwdDone.body.accessToken,
      body: { shift: 'MORNING', vehicleType: 'CAR', gender: 'MALE' },
    });
    assert.equal(profRes.status, 200);
    assert.equal(profRes.body.user.profileComplete, true);

    const allowedSched = await ctx.request('GET', `/api/v1/scheduling/instructors/${insTemp.body.user.id}/schedule`, {
      token: insPwdDone.body.accessToken,
    });
    assert.equal(allowedSched.status, 200);
  });

  it('executes Flow C Track B atomically (rolls back parent if child fails) and populates linkedLearnerId in JWT', async () => {
    // Missing Step 1 parent -> 400
    const missingParent = await ctx.request('POST', '/api/v1/auth/register/parent-child', {
      body: { child: { email: 'onlychild@firstgear.in', phone: '+919877777701', fullName: 'Child', password: 'ChildPassword@1' } },
    });
    assert.equal(missingParent.status, 400);
    assert.equal(missingParent.body.error.code, 'PARENT_DETAILS_REQUIRED');

    // Register existing child email so second parent-child signup fails at Step 2
    await ctx.request('POST', '/api/v1/auth/register/self', {
      body: { email: 'taken@firstgear.in', phone: '+919877777702', fullName: 'Taken', password: 'SelfPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });

    const failedTx = await ctx.request('POST', '/api/v1/auth/register/parent-child', {
      body: {
        parent: { email: 'rollback.parent@firstgear.in', phone: '+919877777703', fullName: 'Rollback Parent', password: 'ParentPassword@1' },
        child: { email: 'taken@firstgear.in', phone: '+919877777704', fullName: 'Dup Child', password: 'ChildPassword@1', documents: SAMPLE_SIGNUP_DOCS },
      },
    });
    assert.equal(failedTx.status, 409);

    // Parent MUST NOT exist (transaction rolled back cleanly!)
    assert.equal(await ctx.app.authRepo.findUserByIdentifier('rollback.parent@firstgear.in'), null);

    // Successful atomic registration
    const ok = await ctx.request('POST', '/api/v1/auth/register/parent-child', {
      body: {
        parent: { email: 'p@firstgear.in', phone: '+919877777710', fullName: 'Father Rao', password: 'ParentPassword@1' },
        child: { email: 'c@firstgear.in', phone: '+919877777711', fullName: 'Son Rao', password: 'ChildPassword@1', documents: SAMPLE_SIGNUP_DOCS },
        relationship: 'FATHER',
      },
    });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.parent.role, ROLES.PARENT);
    assert.equal(ok.body.child.role, ROLES.CHILD);
    assert.equal(ok.body.parent.linkedLearnerId, ok.body.child.id);

    const claims = verifyJwt(ok.body.parentAuth.accessToken, {
      secret: ctx.app.config.jwtSecret,
      issuer: ctx.app.config.jwtIssuer,
      audience: ctx.app.config.jwtAudience,
    });
    assert.equal(claims.linkedLearnerId, ok.body.child.id);
    assert.deepEqual(claims.linkedLearnerIds, [ok.body.child.id]);
  });

  it('enforces parent-child link constraints (no self-link, role checks, no duplicates)', async () => {
    const p = await ctx.seedAllPersonas();

    // Self-link rejected
    const selfLink = await ctx.request('POST', '/api/v1/auth/links/parent-child', {
      token: p.officeStaff.token,
      body: { parentUserId: p.parentA.user.id, childUserId: p.parentA.user.id },
    });
    assert.equal(selfLink.status, 400);

    // Wrong role (SELF instead of CHILD) rejected
    const wrongRole = await ctx.request('POST', '/api/v1/auth/links/parent-child', {
      token: p.officeStaff.token,
      body: { parentUserId: p.parentA.user.id, childUserId: p.selfA.user.id },
    });
    assert.equal(wrongRole.status, 400);

    // Duplicate link rejected
    const dup = await ctx.request('POST', '/api/v1/auth/links/parent-child', {
      token: p.admin.token,
      body: { parentUserId: p.parentA.user.id, childUserId: p.childA.user.id },
    });
    assert.equal(dup.status, 409);

    // Secondary guardian link works when isPrimary=false
    const secondary = await ctx.request('POST', '/api/v1/auth/links/parent-child', {
      token: p.officeStaff.token,
      body: { parentUserId: p.parentB.user.id, childUserId: p.childA.user.id, relationship: 'GUARDIAN', isPrimary: false },
    });
    assert.equal(secondary.status, 201);

    // Second primary parent for same child blocked by UNIQUE partial index rule
    const secondPrimary = await ctx.request('POST', '/api/v1/auth/links/parent-child', {
      token: p.officeStaff.token,
      body: { parentUserId: p.parentB.user.id, childUserId: p.childB.user.id, isPrimary: true },
    });
    assert.equal(secondPrimary.status, 409);
  });
});
