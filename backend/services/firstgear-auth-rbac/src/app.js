'use strict';

const http = require('node:http');
const { createConfig } = require('./config');
const { EventBus } = require('./events/eventBus');
const { Router } = require('./gateway/router');
const { createGateway } = require('./gateway/middleware');
const { InMemoryAuthRepository } = require('./modules/auth/repository');
const { AuthService } = require('./modules/auth/service');
const { registerAuthRoutes } = require('./modules/auth/routes');
const { createOnboardingModule } = require('./modules/onboarding');
const { createSchedulingModule } = require('./modules/scheduling');
const { createBillingModule } = require('./modules/billing');
const { createFleetRtoModule } = require('./modules/fleet-rto');
const { createAuditModule } = require('./modules/audit');
const { createNotificationsModule } = require('./modules/notifications');

function createApp({ configOverrides = {}, repository = null, eventBus = null, logger = null } = {}) {
  const config = createConfig(configOverrides);
  const bus = eventBus || new EventBus({ maxRetries: 2, retryDelayMs: 5, logger });
  const authRepo = repository || new InMemoryAuthRepository();

  const authService = new AuthService({ repository: authRepo, eventBus: bus, config });
  const onboardingModule = createOnboardingModule({ eventBus: bus, authService });
  const schedulingModule = createSchedulingModule();
  const billingModule = createBillingModule();
  const fleetRtoModule = createFleetRtoModule();
  const auditModule = createAuditModule({ eventBus: bus });
  const notificationsModule = createNotificationsModule({ eventBus: bus });

  // Register async event consumers
  authService.registerEventListeners();
  auditModule.registerEventListeners();
  notificationsModule.registerEventListeners();

  const gateway = createGateway({
    config,
    authService,
    eventBus: bus,
    schedulingService: schedulingModule,
  });

  const router = new Router();
  router.use(gateway.securityHeaders);
  router.use(gateway.globalRateLimit);

  router.get('/health', async (req, res) => {
    res.json(200, { status: 'ok', service: 'firstgear-auth-rbac' });
  });

  registerAuthRoutes(router, { authService, gateway });
  onboardingModule.registerRoutes(router, { gateway });
  schedulingModule.registerRoutes(router, { gateway });
  billingModule.registerRoutes(router, { gateway });
  fleetRtoModule.registerRoutes(router, { gateway });
  auditModule.registerRoutes(router, { gateway });
  notificationsModule.registerRoutes(router, { gateway });

  const server = http.createServer((req, res) => {
    router.handle(req, res);
  });

  return {
    config,
    server,
    router,
    eventBus: bus,
    authRepo,
    authService,
    gateway,
    modules: {
      onboarding: onboardingModule,
      scheduling: schedulingModule,
      billing: billingModule,
      fleetRto: fleetRtoModule,
      audit: auditModule,
      notifications: notificationsModule,
    },
  };
}

module.exports = { createApp };
