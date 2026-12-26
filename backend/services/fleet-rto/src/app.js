import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { z } from 'zod';
import { env } from './config/env.js';
import { checkDbHealth } from './config/db.js';
import { eventBus } from './events/eventBus.js';
import { checkSchedulingHealth } from './clients/schedulingClient.js';
import { signDevToken } from './middleware/auth.js';
import { validate } from './middleware/validate.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { AppError } from './utils/AppError.js';
import fleetRoutes from './modules/fleet/fleet.routes.js';
import progressRoutes from './modules/progress/progress.routes.js';
import mockTestRoutes from './modules/mockTests/mockTests.routes.js';
import rtoRoutes from './modules/rto/rto.routes.js';
import reviewsRoutes from './modules/reviews/reviews.routes.js';
import { STANDARD_SKILLS, RTO_STAGES, RTO_RULES, MOCK_TEST_RULES } from './config/constants.js';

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
  ]),
  name: z.string().optional(),
  linkedLearnerId: z.string().optional(),
  linkedLearnerIds: z.array(z.string()).optional(),
  instructorId: z.string().optional(),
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
  app.use(express.json({ limit: '10mb' }));
  app.use(morgan(env.nodeEnv === 'production' ? 'combined' : 'dev'));

  const healthHandler = async (_req, res) => {
    const [db, scheduling] = await Promise.all([checkDbHealth(), checkSchedulingHealth()]);
    const bus = eventBus.getStatus();
    res.status(db.status === 'up' ? 200 : 503).json({
      service: 'fleet-service',
      status: db.status === 'up' ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres: db,
        eventBus: bus,
        schedulingService: scheduling,
      },
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/fleet/health', healthHandler);

  app.get('/api/fleet/meta', (_req, res) => {
    res.json({
      success: true,
      data: {
        standardSkills: STANDARD_SKILLS,
        rtoStages: RTO_STAGES,
        rtoRules: RTO_RULES,
        mockTestRules: MOCK_TEST_RULES,
      },
    });
  });

  app.post('/api/fleet/dev/token', validate(devTokenSchema), (req, res, next) => {
    if (!env.allowDevAuth) {
      return next(new AppError('Dev token endpoint is disabled.', 403, 'DEV_AUTH_DISABLED'));
    }
    return res.json({ success: true, data: { token: signDevToken(req.body), claims: req.body } });
  });

  app.use('/api/fleet', fleetRoutes);
  app.use('/api/progress', progressRoutes);
  app.use('/api/mock-tests', mockTestRoutes);
  app.use('/api/rto', rtoRoutes);
  app.use('/api/v1/rto', rtoRoutes);
  app.use('/api/v1/reviews', reviewsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
