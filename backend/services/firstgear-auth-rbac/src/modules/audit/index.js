'use strict';

const { EVENT_TYPES } = require('../../events/eventBus');
const { ROLES } = require('../auth/constants');

function createAuditModule({ eventBus }) {
  const logs = [];
  let shouldFail = false;

  const AUDITED_EVENTS = Object.values(EVENT_TYPES);

  function registerEventListeners() {
    for (const eventType of AUDITED_EVENTS) {
      eventBus.subscribe(
        eventType,
        async (event) => {
          if (shouldFail) {
            throw new Error('Simulated audit store outage');
          }
          // Never store raw secrets/passwords/tokens in audit trail
          const safePayload = { ...event.payload };
          delete safePayload.temporaryPassword;
          delete safePayload.resetToken;
          delete safePayload.password;

          logs.push({
            id: event.eventId,
            eventType: event.eventType,
            timestamp: event.timestamp,
            payload: safePayload,
            meta: event.meta,
          });
        },
        { name: `audit:${eventType}` }
      );
    }
  }

  function setSimulatedFailure(flag) {
    shouldFail = Boolean(flag);
  }

  function getLogs({ eventType = null } = {}) {
    if (!eventType) return [...logs];
    return logs.filter((entry) => entry.eventType === eventType);
  }

  function registerRoutes(router, { gateway }) {
    const { authenticate, requirePasswordChanged, authorize } = gateway;

    router.get(
      '/api/v1/audit/logs',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN),
      async (req, res) => {
        res.json(200, { logs: getLogs({ eventType: req.query.eventType || null }) });
      }
    );

    router.get(
      '/api/v1/audit/dashboard',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN),
      async (req, res) => {
        res.json(200, {
          metrics: {
            totalAuditEvents: logs.length,
            revenueInr: 0,
            duesInr: 0,
            passRate: 0,
            vehicleReliability: 0,
          },
        });
      }
    );
  }

  return {
    registerEventListeners,
    registerRoutes,
    getLogs,
    setSimulatedFailure,
  };
}

module.exports = { createAuditModule };
