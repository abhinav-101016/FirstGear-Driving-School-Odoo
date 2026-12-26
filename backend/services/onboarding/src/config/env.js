import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3002),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://firstgear:firstgear_dev@localhost:5432/firstgear_db'),
  DB_SCHEMA: z
    .string()
    .regex(/^[a-z_][a-z0-9_]*$/, 'DB_SCHEMA must be a valid SQL identifier')
    .default('onboarding'),
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  REDIS_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  REDIS_URL: z.string().default('redis://localhost:6379'),
  EVENT_CHANNEL_PREFIX: z.string().default('firstgear.events'),
  JWT_SECRET: z.string().min(16).default('dev-only-firstgear-jwt-secret-key-32ch'),
  JWT_ISSUER: z.string().default('firstgear-auth'),
  AUTH_SERVICE_URL: z.string().default('http://localhost:3001'),
  INTERNAL_SERVICE_KEY: z.string().default('dev-internal-service-key'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_FILE_SIZE_MB: z.coerce.number().positive().max(25).default(5),
  CORS_ORIGIN: z.string().default('http://localhost:3000'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
