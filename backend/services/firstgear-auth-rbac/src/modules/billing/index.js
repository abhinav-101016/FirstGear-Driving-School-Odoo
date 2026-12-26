'use strict';

const { ROLES } = require('../auth/constants');
const { ForbiddenError } = require('../../utils/errors');

function createBillingModule() {
  function registerRoutes(router, { gateway }) {
    const {
      authenticate,
      requirePasswordChanged,
      blockChildBillingRoutes,
      authorize,
      requirePaymentAccess,
    } = gateway;

    // Protect BOTH /api/v1/{payments,billing}/* and top-level /{payments,billing}/* aliases
    const registerPaymentRoutePair = (method, subPath, ...handlers) => {
      router[method](`/api/v1${subPath}`, ...handlers);
      router[method](subPath, ...handlers);
    };

    registerPaymentRoutePair(
      'get',
      '/payments/learners/:learnerId',
      authenticate,
      requirePasswordChanged,
      blockChildBillingRoutes,
      requirePaymentAccess({ paramName: 'learnerId' }),
      async (req, res) => {
        res.json(200, { learnerId: req.params.learnerId, payments: [], balanceDueInr: 0 });
      }
    );

    registerPaymentRoutePair(
      'post',
      '/payments/learners/:learnerId',
      authenticate,
      requirePasswordChanged,
      blockChildBillingRoutes,
      requirePaymentAccess({ paramName: 'learnerId' }),
      async (req, res) => {
        res.json(201, {
          learnerId: req.params.learnerId,
          amountInr: req.body?.amountInr || 0,
          method: req.body?.method || 'UPI',
          status: 'RECORDED',
        });
      }
    );

    registerPaymentRoutePair(
      'post',
      '/payments/offline',
      authenticate,
      requirePasswordChanged,
      blockChildBillingRoutes,
      authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
      async (req, res) => {
        res.json(201, { recordedBy: req.user.userId, status: 'OFFLINE_PAYMENT_RECORDED' });
      }
    );

    registerPaymentRoutePair(
      'get',
      '/billing/learners/:learnerId/invoices',
      authenticate,
      requirePasswordChanged,
      blockChildBillingRoutes,
      requirePaymentAccess({ paramName: 'learnerId' }),
      async (req, res) => {
        res.json(200, { learnerId: req.params.learnerId, invoices: [] });
      }
    );

    registerPaymentRoutePair(
      'get',
      '/billing/payouts',
      authenticate,
      requirePasswordChanged,
      blockChildBillingRoutes,
      authorize(ROLES.ADMIN, ROLES.INSTRUCTOR),
      async (req, res) => {
        if (req.user.role === ROLES.INSTRUCTOR && req.query.instructorId && req.query.instructorId !== req.user.userId) {
          throw new ForbiddenError('Instructors can only view their own payouts', 'FORBIDDEN');
        }
        res.json(200, { payouts: [], scope: req.user.role === ROLES.ADMIN ? 'ALL' : req.user.userId });
      }
    );

    // Catch-all guard so ANY unknown subpath under /payments/* or /billing/* returns 403 for CHILD
    const childCatchAll = [
      authenticate,
      requirePasswordChanged,
      blockChildBillingRoutes,
      authorize(ROLES.ADMIN),
      async (req, res) => {
        res.json(200, { ok: true, path: req.path });
      },
    ];
    router.all('/payments/*', ...childCatchAll);
    router.all('/billing/*', ...childCatchAll);
    router.all('/api/v1/payments/*', ...childCatchAll);
    router.all('/api/v1/billing/*', ...childCatchAll);
  }

  return { registerRoutes };
}

module.exports = { createBillingModule };
