import { createApp } from './app.js';
import { env } from './config/env.js';
import { pool } from './config/db.js';
import { eventConsumer } from './events/eventConsumer.js';
import { notificationWorker } from './modules/notifications/notifications.worker.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
  await eventConsumer.init();
  notificationWorker.start();

  const app = createApp();
  const server = app.listen(env.port, () => {
    logger.info(`FirstGear Audit & Analytics Service listening on http://localhost:${env.port}`, {
      env: env.nodeEnv,
      schema: env.pgSchema,
      eventConsumer: eventConsumer.getStatus(),
    });
  });

  const shutdown = async (signal) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    notificationWorker.stop();
    server.close(async () => {
      await eventConsumer.close();
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Failed to start audit service', { error: err.message });
  process.exit(1);
});
