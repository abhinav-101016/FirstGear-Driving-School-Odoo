'use strict';

const crypto = require('node:crypto');

/**
 * Async event bus mirroring Redis/BullMQ producer & consumer semantics:
 * - Isolated per-subscriber retries with configurable maxAttempts
 * - Dead-letter queue (DLQ) for exhausted handlers
 * - Failures in async side-effect consumers (Audit, Notifications) NEVER break producers
 * - Supports synchronous `emitAndWait` for critical tests & `publish` for fire-and-forget async side effects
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

  /**
   * Fire-and-forget publish (matches Redis/BullMQ enqueue):
   * Producer returns immediately with the event envelope; consumer errors are retried & DLQ'd.
   */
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

  /**
   * Publish and await all consumers (useful in tests or for direct event replay like INSTRUCTOR_PASSED).
   * Still isolates failures into DLQ so one failing consumer never rejects the producer.
   */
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
 * Adapter stub showing how Redis/BullMQ plugs into the exact same contract in production.
 */
class RedisEventBusAdapter {
  constructor({ queue, pubSub }) {
    this.queue = queue;
    this.pubSub = pubSub;
  }

  publish(eventType, payload, options = {}) {
    const event = {
      eventId: options.eventId || crypto.randomUUID(),
      eventType,
      timestamp: new Date().toISOString(),
      payload,
      meta: options.meta || {},
    };
    this.queue.add(eventType, event, {
      jobId: event.eventId,
      attempts: options.attempts || 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: 1000,
      removeOnFail: false,
    });
    return event;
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

  // Cross-module triggers
  INSTRUCTOR_PASSED: 'INSTRUCTOR_PASSED',
  INSTRUCTOR_PROFILE_COMPLETED: 'INSTRUCTOR_PROFILE_COMPLETED',
});

module.exports = { EventBus, RedisEventBusAdapter, EVENT_TYPES };
