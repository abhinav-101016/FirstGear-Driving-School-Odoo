'use strict';

const { ROLES } = require('./constants');
const { ForbiddenError } = require('../../utils/errors');

function registerBillingRoutes(router, { billingService, auth }) {
  const {
    authenticate,
    requirePasswordChanged,
    blockChild,
    authorize,
    requireLearnerBillingAccess,
    assertCanAccessLearner,
  } = auth;

  const baseGuards = [authenticate, requirePasswordChanged, blockChild];

  const registerPair = (method, subPath, ...handlers) => {
    router[method](`/api/v1${subPath}`, ...handlers);
    router[method](subPath, ...handlers);
  };

  // --- Packages (Course Catalog) ---
  registerPair(
    'get',
    '/billing/packages',
    ...baseGuards,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.PARENT, ROLES.SELF),
    async (req, res) => {
      const includeInactive = req.user.role === ROLES.ADMIN && req.query.includeInactive === 'true';
      const packages = await billingService.listPackages({ includeInactive });
      res.json(200, { packages });
    }
  );

  registerPair(
    'post',
    '/billing/packages',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const pkg = await billingService.createPackage(req.body || {}, req.user);
      res.json(201, { package: pkg });
    }
  );

  registerPair(
    'patch',
    '/billing/packages/:packageId',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const pkg = await billingService.updatePackage(req.params.packageId, req.body || {}, req.user);
      res.json(200, { package: pkg });
    }
  );

  // --- GST Invoices ---
  registerPair(
    'post',
    '/billing/invoices/course',
    ...baseGuards,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
    async (req, res) => {
      const invoice = await billingService.createCourseInvoice(req.body || {}, req.user);
      res.json(201, { invoice });
    }
  );

  registerPair(
    'post',
    '/billing/invoices/extra-lesson',
    ...baseGuards,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
    async (req, res) => {
      const invoice = await billingService.createExtraLessonInvoice(req.body || {}, req.user);
      res.json(201, { invoice });
    }
  );

  registerPair(
    'post',
    '/billing/invoices/rto-service',
    ...baseGuards,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
    async (req, res) => {
      const invoice = await billingService.createRtoServiceInvoice(req.body || {}, req.user);
      res.json(201, { invoice });
    }
  );

  registerPair(
    'get',
    '/billing/invoices/:invoiceId',
    ...baseGuards,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.PARENT, ROLES.SELF),
    async (req, res) => {
      const invoice = await billingService.getInvoiceById(req.params.invoiceId);
      assertCanAccessLearner(req.user, invoice.learnerId);
      res.json(200, { invoice });
    }
  );

  registerPair(
    'post',
    '/billing/invoices/:invoiceId/void',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const invoice = await billingService.voidInvoice(req.params.invoiceId, {
        reason: req.body?.reason,
        actor: req.user,
      });
      res.json(200, { invoice });
    }
  );

  // --- Self-Serve Course Checkout Invoice (SELF for own / PARENT for linked child; HARD 403 for CHILD) ---
  registerPair(
    'post',
    '/billing/learners/:learnerId/checkout',
    ...baseGuards,
    requireLearnerBillingAccess({ paramName: 'learnerId' }),
    async (req, res) => {
      const result = await billingService.createLearnerCheckoutInvoice(
        req.params.learnerId,
        req.body || {},
        req.user
      );
      res.json(result.alreadyExisted ? 200 : 201, result);
    }
  );

  registerPair(
    'get',
    '/billing/learners/:learnerId/invoices',
    ...baseGuards,
    requireLearnerBillingAccess({ paramName: 'learnerId' }),
    async (req, res) => {
      const invoices = await billingService.listInvoicesForLearner(req.params.learnerId);
      res.json(200, { learnerId: req.params.learnerId, invoices });
    }
  );

  // --- Payments (Split Cash/UPI/Card) ---
  registerPair(
    'get',
    '/payments/learners/:learnerId',
    ...baseGuards,
    requireLearnerBillingAccess({ paramName: 'learnerId' }),
    async (req, res) => {
      const summary = await billingService.getLearnerBillingSummary(req.params.learnerId);
      res.json(200, summary);
    }
  );

  // Online payments by PARENT (for linked child) / SELF (own) — CASH disallowed
  registerPair(
    'post',
    '/payments/learners/:learnerId',
    ...baseGuards,
    requireLearnerBillingAccess({ paramName: 'learnerId' }),
    async (req, res) => {
      const allowCash = req.user.role === ROLES.ADMIN || req.user.role === ROLES.OFFICE_STAFF;
      const result = await billingService.recordPayment({
        invoiceId: req.body?.invoiceId,
        learnerId: req.params.learnerId,
        method: req.body?.method,
        amountInr: req.body?.amountInr,
        reference: req.body?.reference,
        notes: req.body?.notes,
        idempotencyKey: req.headers['idempotency-key'] || req.body?.idempotencyKey,
        actor: req.user,
        allowCash,
      });
      res.json(result.idempotentReplay ? 200 : 201, result);
    }
  );

  // Offline payments (Cash / UPI / Card) — OFFICE_STAFF & ADMIN only
  registerPair(
    'post',
    '/payments/offline',
    ...baseGuards,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
    async (req, res) => {
      const result = await billingService.recordPayment({
        invoiceId: req.body?.invoiceId,
        learnerId: req.body?.learnerId || null,
        method: req.body?.method,
        amountInr: req.body?.amountInr,
        reference: req.body?.reference,
        notes: req.body?.notes,
        idempotencyKey: req.headers['idempotency-key'] || req.body?.idempotencyKey,
        actor: req.user,
        allowCash: true,
      });
      res.json(result.idempotentReplay ? 200 : 201, result);
    }
  );

  // Refunds — ADMIN only
  registerPair(
    'post',
    '/payments/:paymentId/refund',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const result = await billingService.refundPayment(req.params.paymentId, {
        reason: req.body?.reason,
        actor: req.user,
      });
      res.json(200, result);
    }
  );

  // --- Instructor Payouts ---
  registerPair(
    'post',
    '/billing/payouts',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const payout = await billingService.createInstructorPayout(req.body || {}, req.user);
      res.json(201, { payout });
    }
  );

  registerPair(
    'get',
    '/billing/payouts',
    ...baseGuards,
    authorize(ROLES.ADMIN, ROLES.INSTRUCTOR),
    async (req, res) => {
      if (req.user.role === ROLES.INSTRUCTOR && req.query.instructorId && req.query.instructorId !== req.user.userId) {
        throw new ForbiddenError('Instructors can only view their own payouts', 'FORBIDDEN');
      }
      const instructorId = req.user.role === ROLES.INSTRUCTOR ? req.user.userId : req.query.instructorId || null;
      const payouts = await billingService.listPayouts({
        instructorId,
        status: req.query.status || null,
      });
      res.json(200, { payouts });
    }
  );

  registerPair(
    'post',
    '/billing/payouts/:payoutId/approve',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const payout = await billingService.approvePayout(req.params.payoutId, req.user);
      res.json(200, { payout });
    }
  );

  registerPair(
    'post',
    '/billing/payouts/:payoutId/pay',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const payout = await billingService.markPayoutPaid(req.params.payoutId, {
        paymentMethod: req.body?.paymentMethod,
        paymentRef: req.body?.paymentRef,
        actor: req.user,
      });
      res.json(200, { payout });
    }
  );

  // --- Owner Revenue & Dues Report (ADMIN only) ---
  registerPair(
    'get',
    '/billing/reports/revenue',
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const report = await billingService.getRevenueReport({
        from: req.query.from || null,
        to: req.query.to || null,
      });
      res.json(200, report);
    }
  );

  // Catch-all so ANY unknown subpath under /payments/* or /billing/* returns 403 for CHILD
  const catchAll = [
    ...baseGuards,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      res.json(404, { error: { code: 'ROUTE_NOT_FOUND', message: `Route not found: ${req.method} ${req.path}` } });
    },
  ];
  router.all('/payments/*', ...catchAll);
  router.all('/billing/*', ...catchAll);
  router.all('/api/v1/payments/*', ...catchAll);
  router.all('/api/v1/billing/*', ...catchAll);
}

module.exports = { registerBillingRoutes };
