import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4006),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://firstgear:firstgear_dev_pass@localhost:5432/firstgear_db',
  pgPoolMax: Number(process.env.PG_POOL_MAX || 15),
  pgSchema: process.env.PG_SCHEMA || 'audit',
  redisUrl: process.env.REDIS_URL || '',
  eventConsumerEnabled: process.env.EVENT_CONSUMER_ENABLED !== 'false',
  notificationWorkerEnabled: process.env.NOTIFICATION_WORKER_ENABLED !== 'false',
  notificationPollIntervalMs: Number(process.env.NOTIFICATION_POLL_INTERVAL_MS || 15000),
  notificationMaxAttempts: Number(process.env.NOTIFICATION_MAX_ATTEMPTS || 5),
  jwtSecret:
    process.env.JWT_SECRET || 'firstgear-dev-jwt-secret-change-in-production',
  jwtIssuer: process.env.JWT_ISSUER || 'firstgear-auth',
  jwtAudience: process.env.JWT_AUDIENCE || 'firstgear-api',
  allowDevAuth:
    process.env.NODE_ENV !== 'production' &&
    process.env.ALLOW_DEV_AUTH !== 'false',
  schoolTimezone: process.env.SCHOOL_TIMEZONE || 'Asia/Kolkata',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
};
