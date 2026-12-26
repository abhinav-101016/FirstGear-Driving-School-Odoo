'use strict';

const { EVENT_TYPES } = require('../../events/eventBus');
const { ROLES } = require('../auth/constants');

function createNotificationsModule({ eventBus }) {
  const queue = [];
  let shouldFail = false;

  const NOTIFICATION_EVENTS = [
    EVENT_TYPES.STAFF_CREDENTIALS_CREATED,
    EVENT_TYPES.INSTRUCTOR_CREDENTIALS_CREATED,
    EVENT_TYPES.PASSWORD_RESET_REQUESTED,
    EVENT_TYPES.ACCOUNT_LOCKED,
  ];

  function registerEventListeners() {
    for (const eventType of NOTIFICATION_EVENTS) {
      eventBus.subscribe(
        eventType,
        async (event) => {
          if (shouldFail) {
            throw new Error('Simulated SMS/Email provider outage');
          }
          queue.push({
            id: event.eventId,
            type: event.eventType,
            userId: event.payload.userId || null,
            toEmail: event.payload.email || null,
            toPhone: event.payload.phone || null,
            payload: event.payload,
            status: 'SENT',
            createdAt: event.timestamp,
          });
        },
        { name: `notifications:${eventType}` }
      );
    }
  }

  function setSimulatedFailure(flag) {
    shouldFail = Boolean(flag);
  }

  function getQueue() {
    return [...queue];
  }

  function registerRoutes(router, { gateway }) {
    const { authenticate, requirePasswordChanged, authorize } = gateway;

    router.get(
      '/api/v1/notifications',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN),
      async (req, res) => {
        res.json(200, { notifications: getQueue() });
      }
    );

    router.get(
      '/api/v1/notifications/me',
      authenticate,
      requirePasswordChanged,
      async (req, res) => {
        const mine = queue
          .filter((n) => n.userId === req.user.userId)
          .map(({ payload, ...rest }) => rest);
        res.json(200, { notifications: mine });
      }
    );
  }

  return {
    registerEventListeners,
    registerRoutes,
    getQueue,
    setSimulatedFailure,
  };
}

module.exports = { createNotificationsModule };
