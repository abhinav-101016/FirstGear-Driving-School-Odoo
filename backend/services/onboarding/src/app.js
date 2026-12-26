import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { checkDbHealth } from './config/db.js';
import { getRedisStatus } from './config/redis.js';
import { notFoundHandler, errorHandler } from './middleware/error.middleware.js';

import evaluationRoutes from './modules/field-evaluations/evaluation.routes.js';
import instructorRoutes from './modules/instructors/instructor.routes.js';
import leadRoutes from './modules/leads/lead.routes.js';
import enrollmentRoutes from './modules/enrollments/enrollment.routes.js';
import documentRoutes from './modules/documents/document.routes.js';
import learnerRoutes from './modules/learners/learner.routes.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }

  app.get('/health', async (_req, res) => {
    const db = await checkDbHealth();
    const redis = getRedisStatus();
    const healthy = db.status === 'up';
    res.status(healthy ? 200 : 503).json({
      service: 'onboarding-service',
      status: healthy ? 'ok' : 'degraded',
      dependencies: {
        postgres: db,
        redis: { status: redis },
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Module 2: Onboarding & CRM APIs
  app.use('/api/field', evaluationRoutes);
  app.use('/api/instructors', instructorRoutes);
  app.use('/api/leads', leadRoutes);
  app.use('/api/enrollments', enrollmentRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/learners', learnerRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
