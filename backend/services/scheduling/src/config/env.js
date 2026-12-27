import dotenv from 'dotenv';

dotenv.config();

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4003),
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://firstgear:firstgear_dev_pass@localhost:5432/firstgear_db',
  pgPoolMax: Number(process.env.PG_POOL_MAX || 15),
  pgSchema: process.env.PG_SCHEMA || 'scheduling',
  redisUrl: process.env.REDIS_URL || '',
  eventBusEnabled: process.env.EVENT_BUS_ENABLED !== 'false',
  outboxPollIntervalMs: Number(process.env.OUTBOX_POLL_INTERVAL_MS || 10000),
  jwtSecret:
    process.env.JWT_SECRET || 'firstgear-dev-jwt-secret-change-in-production',
  jwtIssuer: process.env.JWT_ISSUER || 'firstgear-auth',
  jwtAudience: process.env.JWT_AUDIENCE || 'firstgear-api',
  allowDevAuth:
    process.env.NODE_ENV !== 'production' &&
    process.env.ALLOW_DEV_AUTH !== 'false',
  schoolTimezone: process.env.SCHOOL_TIMEZONE || 'Asia/Kolkata',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  billingServiceUrl: (process.env.BILLING_SERVICE_URL || 'http://localhost:3004').replace(/\/$/, ''),
  slotHoldTtlSeconds: Math.max(60, Number(process.env.SLOT_HOLD_TTL_SECONDS || 600)),
};
