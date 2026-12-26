'use strict';

const { createApp } = require('./app');
const { EventBus, RedisEventBusAdapter, QUEUE_NAMES } = require('./events/eventBus');

function createEventBusFromEnv() {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    return new EventBus({ maxRetries: 2, retryDelayMs: 5, logger: console });
  }
  try {
    const IORedis = require('ioredis');
    const { Queue, Worker } = require('bullmq');
    const redis = new IORedis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
    const queues = new Map();
    for (const qName of [QUEUE_NAMES.AUDIT, QUEUE_NAMES.NOTIFICATIONS]) {
      queues.set(qName, new Queue(qName, { connection: redis }));
    }
    const adapter = new RedisEventBusAdapter({
      queues,
      createWorker: (queueName, processor) => new Worker(queueName, processor, { connection: redis, concurrency: 5 }),
      logger: console,
    });
    adapter.startConsumer();
    console.log(`[Auth] Connected to Redis/BullMQ fan-out queues (consuming ${QUEUE_NAMES.AUTH})`);
    return adapter;
  } catch (err) {
    console.warn(`[Auth] Redis/BullMQ unavailable (${err.message}); falling back to in-memory EventBus.`);
    return new EventBus({ maxRetries: 2, retryDelayMs: 5, logger: console });
  }
}

async function main() {
  const eventBus = createEventBusFromEnv();
  const app = createApp({ eventBus });

  // Optional dev bootstrap admin from environment variables
  if (process.env.SEED_ADMIN_EMAIL && process.env.SEED_ADMIN_PASSWORD) {
    await app.authService.seedAdmin({
      email: process.env.SEED_ADMIN_EMAIL,
      phone: process.env.SEED_ADMIN_PHONE || '+919800000001',
      fullName: process.env.SEED_ADMIN_NAME || 'FirstGear Owner',
      password: process.env.SEED_ADMIN_PASSWORD,
    });
  }

  app.server.listen(app.config.port, () => {
    console.log(`FirstGear Auth & RBAC gateway listening on http://localhost:${app.config.port}`);
  });
}

if (require.main === module) {
  main().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = { main, createEventBusFromEnv };
