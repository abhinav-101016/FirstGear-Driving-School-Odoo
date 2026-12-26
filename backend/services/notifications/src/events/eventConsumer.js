import IORedis from 'ioredis';
import { Worker } from 'bullmq';
import { env } from '../config/env.js';
import { EVENT_QUEUE_NAME } from '../config/constants.js';
import { logger } from '../utils/logger.js';
import { ingestDomainEvent } from '../modules/notifications/notification.service.js';

class NotificationEventConsumer {
  constructor() {
    this.redis = null;
    this.worker = null;
    this.mode = 'http-ingest-only';
  }

  async init() {
    if (!env.eventConsumerEnabled || !env.redisUrl) {
      this.mode = 'http-ingest-only';
      return;
    }

    try {
      this.redis = new IORedis(env.redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: null,
        connectTimeout: 3000,
        retryStrategy: (times) => (times > 2 ? null : times * 500),
      });

      this.redis.on('error', (err) => {
        if (this.mode === 'redis-bullmq') {
          logger.warn('Redis lost on notification consumer', { error: err.message });
          this.mode = 'degraded';
        }
      });

      await this.redis.connect();
      await this.redis.ping();

      this.worker = new Worker(
        EVENT_QUEUE_NAME,
        async (job) => {
          const event = job.data || {};
          await ingestDomainEvent({
            eventId: event.eventId || `notif-${job.id}`,
            eventType: event.eventType || job.name,
            payload: event.payload || event.data || {},
          });
        },
        { connection: this.redis, concurrency: 5 }
      );

      this.worker.on('failed', (job, err) => {
        logger.error('Notification worker job failed', {
          jobId: job?.id,
          name: job?.name,
          error: err.message,
        });
      });

      this.mode = 'redis-bullmq';
      logger.info('Notification BullMQ Worker listening.', { queue: EVENT_QUEUE_NAME });
    } catch (err) {
      logger.warn('Redis unavailable for notification consumer; using HTTP ingest fallback.', {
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
    return { mode: this.mode, queueName: EVENT_QUEUE_NAME };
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

export const eventConsumer = new NotificationEventConsumer();
