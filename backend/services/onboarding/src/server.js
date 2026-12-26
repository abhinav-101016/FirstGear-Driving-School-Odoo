import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool, checkDbHealth } from './config/db.js';
import { closeRedis, getRedisClient } from './config/redis.js';
import { flushPendingOutbox } from './events/eventBus.js';

const app = createApp();

// Optional periodic outbox flusher so queued events drain automatically once Redis returns
let outboxTimer = null;

async function start() {
  const db = await checkDbHealth();
  if (db.status === 'up') {
    console.log(`[Onboarding] PostgreSQL connected (schema: ${db.schema})`);
  } else {
    console.warn(`[Onboarding] PostgreSQL not reachable at boot: ${db.error}`);
  }

  if (env.REDIS_ENABLED) {
    getRedisClient();
    outboxTimer = setInterval(() => {
      flushPendingOutbox(25).catch(() => {});
    }, 15_000);
    outboxTimer.unref();
  }

  const server = app.listen(env.PORT, () => {
    console.log(`[Onboarding] Service listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async (signal) => {
    console.log(`[Onboarding] ${signal} received, shutting down gracefully...`);
    if (outboxTimer) clearInterval(outboxTimer);
    server.close(async () => {
      await closeRedis();
      await pool.end().catch(() => {});
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
