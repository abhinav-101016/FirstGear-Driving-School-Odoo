'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createGatewayApp } = require('../src/gateway');
const { signHs256Jwt } = require('../src/jwt');

// Load real Auth & RBAC and Billing microservices directly (both are zero-dep!)
const { createApp: createAuthApp } = require('../../services/firstgear-auth-rbac/src/app');
const { createApp: createBillingApp } = require('../../services/billing/src/app');

const JWT_CONFIG = {
  JWT_SECRET: 'test-shared-secret-key-for-firstgear-gateway-2026',
  JWT_ISSUER: 'firstgear-auth',
  JWT_AUDIENCE: 'firstgear-api',
};

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

function close(server) {
  return new Promise((resolve) => server.close(resolve));
}

function createEchoService(serviceName) {
  return http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', service: serviceName }));
      return;
    }
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          service: serviceName,
          method: req.method,
          url: req.url,
          forwardedUserId: req.headers['x-user-id'] || null,
          forwardedUserRole: req.headers['x-user-role'] || null,
          forwardedRequestId: req.headers['x-request-id'] || null,
          body: raw ? JSON.parse(raw) : null,
        })
      );
    });
  });
}

async function setupCluster({ killNotifications = false } = {}) {
  const appJwtOverrides = {
    jwtSecret: JWT_CONFIG.JWT_SECRET,
    jwtIssuer: JWT_CONFIG.JWT_ISSUER,
    jwtAudience: JWT_CONFIG.JWT_AUDIENCE,
  };
  const authApp = createAuthApp({ configOverrides: appJwtOverrides });
  const billingApp = createBillingApp({ configOverrides: appJwtOverrides });
  await billingApp.billingService.seedDefaultPackages();
  const onboardingSrv = createEchoService('onboarding');
  const schedulingSrv = createEchoService('scheduling');
  const fleetSrv = createEchoService('fleet');
  const auditSrv = createEchoService('audit');
  const notificationsSrv = createEchoService('notifications');

  // Seed admin user in real Auth service
  const adminPassword = 'Admin@FirstGear2026!';
  await authApp.authService.seedAdmin({
    email: 'admin@firstgear.in',
    phone: '+919800000001',
    fullName: 'FirstGear Owner',
    password: adminPassword,
  });

  const authUrl = await listen(authApp.server);
  const billingUrl = await listen(billingApp.server);
  const onboardingUrl = await listen(onboardingSrv);
  const schedulingUrl = await listen(schedulingSrv);
  const fleetUrl = await listen(fleetSrv);
  const auditUrl = await listen(auditSrv);
  const notificationsUrl = killNotifications
    ? 'http://127.0.0.1:59999' // guaranteed unreachable port for graceful degradation test
    : await listen(notificationsSrv);

  const gw = createGatewayApp({
    ...JWT_CONFIG,
    AUTH_SERVICE_URL: authUrl,
    ONBOARDING_SERVICE_URL: onboardingUrl,
    SCHEDULING_SERVICE_URL: schedulingUrl,
    BILLING_SERVICE_URL: billingUrl,
    FLEET_SERVICE_URL: fleetUrl,
    AUDIT_SERVICE_URL: auditUrl,
    NOTIFICATION_SERVICE_URL: notificationsUrl,
  });
  const gatewayUrl = await listen(gw.server);

  const teardown = async () => {
    await close(gw.server);
    await close(authApp.server);
    await close(billingApp.server);
    await close(onboardingSrv);
    await close(schedulingSrv);
    await close(fleetSrv);
    await close(auditSrv);
    if (!killNotifications) await close(notificationsSrv);
  };

  return { gatewayUrl, adminPassword, teardown };
}

test('API Gateway aggregates health across all 7 microservices', async () => {
  const { gatewayUrl, teardown } = await setupCluster();
  try {
    const res = await fetch(`${gatewayUrl}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.status, 'ok');
    for (const svc of ['auth', 'onboarding', 'scheduling', 'billing', 'fleet', 'audit', 'notifications']) {
      assert.equal(body.services[svc].status, 'up', `${svc} should be up`);
    }
  } finally {
    await teardown();
  }
});

test('E2E: Real Auth login -> real Billing GST invoice & partial payment through Gateway', async () => {
  const { gatewayUrl, adminPassword, teardown } = await setupCluster();
  try {
    // 1. Login via Gateway -> real firstgear-auth-rbac
    const loginRes = await fetch(`${gatewayUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'admin@firstgear.in', password: adminPassword }),
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    const adminToken = loginBody.accessToken;
    assert.ok(adminToken);

    // 2. Verify /api/v1/auth/me works through Gateway
    const meRes = await fetch(`${gatewayUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(meRes.status, 200);

    // 3. List packages from real Billing service via Gateway
    const pkgRes = await fetch(`${gatewayUrl}/api/v1/billing/packages`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const pkgBody = await pkgRes.json();
    assert.equal(pkgRes.status, 200);
    assert.ok(Array.isArray(pkgBody.packages) && pkgBody.packages.length >= 4);

    // 4. Create GST course invoice via Gateway (Car + Licence)
    const invRes = await fetch(`${gatewayUrl}/api/v1/billing/invoices/course`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        learnerId: '11111111-1111-4111-8111-111111111111',
        payerUserId: loginBody.user.id,
        packageCode: 'CAR_LICENCE',
        billing: { name: 'Rohan Mehta', email: 'rohan@firstgear.in', phone: '+919800000030' },
      }),
    });
    const invBody = await invRes.json();
    assert.equal(invRes.status, 201, JSON.stringify(invBody));
    assert.equal(invBody.invoice.status, 'ISSUED');
    assert.equal(invBody.invoice.schoolFeeInr, 9000);
    assert.equal(invBody.invoice.rtoFeeInr, 1500);
    assert.equal(invBody.invoice.totalInr, 12120);

    // 5. Record a 50% UPI split payment through Gateway -> real Billing service
    const payRes = await fetch(`${gatewayUrl}/api/v1/payments/offline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'idempotency-key': 'e2e-pay-001',
      },
      body: JSON.stringify({
        invoiceId: invBody.invoice.id,
        method: 'UPI',
        amountInr: 6060,
        reference: 'UPI-E2E-12345',
      }),
    });
    const payBody = await payRes.json();
    assert.equal(payRes.status, 201);
    assert.equal(payBody.invoice.status, 'PARTIALLY_PAID');
    assert.equal(payBody.invoice.balanceDueInr, 6060);
  } finally {
    await teardown();
  }
});

