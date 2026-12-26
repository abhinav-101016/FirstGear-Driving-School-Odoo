'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp } = require('./helpers');

describe('Billing & Payments RBAC, IDOR, and CHILD hard-block', () => {
  let ctx;
  let p;
  let childInv;
  let selfInv;
  let payoutA;

  beforeEach(async () => {
    ctx = await startTestApp();
    p = ctx.createPersonas();

    const c = await ctx.request('POST', '/api/v1/billing/invoices/course', {
      token: p.officeStaff.token,
      body: { learnerId: p.childA.id, packageCode: 'CAR_LICENCE' },
    });
    childInv = c.body.invoice;

    const s = await ctx.request('POST', '/api/v1/billing/invoices/course', {
      token: p.officeStaff.token,
      body: { learnerId: p.selfA.id, packageCode: 'TWO_WHEELER' },
    });
    selfInv = s.body.invoice;

    const po = await ctx.request('POST', '/api/v1/billing/payouts', {
      token: p.admin.token,
      body: { instructorId: p.instructorA.id, periodStart: '2026-12-01', periodEnd: '2026-12-07', totalMinutes: 600 },
    });
    payoutA = po.body.payout;
  });

  it('hard-blocks CHILD with 403 CHILD_BILLING_FORBIDDEN on every billing/payment route & bypass variant', async () => {
    const routes = [
      ['GET', '/api/v1/billing/packages'],
      ['GET', '/billing/packages'],
      ['GET', `/api/v1/billing/learners/${p.childA.id}/invoices`],
      ['GET', `/billing/learners/${p.childA.id}/invoices`],
      ['GET', `/api/v1/billing/invoices/${childInv.id}`],
      ['GET', `/api/v1/payments/learners/${p.childA.id}`],
      ['POST', `/api/v1/payments/learners/${p.childA.id}`],
      ['GET', `/payments/learners/${p.childA.id}`],
      ['POST', `/payments/learners/${p.childA.id}`],
      ['POST', '/api/v1/payments/offline'],
      ['GET', '/api/v1/billing/payouts'],
      ['GET', '/api/v1/billing/reports/revenue'],
      ['GET', `/api/v1/billing/unknown-path`],
      ['GET', `/PAYMENTS/learners/${p.childA.id}`],
      ['GET', `//payments//learners/${p.childA.id}`],
      ['GET', `/api/v1/other/../payments/learners/${p.childA.id}`],
    ];

    for (const [method, path] of routes) {
      const res = await ctx.request(method, path, { token: p.childA.token, body: { invoiceId: childInv.id, method: 'UPI', amountInr: 100 } });
      assert.equal(res.status, 403, `Expected 403 for CHILD on ${method} ${path}, got ${res.status}`);
      assert.equal(res.body.error.code, 'CHILD_BILLING_FORBIDDEN');
    }
  });

  it('enforces full 7-role RBAC matrix and prevents CASH self-recording & cross-learner IDOR', async () => {
    // Parent A can view/pay Child A (UPI/Card), NOT Cash, NOT Child B, NOT Self A
    assert.equal((await ctx.request('GET', `/api/v1/billing/invoices/${childInv.id}`, { token: p.parentA.token })).status, 200);
    assert.equal((await ctx.request('GET', `/api/v1/billing/invoices/${childInv.id}`, { token: p.parentB.token })).status, 403);
    assert.equal((await ctx.request('GET', `/api/v1/billing/invoices/${selfInv.id}`, { token: p.parentA.token })).status, 403);
    assert.equal(
      (await ctx.request('POST', `/api/v1/payments/learners/${p.childA.id}`, {
        token: p.parentA.token,
        body: { invoiceId: childInv.id, method: 'CASH', amountInr: 500 },
      })).status,
      403
    );

    // Self A can view/pay own invoice, NOT Self B, NOT Cash
    assert.equal((await ctx.request('GET', `/api/v1/billing/invoices/${selfInv.id}`, { token: p.selfA.token })).status, 200);
    assert.equal((await ctx.request('GET', `/api/v1/billing/invoices/${selfInv.id}`, { token: p.selfB.token })).status, 403);
    assert.equal(
      (await ctx.request('POST', `/api/v1/payments/learners/${p.selfA.id}`, {
        token: p.selfA.token,
        body: { invoiceId: selfInv.id, method: 'CASH', amountInr: 500 },
      })).status,
      403
    );
    // Self A cannot pay Child A's invoice using own URL
    assert.equal(
      (await ctx.request('POST', `/api/v1/payments/learners/${p.selfA.id}`, {
        token: p.selfA.token,
        body: { invoiceId: childInv.id, method: 'UPI', amountInr: 500 },
      })).status,
      403
    );

    // Office Staff cannot void, manage packages, approve payouts, or view revenue report
    assert.equal((await ctx.request('POST', `/api/v1/billing/invoices/${selfInv.id}/void`, { token: p.officeStaff.token, body: { reason: 'x' } })).status, 403);
    assert.equal((await ctx.request('POST', '/api/v1/billing/packages', { token: p.officeStaff.token, body: {} })).status, 403);
    assert.equal((await ctx.request('POST', `/api/v1/billing/payouts/${payoutA.id}/approve`, { token: p.officeStaff.token })).status, 403);
    assert.equal((await ctx.request('GET', '/api/v1/billing/reports/revenue', { token: p.officeStaff.token })).status, 403);

    // Instructor A can view ONLY own payouts; blocked from learner billing & other instructor payouts
    const ownPo = await ctx.request('GET', '/api/v1/billing/payouts', { token: p.instructorA.token });
    assert.equal(ownPo.status, 200);
    assert.equal(ownPo.body.payouts.length, 1);
    const otherPo = await ctx.request('GET', '/api/v1/billing/payouts', { token: p.instructorB.token });
    assert.equal(otherPo.status, 200);
    assert.equal(otherPo.body.payouts.length, 0);
    assert.equal((await ctx.request('GET', `/api/v1/billing/payouts?instructorId=${p.instructorA.id}`, { token: p.instructorB.token })).status, 403);
    assert.equal((await ctx.request('GET', `/api/v1/payments/learners/${p.selfA.id}`, { token: p.instructorA.token })).status, 403);

    // Field Staff blocked from all billing endpoints
    assert.equal((await ctx.request('GET', '/api/v1/billing/packages', { token: p.fieldStaff.token })).status, 403);
    assert.equal((await ctx.request('GET', '/api/v1/billing/reports/revenue', { token: p.fieldStaff.token })).status, 403);
    assert.equal((await ctx.request('GET', '/api/v1/billing/payouts', { token: p.fieldStaff.token })).status, 403);

    // Unauthenticated rejected with 401
    assert.equal((await ctx.request('GET', '/api/v1/billing/packages')).status, 401);
  });
});
