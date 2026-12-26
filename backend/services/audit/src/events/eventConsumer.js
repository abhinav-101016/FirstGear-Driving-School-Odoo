import IORedis from 'ioredis';
import { Worker } from 'bullmq';
import { env } from '../config/env.js';
import { EVENT_QUEUE_NAME } from '../config/constants.js';
import { logger } from '../utils/logger.js';
import { ingestEvent } from '../modules/audit/audit.service.js';

class DomainEventConsumer {
  constructor() {
    this.redis = null;
    this.worker = null;
    this.mode = 'http-ingest-only';
  }

  async init() {
    if (!env.eventConsumerEnabled || !env.redisUrl) {
      this.mode = 'http-ingest-only';
      logger.info('EventConsumer running in HTTP-ingest mode (Redis not configured).');
      return;
    }

    try {
      this.redis = new IORedis(env.redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: null, // Required by BullMQ Worker
        connectTimeout: 3000,
        retryStrategy: (times) => (times > 2 ? null : times * 500),
      });

      this.redis.on('error', (err) => {
        if (this.mode === 'redis-bullmq') {
          logger.warn('Redis lost on audit consumer; degrading gracefully', { error: err.message });
          this.mode = 'degraded';
        }
      });

      await this.redis.connect();
      await this.redis.ping();

      this.worker = new Worker(
        EVENT_QUEUE_NAME,
        async (job) => {
          const event = job.data;
          await ingestEvent({
            eventId: event.eventId || job.id,
            eventType: event.eventType || job.name,
            source: event.source || 'unknown',
            aggregateType: event.aggregateType,
            aggregateId: event.aggregateId,
            actorId: event.actorId,
            actorRole: event.actorRole,
            occurredAt: event.occurredAt,
            payload: event.payload || {},
          });
        },
        { connection: this.redis, concurrency: 5 }
      );

      this.worker.on('failed', (job, err) => {
        logger.error('Audit worker job failed', { jobId: job?.id, error: err.message });
      });

      this.mode = 'redis-bullmq';
      logger.info('Audit BullMQ Worker consuming domain events.', { queue: EVENT_QUEUE_NAME });
    } catch (err) {
      logger.warn('Redis unavailable for Audit Worker; continuing in HTTP-ingest mode.', {
        error: err.message,
      });
      this.mode = 'http-ingest-only';
      if (this.redis) {
        this.redis.disconnect();
        this.redis = null;
      }
      this.worker = null;
    }
  }

  getStatus() {
    return {
      mode: this.mode,
      queueName: EVENT_QUEUE_NAME,
    };
  }

  async close() {
    if (this.worker) {
      await this.worker.close().catch(() => {});
      this.worker = null;
    }
    if (this.redis) {
      await this.redis.quit().catch(() => this.redis.disconnect());
      this.redis = null;
    }
  }
}

export const eventConsumer = new DomainEventConsumer();
