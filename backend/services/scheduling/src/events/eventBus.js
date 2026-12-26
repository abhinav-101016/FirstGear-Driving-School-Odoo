import { EventEmitter } from 'node:events';
import IORedis from 'ioredis';
import { Queue } from 'bullmq';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { logger } from '../utils/logger.js';

const QUEUE_NAME = 'firstgear-domain-events';

class ResilientEventBus extends EventEmitter {
  constructor() {
    super();
    this.redis = null;
    this.queue = null;
    this.mode = 'in-memory';
    this.relayTimer = null;
  }

  /**
   * Initialize Redis + BullMQ connection.
   * Graceful degradation: if Redis is down or omitted, scheduling continues using outbox + in-memory emitter.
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

      this.queue = new Queue(QUEUE_NAME, {
        connection: this.redis,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 500,
          removeOnFail: 1000,
        },
      });

      this.mode = 'redis-bullmq';
      logger.info('EventBus connected to Redis/BullMQ queue.', { queue: QUEUE_NAME });
    } catch (err) {
      logger.warn('Redis unavailable at startup; continuing in graceful outbox/in-memory mode.', {
        error: err.message,
      });
      this.mode = 'degraded-outbox';
      if (this.redis) {
        this.redis.disconnect();
        this.redis = null;
      }
      this.queue = null;
    }

    this.startOutboxRelay();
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
      if (this.mode === 'redis-bullmq' && this.queue) {
        await this.queue.add(eventType, envelope);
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

  /**
   * Poll scheduling.outbox_events periodically to flush PENDING events to Redis/BullMQ.
   */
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
    if (this.mode !== 'redis-bullmq' || !this.queue) return 0;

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
        await this.queue.add(row.event_type, {
          eventId: row.id,
          eventType: row.event_type,
          aggregateType: row.aggregate_type,
          aggregateId: row.aggregate_id,
          payload: row.payload,
          source: 'scheduling-service',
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
      queueName: QUEUE_NAME,
    };
  }

  async close() {
    if (this.relayTimer) {
      clearInterval(this.relayTimer);
      this.relayTimer = null;
    }
    if (this.queue) {
      await this.queue.close().catch(() => {});
      this.queue = null;
    }
    if (this.redis) {
      await this.redis.quit().catch(() => this.redis.disconnect());
      this.redis = null;
    }
  }
}

export const eventBus = new ResilientEventBus();
