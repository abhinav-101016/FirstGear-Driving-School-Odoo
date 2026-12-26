import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './config/db.js';
import { eventBus } from './events/eventBus.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
  await eventBus.init();
  const app = createApp();

  const server = app.listen(env.port, () => {
    logger.info(`FirstGear Scheduling Service listening on http://localhost:${env.port}`, {
      env: env.nodeEnv,
      schema: env.pgSchema,
      eventBus: eventBus.getStatus(),
      devAuth: env.allowDevAuth,
    });
  });

  const shutdown = async (signal) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await eventBus.close();
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start scheduling service', { error: err.message, stack: err.stack });
  process.exit(1);
});
