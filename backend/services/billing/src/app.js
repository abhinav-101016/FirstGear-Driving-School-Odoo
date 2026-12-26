'use strict';

const http = require('node:http');
const { createConfig } = require('./config');
const { EventBus } = require('./events/eventBus');
const { Router } = require('./middleware/router');
const { createAuthMiddleware } = require('./middleware/auth');
const { InMemoryBillingRepository } = require('./modules/billing/repository');
const { BillingService } = require('./modules/billing/service');
const { registerBillingRoutes } = require('./modules/billing/routes');

function createApp({ configOverrides = {}, repository = null, eventBus = null, logger = null } = {}) {
  const config = createConfig(configOverrides);
  const bus = eventBus || new EventBus({ maxRetries: 2, retryDelayMs: 5, logger });
  const repo = repository || new InMemoryBillingRepository();
  const billingService = new BillingService({ repository: repo, eventBus: bus, config });

  billingService.registerEventListeners();

  const auth = createAuthMiddleware({ config, eventBus: bus });
  const router = new Router();
  router.use(auth.securityHeaders);

  router.get('/health', async (req, res) => {
    res.json(200, { status: 'ok', service: 'firstgear-billing-service' });
  });

  registerBillingRoutes(router, { billingService, auth });

  const server = http.createServer((req, res) => {
    router.handle(req, res);
  });

  return { config, server, router, eventBus: bus, repo, billingService, auth };
}

module.exports = { createApp };
