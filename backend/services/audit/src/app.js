import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { z } from 'zod';
import { env } from './config/env.js';
import { checkDbHealth, pool } from './config/db.js';
import { eventConsumer } from './events/eventConsumer.js';
import { signDevToken } from './middleware/auth.js';
import { validate } from './middleware/validate.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { AppError } from './utils/AppError.js';
import auditRoutes from './modules/audit/audit.routes.js';
import analyticsRoutes from './modules/analytics/analytics.routes.js';
import notificationRoutes from './modules/notifications/notifications.routes.js';

const devTokenSchema = z.object({
  userId: z.string().min(1),
  role: z.enum([
    'ADMIN',
    'OFFICE_STAFF',
    'FIELD_STAFF',
    'INSTRUCTOR',
    'PARENT',
    'CHILD',
    'SELF',
    'LEARNER_CHILD',
    'LEARNER_SELF',
    'SYSTEM',
  ]),
  name: z.string().optional(),
});

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin.split(',').map((o) => o.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

  const healthHandler = async (_req, res) => {
    const db = await checkDbHealth();
    let pendingNotifications = null;
    if (db.status === 'up') {
      const { rows } = await pool.query(
        `SELECT COUNT(*)::int AS cnt FROM audit.notification_queue WHERE status IN ('PENDING','RETRYING')`
      ).catch(() => ({ rows: [] }));
      pendingNotifications = rows[0]?.cnt ?? 0;
    }

    res.status(db.status === 'up' ? 200 : 503).json({
      service: 'audit-service',
      status: db.status === 'up' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres: db,
        eventConsumer: eventConsumer.getStatus(),
        pendingNotifications,
      },
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/admin/health', healthHandler);

  app.post('/api/admin/dev/token', validate(devTokenSchema), (req, res, next) => {
    if (!env.allowDevAuth) {
      return next(new AppError('Dev token endpoint is disabled.', 403, 'DEV_AUTH_DISABLED'));
    }
    return res.json({ success: true, data: { token: signDevToken(req.body), claims: req.body } });
  });

  app.use('/api/admin/audits', auditRoutes);
  app.use('/api/admin/analytics', analyticsRoutes);
  app.use('/api/admin/notifications', notificationRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
