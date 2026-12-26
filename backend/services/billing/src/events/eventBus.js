'use strict';

const crypto = require('node:crypto');

const QUEUE_NAMES = Object.freeze({
  AUDIT: 'firstgear-audit-events',
  NOTIFICATIONS: 'firstgear-notification-events',
  BILLING: 'firstgear-billing-events',
});

class EventBus {
  constructor({ maxRetries = 2, retryDelayMs = 5, logger = null } = {}) {
    this.handlers = new Map();
    this.deadLetters = [];
    this.published = [];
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
      error: lastError ? lastError.message : 'Unknown error',
      failedAt: new Date().toISOString(),
    });
    if (this.logger && typeof this.logger.error === 'function') {
      this.logger.error(`[EventBus] DLQ ${event.eventType} -> ${entry.name}: ${lastError?.message}`);
    }
    return { ok: false, consumer: entry.name, attempts: attempt, error: lastError };
  }

  publish(eventType, payload, options = {}) {
    const event = this.buildEnvelope(eventType, payload, options);
    this.published.push(event);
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
    this.published.push(event);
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
 * Production Redis/BullMQ fan-out adapter for Billing:
 * - Outbound billing events fan out to `firstgear-audit-events` and `firstgear-notification-events`.
 * - Inbound `firstgear-billing-events` worker triggers EXTRA lesson billing from Scheduling.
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
    this.worker = this.createWorker(QUEUE_NAMES.BILLING, async (job) => {
      const data = job?.data || {};
      const eventType = data.eventType || job?.name;
      const list = this.handlers.get(eventType) || [];
      await Promise.all(list.map((entry) => this._invokeWithRetry(entry, data)));
    });
    return this.worker;
  }

  publish(eventType, payload, options = {}) {
    const event = super.publish(eventType, payload, options);
    const canonical = {
      eventId: event.eventId,
      eventType: event.eventType,
      source: 'billing-service',
      aggregateType: payload.invoiceId ? 'invoice' : payload.payoutId ? 'payout' : 'billing',
      aggregateId: payload.invoiceId || payload.payoutId || payload.paymentId || payload.packageId || null,
      actorId: event.meta?.actorId || payload.learnerId || payload.instructorId || null,
      occurredAt: event.timestamp,
      payload: {
        ...payload,
        ...(payload.amountPaise !== undefined && payload.amountInr === undefined
          ? { amountInr: Number((payload.amountPaise / 100).toFixed(2)) }
          : {}),
      },
    };

    const targets = [QUEUE_NAMES.AUDIT, QUEUE_NAMES.NOTIFICATIONS];
    const tasks = targets
      .map((name) => {
        const q = RedisEventBusAdapter._getQueue(this.queues, name);
        if (!q) return null;
        return Promise.resolve(
          q.add(canonical.eventType, canonical, {
            jobId: `${canonical.eventId}:${name}`,
            attempts: 5,
            backoff: { type: 'exponential', delay: 1000 },
            removeOnComplete: 500,
            removeOnFail: 1000,
          })
        ).catch((err) => {
          if (this.logger && typeof this.logger.error === 'function') {
            this.logger.error(`[Billing RedisEventBusAdapter] ${name} enqueue failed: ${err.message}`);
          }
        });
      })
      .filter(Boolean);

    if (tasks.length > 0) {
      const work = Promise.all(tasks).finally(() => this.pending.delete(work));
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
  // Outbound Billing events
  PACKAGE_CREATED: 'PACKAGE_CREATED',
  PACKAGE_UPDATED: 'PACKAGE_UPDATED',
  INVOICE_CREATED: 'INVOICE_CREATED',
  INVOICE_VOIDED: 'INVOICE_VOIDED',
  EXTRA_LESSON_CHARGED: 'EXTRA_LESSON_CHARGED',
  PAYMENT_RECORDED: 'PAYMENT_RECORDED',
  PAYMENT_REFUNDED: 'PAYMENT_REFUNDED',
  INVOICE_PAID: 'INVOICE_PAID',
  INSTRUCTOR_PAYOUT_CREATED: 'INSTRUCTOR_PAYOUT_CREATED',
  INSTRUCTOR_PAYOUT_APPROVED: 'INSTRUCTOR_PAYOUT_APPROVED',
  INSTRUCTOR_PAYOUT_PAID: 'INSTRUCTOR_PAYOUT_PAID',
  ACCESS_DENIED: 'ACCESS_DENIED',

  // Inbound cross-module events (supports both Billing name and Scheduling dot-case name)
  EXTRA_LESSON_BOOKED: 'EXTRA_LESSON_BOOKED',
  SCHEDULING_SLOT_BOOKED: 'scheduling.slot.booked',
});

module.exports = { EventBus, RedisEventBusAdapter, EVENT_TYPES, QUEUE_NAMES };
