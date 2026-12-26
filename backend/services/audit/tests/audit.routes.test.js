import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

async function withServer(fn) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function getToken(baseUrl, claims) {
  const res = await fetch(`${baseUrl}/api/admin/dev/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(claims),
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  return body.data.token;
}

test('Audit and Analytics routes enforce strict ADMIN-only RBAC (OFFICE_STAFF => 403)', async () => {
  await withServer(async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/admin/analytics/dashboard`);
    assert.equal(unauth.status, 401);

    const officeToken = await getToken(baseUrl, { userId: 'OFF-01', role: 'OFFICE_STAFF' });

    const dashRes = await fetch(`${baseUrl}/api/admin/analytics/dashboard`, {
      headers: { Authorization: `Bearer ${officeToken}` },
    });
    assert.equal(dashRes.status, 403);

    const exportRes = await fetch(`${baseUrl}/api/admin/analytics/export?format=pdf`, {
      headers: { Authorization: `Bearer ${officeToken}` },
    });
    assert.equal(exportRes.status, 403);

    const auditRes = await fetch(`${baseUrl}/api/admin/audits`, {
      headers: { Authorization: `Bearer ${officeToken}` },
    });
    assert.equal(auditRes.status, 403);
  });
});

test('Validation middleware rejects invalid analytics export format with 400', async () => {
  await withServer(async (baseUrl) => {
    const adminToken = await getToken(baseUrl, { userId: 'ADM-01', role: 'ADMIN' });
    const res = await fetch(`${baseUrl}/api/admin/analytics/export?format=xlsx`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });
});
