'use strict';

const crypto = require('node:crypto');

const QUEUE_NAMES = Object.freeze({
  AUDIT: 'firstgear-audit-events',
  NOTIFICATIONS: 'firstgear-notification-events',
  AUTH: 'firstgear-auth-events',
  BILLING: 'firstgear-billing-events',
});

function sanitizeForAudit(payload = {}) {
  const safe = { ...payload };
  delete safe.temporaryPassword;
  delete safe.resetToken;
  delete safe.password;
  return safe;
}

/**
 * Normalizes Auth events into the canonical envelope expected by Audit & Notifications.
 */
function toCanonicalEnvelope(event) {
  const payload = event.payload || event.data || {};
  return {
    eventId: event.eventId || crypto.randomUUID(),
    eventType: event.eventType,
    source: event.source || 'auth-service',
    aggregateType: event.aggregateType || 'user',
    aggregateId: event.aggregateId || payload.userId || payload.targetUserId || null,
    actorId: event.actorId || event.meta?.actorId || payload.userId || null,
    actorRole: event.actorRole || payload.role || null,
    occurredAt: event.occurredAt || event.timestamp || new Date().toISOString(),
    timestamp: event.timestamp || event.occurredAt || new Date().toISOString(),
    payload,
    meta: event.meta || {},
  };
}

/**
 * Async event bus mirroring Redis/BullMQ producer & consumer semantics:
 * - Isolated per-subscriber retries with configurable maxAttempts
 * - Dead-letter queue (DLQ) for exhausted handlers
 * - Failures in async side-effect consumers (Audit, Notifications) NEVER break producers
 * - Supports synchronous `publishAndWait` for tests & `publish` for async side effects
 */
class EventBus {
  constructor({ maxRetries = 2, retryDelayMs = 5, logger = null } = {}) {
    this.handlers = new Map();
    this.deadLetters = [];
    this.maxRetries = maxRetries;
    this.retryDelayMs = retryDelayMs;
    this.logger = logger;
    this.pending = new Set();
  }

  subscribe(eventType, handler, { name = handler.name || 'anonymous' } = {}) {
    if (!this.handlers.has(eventType)) {
      this.handlers.set(eventType, []);
    }
    this.handlers.get(eventType).push({ name, handler });
    return () => this.unsubscribe(eventType, handler);
  }

  unsubscribe(eventType, handler) {
    const list = this.handlers.get(eventType);
    if (!list) return;
    this.handlers.set(
      eventType,
      list.filter((entry) => entry.handler !== handler)
    );
  }

  buildEnvelope(eventType, payload, options = {}) {
    return {
      eventId: options.eventId || crypto.randomUUID(),
      eventType,
      timestamp: new Date().toISOString(),
      payload,
      meta: options.meta || {},
    };
  }

  async _invokeWithRetry(entry, event) {
    let attempt = 0;
    let lastError = null;

    while (attempt <= this.maxRetries) {
      try {
        attempt += 1;
        await entry.handler(event);
        return { ok: true, consumer: entry.name, attempts: attempt };
      } catch (err) {
        lastError = err;
        if (attempt <= this.maxRetries && this.retryDelayMs > 0) {
          await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * attempt));
        }
      }
    }

    this.deadLetters.push({
      event,
      consumer: entry.name,
      attempts: attempt,
      error: lastError ? lastError.message : 'Unknown consumer error',
      failedAt: new Date().toISOString(),
    });

    if (this.logger && typeof this.logger.error === 'function') {
      this.logger.error(`[EventBus] DLQ ${event.eventType} -> ${entry.name}: ${lastError?.message}`);
    }

    return { ok: false, consumer: entry.name, attempts: attempt, error: lastError };
  }

  publish(eventType, payload, options = {}) {
    const event = this.buildEnvelope(eventType, payload, options);
    const list = this.handlers.get(eventType) || [];

    if (list.length > 0) {
      const work = Promise.all(list.map((entry) => this._invokeWithRetry(entry, event))).finally(() => {
        this.pending.delete(work);
      });
      this.pending.add(work);
    }

    return event;
  }

  async publishAndWait(eventType, payload, options = {}) {
    const event = this.buildEnvelope(eventType, payload, options);
    const list = this.handlers.get(eventType) || [];
    const results = await Promise.all(list.map((entry) => this._invokeWithRetry(entry, event)));
    return { event, results };
  }

  async flush() {
    while (this.pending.size > 0) {
      await Promise.all([...this.pending]);
    }
  }
}

/**
 * Production Redis/BullMQ adapter using per-consumer queues (zero job stealing):
 * - Outbound Auth events fan out to `firstgear-audit-events` (secrets stripped)
 *   and `firstgear-notification-events` (full credentials for Email/SMS delivery).
 * - Inbound `firstgear-auth-events` worker dispatches `INSTRUCTOR_PASSED` / `instructor.passed`
 *   to local subscribers (e.g. AuthService.handleInstructorPassed).
 * - Accepts injected `{ queues, createWorker }` for testing without live Redis.
 */
