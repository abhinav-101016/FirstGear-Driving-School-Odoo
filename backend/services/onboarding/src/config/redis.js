import Redis from 'ioredis';
import { env } from './env.js';

let redisClient = null;
let redisReady = false;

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
      // Graceful degradation: never crash core onboarding operations if Redis drops
      console.warn('[Redis] Unavailable (events buffered in outbox):', err.message);
    });

    redisClient.connect().catch(() => {
      redisReady = false;
    });
  }
  return redisClient;
}

export async function publishToRedis(eventType, payload) {
  const client = getRedisClient();
  if (!client || !redisReady) {
    return false;
  }
  try {
    const channel = `${env.EVENT_CHANNEL_PREFIX}.${eventType}`;
    await client.publish(channel, JSON.stringify(payload));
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
  if (redisClient) {
    await redisClient.quit().catch(() => {});
    redisClient = null;
    redisReady = false;
  }
}