test('Gateway enforces hard CHILD 403 on billing/payments and ADMIN-only on analytics/audits', async () => {
  const { gatewayUrl, teardown } = await setupCluster();
  try {
    const childToken = signHs256Jwt(
      { userId: 'CHILD-1', role: 'CHILD', linkedLearnerId: 'CHILD-1' },
      { secret: JWT_CONFIG.JWT_SECRET, issuer: JWT_CONFIG.JWT_ISSUER, audience: JWT_CONFIG.JWT_AUDIENCE }
    );
    const officeToken = signHs256Jwt(
      { userId: 'OFF-1', role: 'OFFICE_STAFF' },
      { secret: JWT_CONFIG.JWT_SECRET, issuer: JWT_CONFIG.JWT_ISSUER, audience: JWT_CONFIG.JWT_AUDIENCE }
    );

    // CHILD blocked on EVERY billing/payments prefix
    for (const path of ['/api/v1/billing/packages', '/api/billing/packages', '/api/v1/payments', '/payments']) {
      const res = await fetch(`${gatewayUrl}${path}`, {
        headers: { Authorization: `Bearer ${childToken}` },
      });
      assert.equal(res.status, 403, `CHILD must be 403 on ${path}`);
    }

    // OFFICE_STAFF blocked on profit analytics & immutable audit logs
    const analyticsRes = await fetch(`${gatewayUrl}/api/admin/analytics/dashboard`, {
      headers: { Authorization: `Bearer ${officeToken}` },
    });
    assert.equal(analyticsRes.status, 403);

    const auditRes = await fetch(`${gatewayUrl}/api/admin/audits`, {
      headers: { Authorization: `Bearer ${officeToken}` },
    });
    assert.equal(auditRes.status, 403);

    // Unauthenticated rejected with 401
    const noAuth = await fetch(`${gatewayUrl}/api/scheduling/slots`);
    assert.equal(noAuth.status, 401);

    // Tampered JWT rejected with 401
    const badJwt = await fetch(`${gatewayUrl}/api/scheduling/slots`, {
      headers: { Authorization: `Bearer ${childToken}tamper` },
    });
    assert.equal(badJwt.status, 401);
  } finally {
    await teardown();
  }
});

test('Gateway routes and forwards trusted identity headers to onboarding, scheduling, fleet, audit, notifications', async () => {
  const { gatewayUrl, teardown } = await setupCluster();
  try {
    const adminToken = signHs256Jwt(
      { userId: 'ADM-99', role: 'ADMIN' },
      { secret: JWT_CONFIG.JWT_SECRET, issuer: JWT_CONFIG.JWT_ISSUER, audience: JWT_CONFIG.JWT_AUDIENCE }
    );

    const checks = [
      ['/api/leads', 'onboarding'],
      ['/api/scheduling/slots', 'scheduling'],
      ['/api/fleet/vehicles', 'fleet'],
      ['/api/progress/learners/LRN-1', 'fleet'],
      ['/api/mock-tests/readiness', 'fleet'],
      ['/api/rto/applications', 'fleet'],
      ['/api/admin/analytics/dashboard', 'audit'],
      ['/api/admin/audits', 'audit'],
      ['/api/notifications/stats', 'notifications'],
    ];

    for (const [path, expectedService] of checks) {
      const res = await fetch(`${gatewayUrl}${path}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const body = await res.json();
      assert.equal(res.status, 200, `${path} should return 200`);
      assert.equal(body.service, expectedService, `${path} should route to ${expectedService}`);
      assert.equal(body.forwardedUserId, 'ADM-99');
      assert.equal(body.forwardedUserRole, 'ADMIN');
      assert.ok(body.forwardedRequestId);
    }
  } finally {
    await teardown();
  }
});

test('Graceful degradation: down notifications service returns 503 while auth & scheduling keep working', async () => {
  const { gatewayUrl, teardown } = await setupCluster({ killNotifications: true });
  try {
    const adminToken = signHs256Jwt(
      { userId: 'ADM-1', role: 'ADMIN' },
      { secret: JWT_CONFIG.JWT_SECRET, issuer: JWT_CONFIG.JWT_ISSUER, audience: JWT_CONFIG.JWT_AUDIENCE }
    );

    // Health reports overall degraded, notifications unreachable
    const healthRes = await fetch(`${gatewayUrl}/health`);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.status, 'degraded');
    assert.equal(healthBody.services.notifications.status, 'unreachable');

    // Notifications returns structured 503
    const notifRes = await fetch(`${gatewayUrl}/api/notifications/stats`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const notifBody = await notifRes.json();
    assert.equal(notifRes.status, 503);
    assert.equal(notifBody.error.code, 'UPSTREAM_UNAVAILABLE');

    // Scheduling still serves 200 OK!
    const schedRes = await fetch(`${gatewayUrl}/api/scheduling/slots`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(schedRes.status, 200);
  } finally {
    await teardown();
  }
});