class RedisEventBusAdapter extends EventBus {
  constructor({ queues = null, createWorker = null, ...opts } = {}) {
    super(opts);
    this.queues = queues || new Map();
    this.createWorker = createWorker;
    this.worker = null;
  }

  static _getQueue(queues, name) {
    return queues instanceof Map ? queues.get(name) : queues[name];
  }

  startConsumer() {
    if (!this.createWorker || this.worker) return null;
    this.worker = this.createWorker(QUEUE_NAMES.AUTH, async (job) => {
      const data = job?.data || {};
      const eventType = data.eventType || job?.name;
      const canonical = toCanonicalEnvelope({ ...data, eventType });
      const normalizedType =
        eventType === 'instructor.passed' ? EVENT_TYPES.INSTRUCTOR_PASSED : eventType;

      const list = [
        ...(this.handlers.get(normalizedType) || []),
        ...(normalizedType !== eventType ? this.handlers.get(eventType) || [] : []),
      ];

      await Promise.all(list.map((entry) => this._invokeWithRetry(entry, canonical)));
    });
    return this.worker;
  }

  _enqueueFanOut(event) {
    const canonical = toCanonicalEnvelope(event);
    const auditEvent = {
      ...canonical,
      payload: sanitizeForAudit({
        ...canonical.payload,
        ...(canonical.meta && Object.keys(canonical.meta).length ? { meta: canonical.meta } : {}),
      }),
    };

    const jobOpts = (queueName) => ({
      jobId: `${canonical.eventId}:${queueName}`,
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    });

    const auditQueue = RedisEventBusAdapter._getQueue(this.queues, QUEUE_NAMES.AUDIT);
    const notifQueue = RedisEventBusAdapter._getQueue(this.queues, QUEUE_NAMES.NOTIFICATIONS);

    const tasks = [];
    if (auditQueue) {
      tasks.push(auditQueue.add(canonical.eventType, auditEvent, jobOpts(QUEUE_NAMES.AUDIT)));
    }
    if (notifQueue) {
      tasks.push(notifQueue.add(canonical.eventType, canonical, jobOpts(QUEUE_NAMES.NOTIFICATIONS)));
    }
    return tasks;
  }

  publish(eventType, payload, options = {}) {
    const event = super.publish(eventType, payload, options);
    const tasks = this._enqueueFanOut(event);
    if (tasks.length > 0) {
      const work = Promise.all(
        tasks.map((t) =>
          Promise.resolve(t).catch((err) => {
            if (this.logger && typeof this.logger.error === 'function') {
              this.logger.error(`[RedisEventBusAdapter] Enqueue failed for ${eventType}: ${err.message}`);
            }
          })
        )
      ).finally(() => this.pending.delete(work));
      this.pending.add(work);
    }
    return event;
  }

  async close() {
    if (this.worker && typeof this.worker.close === 'function') {
      await this.worker.close().catch(() => {});
      this.worker = null;
    }
  }
}

const EVENT_TYPES = Object.freeze({
  // Auth & RBAC
  LOGIN_SUCCESS: 'LOGIN_SUCCESS',
  LOGIN_FAILED: 'LOGIN_FAILED',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  LOGOUT: 'LOGOUT',
  LOGOUT_ALL: 'LOGOUT_ALL',
  REFRESH_TOKEN_REUSE_DETECTED: 'REFRESH_TOKEN_REUSE_DETECTED',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_RESET_REQUESTED: 'PASSWORD_RESET_REQUESTED',
  PASSWORD_RESET_COMPLETED: 'PASSWORD_RESET_COMPLETED',
  STAFF_CREDENTIALS_CREATED: 'STAFF_CREDENTIALS_CREATED',
  INSTRUCTOR_CREDENTIALS_CREATED: 'INSTRUCTOR_CREDENTIALS_CREATED',
  LEARNER_SELF_REGISTERED: 'LEARNER_SELF_REGISTERED',
  PARENT_CHILD_REGISTERED: 'PARENT_CHILD_REGISTERED',
  PARENT_CHILD_LINKED: 'PARENT_CHILD_LINKED',
  USER_STATUS_CHANGED: 'USER_STATUS_CHANGED',
  ACCESS_DENIED: 'ACCESS_DENIED',

  // Cross-module triggers (canonical + dot-case aliases)
  INSTRUCTOR_PASSED: 'INSTRUCTOR_PASSED',
  INSTRUCTOR_PROFILE_COMPLETED: 'INSTRUCTOR_PROFILE_COMPLETED',
});

module.exports = {
  EventBus,
  RedisEventBusAdapter,
  EVENT_TYPES,
  QUEUE_NAMES,
  toCanonicalEnvelope,
  sanitizeForAudit,
};
