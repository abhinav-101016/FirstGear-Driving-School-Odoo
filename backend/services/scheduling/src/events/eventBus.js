import { EventEmitter } from 'node:events';
import IORedis from 'ioredis';
import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { logger } from '../utils/logger.js';

const CONSUMER_QUEUES = {
  audit: 'firstgear-audit-events',
  notifications: 'firstgear-notification-events',
  billing: 'firstgear-billing-events',
};

function targetQueuesFor(eventType, payload = {}) {
  const targets = [CONSUMER_QUEUES.audit, CONSUMER_QUEUES.notifications];
  if (
    eventType === 'EXTRA_LESSON_BOOKED' ||
    (eventType === 'scheduling.slot.booked' && payload.slotType === 'EXTRA')
  ) {
    targets.push(CONSUMER_QUEUES.billing);
  }
  return targets;
}

class ResilientEventBus extends EventEmitter {
  constructor() {
    super();
    this.redis = null;
    this.queues = new Map();
    this.mode = 'in-memory';
    this.relayTimer = null;
  }

  /**
   * Initialize Redis + BullMQ fan-out queues (one queue per consumer service so jobs are never stolen).
   */
  async init() {
    if (!env.eventBusEnabled || !env.redisUrl) {
      this.mode = 'in-memory';
      logger.info('EventBus running in resilient in-memory mode (Redis disabled or not configured).');
      return;
    }

    try {
      this.redis = new IORedis(env.redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        connectTimeout: 3000,
        retryStrategy: (times) => (times > 2 ? null : times * 500),
      });

      this.redis.on('error', (err) => {
        if (this.mode === 'redis-bullmq') {
          logger.warn('Redis connection lost; degrading EventBus to transactional outbox fallback', {
            error: err.message,
          });
          this.mode = 'degraded-outbox';
        }
      });

      await this.redis.connect();
      await this.redis.ping();

      const defaultJobOptions = {
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 1000,
      };

      for (const queueName of Object.values(CONSUMER_QUEUES)) {
        this.queues.set(queueName, new Queue(queueName, { connection: this.redis, defaultJobOptions }));
      }

      this.mode = 'redis-bullmq';
      logger.info('EventBus connected to Redis/BullMQ fan-out queues.', {
        queues: Object.values(CONSUMER_QUEUES),
      });
    } catch (err) {
      logger.warn('Redis unavailable at startup; continuing in graceful outbox/in-memory mode.', {
        error: err.message,
      });
      this.mode = 'degraded-outbox';
      if (this.redis) {
        this.redis.disconnect();
        this.redis = null;
      }
      this.queues.clear();
    }

    this.startOutboxRelay();
  }

  async _enqueueFanOut(envelope) {
    const targets = targetQueuesFor(envelope.eventType, envelope.payload);
    await Promise.all(
      targets.map((queueName) => {
        const q = this.queues.get(queueName);
        if (!q) return null;
        return q.add(envelope.eventType, envelope, { jobId: `${envelope.eventId}:${queueName}` });
      })
    );
  }

  /**
   * Publish an event immediately (best-effort) without ever throwing into the request path.
   */
  async publish(eventType, payload, meta = {}) {
    const envelope = {
      eventId: meta.eventId || `${eventType}-${Date.now()}`,
      eventType,
      source: 'scheduling-service',
      occurredAt: new Date().toISOString(),
      payload,
    };

    try {
      if (this.mode === 'redis-bullmq' && this.queues.size > 0) {
        await this._enqueueFanOut(envelope);
      } else {
        this.emit(eventType, envelope);
      }
      return { published: true, mode: this.mode };
    } catch (err) {
      logger.warn('Event publish failed; event remains safely persisted in outbox', {
        eventType,
        error: err.message,
      });
      this.emit(eventType, envelope);
      return { published: false, mode: this.mode, error: err.message };
    }
  }

  startOutboxRelay() {
    if (this.relayTimer || env.outboxPollIntervalMs <= 0) return;

    this.relayTimer = setInterval(() => {
      this.flushOutboxBatch().catch((err) => {
        logger.debug('Outbox relay tick skipped', { error: err.message });
      });
    }, env.outboxPollIntervalMs);
    this.relayTimer.unref?.();
  }

  async flushOutboxBatch(limit = 25) {
    if (this.mode !== 'redis-bullmq' || this.queues.size === 0) return 0;

    const { rows } = await pool.query(
      `
      SELECT id, event_type, aggregate_type, aggregate_id, payload, attempts
      FROM scheduling.outbox_events
      WHERE status = 'PENDING' AND attempts < 10
      ORDER BY created_at ASC
      LIMIT $1
      `,
      [limit]
    );

    let flushed = 0;
    for (const row of rows) {
      try {
        await this._enqueueFanOut({
          eventId: row.id,
          eventType: row.event_type,
          aggregateType: row.aggregate_type,
          aggregateId: row.aggregate_id,
          payload: row.payload,
          source: 'scheduling-service',
          occurredAt: new Date().toISOString(),
        });
        await pool.query(
          `UPDATE scheduling.outbox_events SET status = 'PUBLISHED', published_at = NOW(), attempts = attempts + 1 WHERE id = $1`,
          [row.id]
        );
        flushed += 1;
      } catch (err) {
        await pool.query(
          `UPDATE scheduling.outbox_events SET attempts = attempts + 1, last_error = $2 WHERE id = $1`,
          [row.id, err.message]
        );
      }
    }
    return flushed;
  }

  getStatus() {
    return {
      mode: this.mode,
      redisConfigured: Boolean(env.redisUrl),
      queues: Object.values(CONSUMER_QUEUES),
    };
  }

  async close() {
    if (this.relayTimer) {
      clearInterval(this.relayTimer);
      this.relayTimer = null;
    }
    for (const q of this.queues.values()) {
      await q.close().catch(() => {});
    }
    this.queues.clear();
    if (this.redis) {
      await this.redis.quit().catch(() => this.redis.disconnect());
      this.redis = null;
    }
  }
}

export const eventBus = new ResilientEventBus();
