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
          const event = job.data || {};
          const rawPayload = event.payload || event.data || {};
          const payload = {
            ...rawPayload,
            ...(event.meta ? { meta: event.meta } : {}),
          };
          // Never persist credentials or reset tokens in immutable audit logs
          delete payload.temporaryPassword;
          delete payload.resetToken;
          delete payload.password;

          const eventType = event.eventType || job.name;
          const isAuthEvent =
            !event.source &&
            /^(LOGIN_|ACCOUNT_|LOGOUT|REFRESH_TOKEN_|PASSWORD_|STAFF_|INSTRUCTOR_CREDENTIALS_|LEARNER_SELF_|PARENT_CHILD_|USER_STATUS_|ACCESS_DENIED)/.test(
              eventType || ''
            );

          await ingestEvent({
            eventId: event.eventId || job.id,
            eventType,
            source: event.source || (isAuthEvent ? 'auth-service' : 'unknown'),
            aggregateType: event.aggregateType || (isAuthEvent ? 'user' : undefined),
            aggregateId: event.aggregateId || rawPayload.userId || rawPayload.targetUserId,
            actorId: event.actorId || event.meta?.actorId || rawPayload.userId,
            actorRole: event.actorRole || rawPayload.role,
            occurredAt: event.occurredAt || event.timestamp,
            payload,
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
