import Redis from 'ioredis';
import { env } from './env.js';

const CONSUMER_QUEUES = {
  audit: 'firstgear-audit-events',
  notifications: 'firstgear-notification-events',
  auth: 'firstgear-auth-events',
};

let redisClient = null;
let redisReady = false;
let bullQueues = null;

function targetQueuesFor(eventType) {
  const targets = [CONSUMER_QUEUES.audit, CONSUMER_QUEUES.notifications];
  if (eventType === 'instructor.passed' || eventType === 'INSTRUCTOR_PASSED') {
    targets.push(CONSUMER_QUEUES.auth);
  }
  return targets;
}

export function getRedisClient() {
  if (!env.REDIS_ENABLED) {
    return null;
  }
  if (!redisClient) {
    redisClient = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      retryStrategy: (times) => (times > 5 ? null : Math.min(times * 500, 3000)),
    });

    redisClient.on('ready', () => {
      redisReady = true;
      console.log('[Redis] Connected for event publishing');
    });

    redisClient.on('error', (err) => {
      redisReady = false;
      console.warn('[Redis] Unavailable (events buffered in outbox):', err.message);
    });

    redisClient.connect().catch(() => {
      redisReady = false;
    });
  }
  return redisClient;
}

async function getBullQueues() {
  if (bullQueues) return bullQueues;
  const client = getRedisClient();
  if (!client || !redisReady) return null;
  try {
    // Dynamic import so onboarding still runs if bullmq isn't installed yet
    const { Queue } = await import('bullmq');
    bullQueues = new Map();
    const defaultJobOptions = {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2000 },
      removeOnComplete: 500,
      removeOnFail: 1000,
    };
    for (const queueName of Object.values(CONSUMER_QUEUES)) {
      bullQueues.set(queueName, new Queue(queueName, { connection: client, defaultJobOptions }));
    }
    return bullQueues;
  } catch {
    return null;
  }
}

export async function publishToRedis(eventType, envelope) {
  const client = getRedisClient();
  if (!client || !redisReady) {
    return false;
  }

  // Normalize Onboarding's { data } shape to canonical { payload } while preserving all fields
  const normalized = {
    ...envelope,
    eventType: envelope?.eventType || eventType,
    source: envelope?.source || 'onboarding-service',
    occurredAt: envelope?.occurredAt || new Date().toISOString(),
    payload: envelope?.payload || envelope?.data || {},
  };

  try {
    const queues = await getBullQueues();
    if (queues) {
      const targets = targetQueuesFor(normalized.eventType);
      await Promise.all(
        targets.map((queueName) =>
          queues.get(queueName)?.add(normalized.eventType, normalized, {
            jobId: `${normalized.eventId || Date.now()}:${queueName}`,
          })
        )
      );
      return true;
    }

    // Fallback to raw Redis Pub/Sub if bullmq package is not installed
    const channel = `${env.EVENT_CHANNEL_PREFIX}.${eventType}`;
    await client.publish(channel, JSON.stringify(normalized));
    return true;
  } catch (err) {
    console.warn(`[Redis] Publish failed for ${eventType}:`, err.message);
    return false;
  }
}

export function getRedisStatus() {
  if (!env.REDIS_ENABLED) return 'disabled';
  return redisReady ? 'up' : 'down';
}

export async function closeRedis() {
  if (bullQueues) {
    for (const q of bullQueues.values()) {
      await q.close().catch(() => {});
    }
    bullQueues = null;
  }
  if (redisClient) {
    await redisClient.quit().catch(() => {});
    redisClient = null;
    redisReady = false;
  }
}
