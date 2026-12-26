'use strict';

const crypto = require('node:crypto');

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

  // Inbound cross-module events
  EXTRA_LESSON_BOOKED: 'EXTRA_LESSON_BOOKED',
});

module.exports = { EventBus, EVENT_TYPES };
