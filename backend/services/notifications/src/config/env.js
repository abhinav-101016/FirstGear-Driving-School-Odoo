import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4007),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://firstgear:firstgear_dev_pass@localhost:5432/firstgear_db',
  pgPoolMax: Number(process.env.PG_POOL_MAX || 15),
  pgSchema: process.env.PG_SCHEMA || 'notifications',
  redisUrl: process.env.REDIS_URL || '',
  eventConsumerEnabled: process.env.EVENT_CONSUMER_ENABLED !== 'false',
  deliveryWorkerEnabled: process.env.DELIVERY_WORKER_ENABLED !== 'false',
  deliveryPollIntervalMs: Number(process.env.DELIVERY_POLL_INTERVAL_MS || 10000),
  reminderPollIntervalMs: Number(process.env.REMINDER_POLL_INTERVAL_MS || 30000),
  defaultMaxAttempts: Number(process.env.DEFAULT_MAX_ATTEMPTS || 5),
  smsProvider: process.env.SMS_PROVIDER || 'mock',
  emailProvider: process.env.EMAIL_PROVIDER || 'mock',
  whatsappProvider: process.env.WHATSAPP_PROVIDER || 'mock',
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
