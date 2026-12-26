'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp } = require('./helpers');

describe('Exhaustive RBAC & IDOR matrix across all 7 roles and modules', () => {
  let ctx;
  let p;

  beforeEach(async () => {
    ctx = await startTestApp();
    p = await ctx.seedAllPersonas();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('requires authentication (401) on protected routes across every module', async () => {
    const protectedEndpoints = [
      ['GET', '/api/v1/auth/me'],
      ['GET', '/api/v1/auth/admin/users'],
      ['POST', '/api/v1/auth/admin/staff'],
      ['POST', '/api/v1/onboarding/evaluations'],
      ['GET', `/api/v1/scheduling/learners/${p.selfA.user.id}/schedule`],
      ['GET', `/api/v1/payments/learners/${p.selfA.user.id}`],
      ['GET', `/payments/learners/${p.selfA.user.id}`],
      ['GET', `/api/v1/billing/learners/${p.selfA.user.id}/invoices`],
      ['GET', `/billing/learners/${p.selfA.user.id}/invoices`],
      ['GET', '/api/v1/fleet/vehicles'],
      ['GET', '/api/v1/fleet/rto'],
      ['GET', `/api/v1/fleet/learners/${p.selfA.user.id}/progress`],
      ['GET', '/api/v1/audit/logs'],
      ['GET', '/api/v1/audit/dashboard'],
      ['GET', '/api/v1/notifications'],
    ];

    for (const [method, path] of protectedEndpoints) {
      const res = await ctx.request(method, path);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${method} ${path}, got ${res.status}`);
    }
  });

  it('explicitly enforces full role matrix (ADMIN, FIELD_STAFF, OFFICE_STAFF, INSTRUCTOR, PARENT, CHILD, SELF)', async () => {
    const cases = [
      // Admin-only routes
      ['POST', '/api/v1/auth/admin/staff', { role: 'OFFICE_STAFF', email: 'new.off@firstgear.in', phone: '+919900000001', fullName: 'New Office' }, {
        admin: 201, fieldStaff: 403, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['GET', '/api/v1/auth/admin/users', undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['GET', '/api/v1/audit/logs', undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['GET', '/api/v1/audit/dashboard', undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['GET', '/api/v1/notifications', undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['POST', '/api/v1/fleet/vehicles', { plateNumber: 'MH12AB1234', type: 'CAR' }, {
        admin: 201, fieldStaff: 403, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],

      // FIELD_STAFF + ADMIN only: instructor evaluation routes
      ['POST', '/api/v1/onboarding/evaluations', { candidate: { fullName: 'Cand', email: 'cand.mx@firstgear.in', phone: '+919900000002' }, result: 'FAIL' }, {
        admin: 201, fieldStaff: 201, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['GET', '/api/v1/onboarding/evaluations', undefined, {
        admin: 200, fieldStaff: 200, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],

      // OFFICE_STAFF + ADMIN: learner enrollment, documents, offline payments, RTO tracking
      ['POST', '/api/v1/onboarding/learners', { fullName: 'Walk-in Learner' }, {
        admin: 201, fieldStaff: 403, officeStaff: 201, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['POST', '/api/v1/onboarding/documents', { docType: 'ID_PROOF' }, {
        admin: 201, fieldStaff: 403, officeStaff: 201, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['POST', '/api/v1/payments/offline', { amountInr: 3500, method: 'CASH' }, {
        admin: 201, fieldStaff: 403, officeStaff: 201, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['GET', '/api/v1/fleet/rto', undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['POST', '/api/v1/fleet/rto', { learnerId: p.selfA.user.id, status: 'LL_ISSUED' }, {
        admin: 201, fieldStaff: 403, officeStaff: 201, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],

      // Vehicle read + breakdown reporting
      ['GET', '/api/v1/fleet/vehicles', undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 200, parentA: 403, childA: 403, selfA: 403,
      }],
      ['POST', '/api/v1/fleet/vehicles/car-7/breakdown', { reason: 'Won\'t start' }, {
        admin: 201, fieldStaff: 403, officeStaff: 403, instructorA: 201, parentA: 403, childA: 403, selfA: 403,
      }],

      // Scheduling: Instructor A schedule
      ['GET', `/api/v1/scheduling/instructors/${p.instructorA.user.id}/schedule`, undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 200, instructorB: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['POST', `/api/v1/scheduling/instructors/${p.instructorA.user.id}/slots/slot-1/breakdown`, { reason: 'Sick leave' }, {
        admin: 200, fieldStaff: 403, officeStaff: 403, instructorA: 200, instructorB: 403, parentA: 403, childA: 403, selfA: 403,
      }],

      // Scheduling: Child A schedule (Parent A, Child A, assigned Instructor A, Office, Admin allowed)
      ['GET', `/api/v1/scheduling/learners/${p.childA.user.id}/schedule`, undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 200, instructorB: 403, parentA: 200, parentB: 403, childA: 200, childB: 403, selfA: 403,
      }],

      // Extra lesson booking & cancel: Self A own allowed; Child A & Parent A blocked
      ['POST', `/api/v1/scheduling/learners/${p.selfA.user.id}/extra-lesson`, { date: '2026-12-27', time: '07:00' }, {
        admin: 201, fieldStaff: 403, officeStaff: 201, instructorA: 403, parentA: 403, childA: 403, selfA: 201, selfB: 403,
      }],
      ['POST', `/api/v1/scheduling/learners/${p.childA.user.id}/extra-lesson`, { date: '2026-12-27', time: '07:00' }, {
        admin: 201, officeStaff: 201, childA: 403, parentA: 403,
      }],

      // Progress logs: read-only for CHILD/PARENT/SELF, write for assigned INSTRUCTOR/ADMIN
      ['GET', `/api/v1/fleet/learners/${p.childA.user.id}/progress`, undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 200, instructorB: 403, parentA: 200, parentB: 403, childA: 200, childB: 403, selfA: 403,
      }],
      ['POST', `/api/v1/fleet/learners/${p.childA.user.id}/progress`, { skills: ['hill_start'] }, {
        admin: 201, fieldStaff: 403, officeStaff: 403, instructorA: 201, instructorB: 403, parentA: 403, childA: 403, selfA: 403,
      }],

      // Mock tests: CHILD strictly read-only, SELF can read & submit own
      ['GET', `/api/v1/fleet/learners/${p.childA.user.id}/mock-tests`, undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 200, instructorB: 403, parentA: 200, parentB: 403, childA: 200, childB: 403, selfA: 403,
      }],
      ['POST', `/api/v1/fleet/learners/${p.childA.user.id}/mock-tests`, { score: 90 }, {
        admin: 201, fieldStaff: 403, officeStaff: 403, instructorA: 403, parentA: 403, childA: 403, selfA: 403,
      }],
      ['POST', `/api/v1/fleet/learners/${p.selfA.user.id}/mock-tests`, { score: 85 }, {
        admin: 201, selfA: 201, selfB: 403, parentA: 403, childA: 403,
      }],

      // Payments & Billing for Child A: Parent A allowed; Child A ALWAYS 403; Parent B 403
      ['GET', `/api/v1/payments/learners/${p.childA.user.id}`, undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 403, parentA: 200, parentB: 403, childA: 403, selfA: 403,
      }],
      ['POST', `/api/v1/payments/learners/${p.childA.user.id}`, { amountInr: 450, method: 'UPI' }, {
        admin: 201, fieldStaff: 403, officeStaff: 201, instructorA: 403, parentA: 201, parentB: 403, childA: 403, selfA: 403,
      }],
      ['GET', `/api/v1/billing/learners/${p.childA.user.id}/invoices`, undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 200, instructorA: 403, parentA: 200, parentB: 403, childA: 403, selfA: 403,
      }],

      // Payments & Billing for Self A: Self A allowed; Self B & Child A 403
      ['GET', `/api/v1/payments/learners/${p.selfA.user.id}`, undefined, {
        admin: 200, officeStaff: 200, selfA: 200, selfB: 403, parentA: 403, childA: 403, instructorA: 403, fieldStaff: 403,
      }],
      ['POST', `/api/v1/payments/learners/${p.selfA.user.id}`, { amountInr: 7500, method: 'CARD' }, {
        admin: 201, officeStaff: 201, selfA: 201, selfB: 403, parentA: 403, childA: 403, instructorA: 403, fieldStaff: 403,
      }],

      // Payouts: Admin + Instructor (own only)
      ['GET', '/api/v1/billing/payouts', undefined, {
        admin: 200, fieldStaff: 403, officeStaff: 403, instructorA: 200, parentA: 403, childA: 403, selfA: 403,
      }],
      ['GET', `/api/v1/billing/payouts?instructorId=${p.instructorB.user.id}`, undefined, {
        admin: 200, instructorA: 403, instructorB: 200,
      }],
    ];

    for (const [method, path, body, expectedMap] of cases) {
      for (const [persona, expectedStatus] of Object.entries(expectedMap)) {
        const res = await ctx.request(method, path, { token: p[persona].token, body });
        assert.equal(
          res.status,
          expectedStatus,
          `RBAC mismatch: ${persona} -> ${method} ${path} expected ${expectedStatus}, got ${res.status} (${JSON.stringify(res.body)})`
        );
      }
    }
  });

  it('hard-blocks CHILD on /payments/*, /billing/*, aliases, and path-traversal attempts', async () => {
    const paths = [
      ['GET', `/payments/learners/${p.childA.user.id}`],
      ['POST', `/payments/learners/${p.childA.user.id}`],
      ['GET', `/billing/learners/${p.childA.user.id}/invoices`],
      ['GET', '/payments/anything'],
      ['POST', '/billing/create-invoice'],
      ['GET', '/api/v1/payments/anything'],
      ['GET', '/api/v1/billing/anything'],
      ['GET', `/api/v1/auth/../payments/learners/${p.childA.user.id}`],
      ['GET', `//payments//learners/${p.childA.user.id}`],
      ['GET', `/PAYMENTS/learners/${p.childA.user.id}`],
    ];

    for (const [method, path] of paths) {
      const res = await ctx.request(method, path, { token: p.childA.token, body: {} });
      assert.equal(
        res.status,
        403,
        `Expected 403 for CHILD on ${method} ${path}, got ${res.status}`
      );
      if (path.toLowerCase().includes('/payments/') || path.toLowerCase().includes('/billing/')) {
        assert.equal(res.body.error.code, 'CHILD_BILLING_FORBIDDEN');
      }
    }
  });

  it('prevents cross-parent IDOR on /links/parents/:parentId/children', async () => {
    const own = await ctx.request('GET', `/api/v1/auth/links/parents/${p.parentA.user.id}/children`, { token: p.parentA.token });
    assert.equal(own.status, 200);
    assert.equal(own.body.children.length, 1);
    assert.equal(own.body.children[0].id, p.childA.user.id);

    const other = await ctx.request('GET', `/api/v1/auth/links/parents/${p.parentB.user.id}/children`, { token: p.parentA.token });
    assert.equal(other.status, 403);

    const officeOk = await ctx.request('GET', `/api/v1/auth/links/parents/${p.parentB.user.id}/children`, { token: p.officeStaff.token });
    assert.equal(officeOk.status, 200);
  });
});
