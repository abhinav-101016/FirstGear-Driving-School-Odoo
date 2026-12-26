'use strict';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp } = require('./helpers');
const { calculateGstBreakdown, inrToPaise, formatInvoiceNumber } = require('../src/utils/money');
const { PgBillingRepository } = require('../src/modules/billing/repository');
const { EVENT_TYPES } = require('../src/events/eventBus');

describe('Billing & Payments core flows', () => {
  let ctx;
  let p;

  beforeEach(async () => {
    ctx = await startTestApp();
    p = ctx.createPersonas();
  });

  it('calculates GST accurately in integer paise (EXCLUSIVE, INCLUSIVE, interstate, RTO-exempt)', () => {
    // Car + Licence: ₹9,000 taxable school fee + 18% GST (₹810 CGST + ₹810 SGST) + ₹1,500 RTO (0% GST)
    const ex = calculateGstBreakdown({ schoolAmountPaise: 900000, rtoFeePaise: 150000, gstRateBps: 1800, gstMode: 'EXCLUSIVE' });
    assert.equal(ex.schoolFeePaise, 900000);
    assert.equal(ex.cgstPaise, 81000);
    assert.equal(ex.sgstPaise, 81000);
    assert.equal(ex.igstPaise, 0);
    assert.equal(ex.rtoFeePaise, 150000);
    assert.equal(ex.totalPaise, 1212000);

    // Inclusive ₹7,500 school fee + ₹1,500 RTO fee -> taxable + GST = exactly ₹7,500
    const inc = calculateGstBreakdown({ schoolAmountPaise: 750000, rtoFeePaise: 150000, gstRateBps: 1800, gstMode: 'INCLUSIVE' });
    assert.equal(inc.schoolFeePaise + inc.gstTotalPaise, 750000);
    assert.equal(inc.cgstPaise + inc.sgstPaise, inc.gstTotalPaise);
    assert.equal(inc.totalPaise, 900000);

    // Interstate -> IGST only
    const inter = calculateGstBreakdown({ schoolAmountPaise: 45000, rtoFeePaise: 0, gstRateBps: 1800, isInterstate: true });
    assert.equal(inter.cgstPaise, 0);
    assert.equal(inter.sgstPaise, 0);
    assert.equal(inter.igstPaise, 8100);
    assert.equal(inter.totalPaise, 53100);

    // Paise parsing & FY invoice numbering
    assert.equal(inrToPaise('3750.50'), 375050);
    assert.equal(formatInvoiceNumber(7, new Date('2026-12-26T00:00:00Z')), 'FG/2026-27/000007');
    assert.equal(formatInvoiceNumber(1, new Date('2027-02-10T00:00:00Z')), 'FG/2026-27/000001');
  });

  it('seeds all 4 FirstGear packages and lets Admin add/update packages', async () => {
    const list = await ctx.request('GET', '/api/v1/billing/packages', { token: p.officeStaff.token });
    assert.equal(list.status, 200);
    const codes = list.body.packages.map((x) => x.code);
    assert.deepEqual(codes.sort(), ['CAR_LEARNER', 'CAR_LICENCE', 'REFRESHER', 'TWO_WHEELER']);

    const carLic = list.body.packages.find((x) => x.code === 'CAR_LICENCE');
    assert.equal(carLic.schoolFeeInr, 9000);
    assert.equal(carLic.rtoFeeInr, 1500);
    assert.equal(carLic.gstAmountInr, 1620);
    assert.equal(carLic.totalInr, 12120);

    const created = await ctx.request('POST', '/api/v1/billing/packages', {
      token: p.admin.token,
      body: {
        code: 'CAR_HIGHWAY',
        name: 'Highway Confidence',
        vehicleType: 'CAR',
        lessonCount: 5,
        lessonDurationMin: 60,
        schoolFeeInr: 4000,
        rtoFeeInr: 0,
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.package.totalInr, 4720);

    const dup = await ctx.request('POST', '/api/v1/billing/packages', {
      token: p.admin.token,
      body: { code: 'CAR_HIGHWAY', name: 'Dup', vehicleType: 'CAR', lessonCount: 5, lessonDurationMin: 60, schoolFeeInr: 1000 },
    });
    assert.equal(dup.status, 409);
  });

  it('handles GST invoice creation, split payments (Cash/UPI/Card), idempotency, overpayment, refund, and void', async () => {
    const invRes = await ctx.request('POST', '/api/v1/billing/invoices/course', {
      token: p.officeStaff.token,
      body: {
        learnerId: p.childA.id,
        payerUserId: p.parentA.id,
        packageCode: 'CAR_LICENCE',
        billing: { name: 'Parent A', email: 'parent.a@firstgear.in', phone: '+919800000030' },
      },
    });
    assert.equal(invRes.status, 201);
    const inv = invRes.body.invoice;
    assert.equal(inv.status, 'ISSUED');
    assert.equal(inv.schoolFeeInr, 9000);
    assert.equal(inv.cgstInr, 810);
    assert.equal(inv.sgstInr, 810);
    assert.equal(inv.rtoFeeInr, 1500);
    assert.equal(inv.totalInr, 12120);
    assert.equal(inv.balanceDueInr, 12120);
    assert.match(inv.invoiceNumber, /^FG\/\d{4}-\d{2}\/000001$/);

    // Split 1: Parent pays ₹6,000.50 via UPI with idempotency key
    const pay1 = await ctx.request('POST', `/api/v1/payments/learners/${p.childA.id}`, {
      token: p.parentA.token,
      headers: { 'idempotency-key': 'upi-tx-001' },
      body: { invoiceId: inv.id, method: 'UPI', amountInr: 6000.5, reference: 'UPI123456' },
    });
    assert.equal(pay1.status, 201);
    assert.equal(pay1.body.invoice.status, 'PARTIALLY_PAID');
    assert.equal(pay1.body.invoice.balanceDueInr, 6119.5);

    // Duplicate retry with same idempotency key -> 200 replay, NO double charge!
    const replay = await ctx.request('POST', `/api/v1/payments/learners/${p.childA.id}`, {
      token: p.parentA.token,
      headers: { 'idempotency-key': 'upi-tx-001' },
      body: { invoiceId: inv.id, method: 'UPI', amountInr: 6000.5 },
    });
    assert.equal(replay.status, 200);
    assert.equal(replay.body.idempotentReplay, true);
    assert.equal(replay.body.payment.id, pay1.body.payment.id);
    assert.equal(replay.body.invoice.balanceDueInr, 6119.5);

    // Overpayment blocked
    const over = await ctx.request('POST', '/api/v1/payments/offline', {
      token: p.officeStaff.token,
      body: { invoiceId: inv.id, method: 'CASH', amountInr: 7000 },
    });
    assert.equal(over.status, 409);
    assert.equal(over.body.error.code, 'OVERPAYMENT_NOT_ALLOWED');

    // Split 2: Office staff records ₹3,119.50 CASH offline
    const pay2 = await ctx.request('POST', '/api/v1/payments/offline', {
      token: p.officeStaff.token,
      body: { invoiceId: inv.id, method: 'CASH', amountInr: 3119.5, reference: 'RCPT-901' },
    });
    assert.equal(pay2.status, 201);
    assert.equal(pay2.body.invoice.balanceDueInr, 3000);

    // Split 3: Parent pays remaining ₹3,000 via CARD -> PAID!
    const pay3 = await ctx.request('POST', `/api/v1/payments/learners/${p.childA.id}`, {
      token: p.parentA.token,
      body: { invoiceId: inv.id, method: 'CARD', amountInr: 3000, reference: 'CARD-7788' },
    });
    assert.equal(pay3.status, 201);
    assert.equal(pay3.body.invoice.status, 'PAID');
    assert.equal(pay3.body.invoice.balanceDueInr, 0);

    // Further payment on PAID invoice blocked
    const afterPaid = await ctx.request('POST', `/api/v1/payments/learners/${p.childA.id}`, {
      token: p.parentA.token,
      body: { invoiceId: inv.id, method: 'UPI', amountInr: 100 },
    });
    assert.equal(afterPaid.status, 409);

    // Void blocked while payments exist
    const voidBlocked = await ctx.request('POST', `/api/v1/billing/invoices/${inv.id}/void`, {
      token: p.admin.token,
      body: { reason: 'Test void' },
    });
    assert.equal(voidBlocked.status, 409);

    // Admin refunds CARD payment -> balance returns to ₹3,000 and status back to PARTIALLY_PAID
    const refund = await ctx.request('POST', `/api/v1/payments/${pay3.body.payment.id}/refund`, {
      token: p.admin.token,
      body: { reason: 'Duplicate swipe' },
    });
    assert.equal(refund.status, 200);
    assert.equal(refund.body.payment.status, 'REFUNDED');
    assert.equal(refund.body.invoice.status, 'PARTIALLY_PAID');
    assert.equal(refund.body.invoice.balanceDueInr, 3000);

    // Re-refunding blocked
    const refundAgain = await ctx.request('POST', `/api/v1/payments/${pay3.body.payment.id}/refund`, {
      token: p.admin.token,
      body: { reason: 'Oops' },
    });
    assert.equal(refundAgain.status, 409);
  });

  it('charges ₹450 extra lessons via API and idempotently from EXTRA_LESSON_BOOKED event', async () => {
    const res = await ctx.request('POST', '/api/v1/billing/invoices/extra-lesson', {
      token: p.officeStaff.token,
      body: { learnerId: p.selfA.id, quantity: 1 },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.invoice.schoolFeeInr, 450);
    assert.equal(res.body.invoice.gstTotalInr, 81);
    assert.equal(res.body.invoice.totalInr, 531);

    // Event from Scheduling module creates invoice idempotently
    const eventId = 'evt-extra-001';
    const first = await ctx.app.billingService.handleExtraLessonBooked({
      eventId,
      payload: { learnerId: p.selfA.id, slotId: p.selfB.id, quantity: 1 },
    });
    assert.equal(first.created, true);
    assert.equal(first.invoice.schoolFeeInr, 450);

    const dup = await ctx.app.billingService.handleExtraLessonBooked({
      eventId,
      payload: { learnerId: p.selfA.id, slotId: p.selfB.id, quantity: 1 },
    });
    assert.deepEqual(dup, { skipped: true, reason: 'ALREADY_PROCESSED' });
  });

  it('supports instructor payouts based on hours taught with duplicate-period guard & approval workflow', async () => {
    const createRes = await ctx.request('POST', '/api/v1/billing/payouts', {
      token: p.admin.token,
      body: {
        instructorId: p.instructorA.id,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-15',
        lessonsTaught: 40,
        totalMinutes: 1800, // 30 hours
        hourlyRateInr: 300, // ₹9,000 gross
        deductionsInr: 500, // ₹8,500 net
      },
    });
    assert.equal(createRes.status, 201);
    const payout = createRes.body.payout;
    assert.equal(payout.totalHours, 30);
    assert.equal(payout.grossInr, 9000);
    assert.equal(payout.netInr, 8500);
    assert.equal(payout.status, 'PENDING');

    // Duplicate period rejected
    const dup = await ctx.request('POST', '/api/v1/billing/payouts', {
      token: p.admin.token,
      body: {
        instructorId: p.instructorA.id,
        periodStart: '2026-12-01',
        periodEnd: '2026-12-15',
        totalMinutes: 600,
      },
    });
    assert.equal(dup.status, 409);

    // Cannot pay before approving
    const premature = await ctx.request('POST', `/api/v1/billing/payouts/${payout.id}/pay`, {
      token: p.admin.token,
      body: { paymentMethod: 'UPI', paymentRef: 'PAYOUT-1' },
    });
    assert.equal(premature.status, 409);

    // Approve -> Pay
    const approved = await ctx.request('POST', `/api/v1/billing/payouts/${payout.id}/approve`, {
      token: p.admin.token,
    });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.payout.status, 'APPROVED');

    const paid = await ctx.request('POST', `/api/v1/billing/payouts/${payout.id}/pay`, {
      token: p.admin.token,
      body: { paymentMethod: 'UPI', paymentRef: 'UTR-998877' },
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.payout.status, 'PAID');
  });

  it('produces accurate owner revenue & dues report separating source, method, GST, and RTO pass-through', async () => {
    // Course invoice for selfA (Car Learner: ₹7,500 + ₹1,350 GST = ₹8,850), pay ₹4,000 UPI
    const inv1 = await ctx.request('POST', '/api/v1/billing/invoices/course', {
      token: p.officeStaff.token,
      body: { learnerId: p.selfA.id, packageCode: 'CAR_LEARNER' },
    });
    await ctx.request('POST', `/api/v1/payments/learners/${p.selfA.id}`, {
      token: p.selfA.token,
      body: { invoiceId: inv1.body.invoice.id, method: 'UPI', amountInr: 4000 },
    });

    // RTO service invoice for childA (₹500 school + ₹90 GST + ₹1,500 govt RTO = ₹2,090), pay ₹2,090 CASH
    const inv2 = await ctx.request('POST', '/api/v1/billing/invoices/rto-service', {
      token: p.officeStaff.token,
      body: { learnerId: p.childA.id, serviceFeeInr: 500, rtoFeeInr: 1500 },
    });
    await ctx.request('POST', '/api/v1/payments/offline', {
      token: p.officeStaff.token,
      body: { invoiceId: inv2.body.invoice.id, method: 'CASH', amountInr: 2090 },
    });

    // Extra lesson invoice (₹450 + ₹81 GST = ₹531), unpaid
    await ctx.request('POST', '/api/v1/billing/invoices/extra-lesson', {
      token: p.officeStaff.token,
      body: { learnerId: p.selfA.id, quantity: 1 },
    });

    // Instructor payout paid ₹1,500
    const po = await ctx.request('POST', '/api/v1/billing/payouts', {
      token: p.admin.token,
      body: { instructorId: p.instructorA.id, periodStart: '2026-12-01', periodEnd: '2026-12-07', totalMinutes: 300, hourlyRateInr: 300 },
    });
    await ctx.request('POST', `/api/v1/billing/payouts/${po.body.payout.id}/approve`, { token: p.admin.token });
    await ctx.request('POST', `/api/v1/billing/payouts/${po.body.payout.id}/pay`, {
      token: p.admin.token,
      body: { paymentMethod: 'UPI', paymentRef: 'UTR-1' },
    });

    const report = await ctx.request('GET', '/api/v1/billing/reports/revenue', { token: p.admin.token });
    assert.equal(report.status, 200);
    assert.equal(report.body.totals.billedInr, 11471);
    assert.equal(report.body.totals.collectedInr, 6090);
    assert.equal(report.body.totals.outstandingDuesInr, 5381);
    assert.equal(report.body.totals.schoolFeeBilledInr, 8450);
    assert.equal(report.body.totals.gstBilledInr, 1521);
    assert.equal(report.body.totals.rtoPassThroughInr, 1500);
    assert.equal(report.body.totals.instructorPayoutsPaidInr, 1500);
    assert.equal(report.body.totals.netSchoolRevenueInr, 4590);
    assert.equal(report.body.byMethodInr.UPI, 4000);
    assert.equal(report.body.byMethodInr.CASH, 2090);
    assert.equal(report.body.bySourceInr.COURSE, 8850);
    assert.equal(report.body.bySourceInr.RTO_SERVICE, 2090);
    assert.equal(report.body.bySourceInr.EXTRA_LESSON, 531);
    assert.equal(report.body.openDues.length, 1);
    assert.equal(report.body.openDues[0].learnerId, p.selfA.id);
    assert.equal(report.body.openDues[0].balanceDueInr, 5381);

    const emitted = ctx.app.eventBus.published.map((e) => e.eventType);
    assert.ok(emitted.includes(EVENT_TYPES.INVOICE_PAID));
    assert.ok(emitted.includes(EVENT_TYPES.PAYMENT_RECORDED));
    assert.ok(emitted.includes(EVENT_TYPES.INSTRUCTOR_PAYOUT_PAID));
  });

  it('maps PgBillingRepository duplicate errors to 409 and rolls back failed transactions', async () => {
    const queries = [];
    let released = false;
    const client = {
      async query(sql) {
        queries.push(sql);
        if (sql.includes('INSERT INTO billing.payments')) {
          const err = new Error('dup');
          err.code = '23505';
          throw err;
        }
        return { rows: [], rowCount: 0 };
      },
      release() { released = true; },
    };
    const pool = { async connect() { return client; }, query: client.query };
    const pgRepo = new PgBillingRepository(pool);
    await assert.rejects(
      () => pgRepo.withTransaction((tx) => tx.createPayment({
        invoiceId: p.selfA.id, learnerId: p.selfA.id, method: 'UPI', amountPaise: 1000, idempotencyKey: 'dup-1',
      })),
      (err) => err.statusCode === 409 && err.code === 'IDEMPOTENCY_CONFLICT'
    );
    assert.equal(queries[0], 'BEGIN');
    assert.equal(queries[queries.length - 1], 'ROLLBACK');
    assert.equal(released, true);
  });
});
