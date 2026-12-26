import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { checkDbHealth } from './config/db.js';
import { eventBus } from './events/eventBus.js';
import schedulingRoutes from './modules/scheduling/scheduling.routes.js';
import courseRoutes from './modules/courses/courses.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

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
    const bus = eventBus.getStatus();
    const statusCode = db.status === 'up' ? 200 : 503;
    res.status(statusCode).json({
      service: 'scheduling-service',
      status: db.status === 'up' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres: db,
        eventBus: bus,
      },
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/scheduling/health', healthHandler);

  app.use('/api/scheduling/courses', courseRoutes);
  app.use('/api/scheduling', schedulingRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
