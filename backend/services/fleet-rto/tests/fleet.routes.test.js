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
  const res = await fetch(`${baseUrl}/api/fleet/dev/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(claims),
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  return body.data.token;
}

test('GET /api/fleet/meta exposes skills, RTO rules, and mock-test thresholds', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/fleet/meta`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.data.rtoRules.MIN_WAIT_DAYS_AFTER_LL, 30);
    assert.equal(body.data.rtoRules.LL_VALIDITY_MONTHS, 6);
    assert.ok(body.data.standardSkills.includes('hill_start'));
    assert.ok(body.data.standardSkills.includes('reverse_parking'));
  });
});

test('Fleet routes enforce auth (401) and RBAC (403 for learners on vehicle management)', async () => {
  await withServer(async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/fleet/vehicles`);
    assert.equal(unauth.status, 401);

    const learnerToken = await getToken(baseUrl, {
      userId: 'LRN-1002',
      role: 'LEARNER_SELF',
    });
    const vehiclesRes = await fetch(`${baseUrl}/api/fleet/vehicles`, {
      headers: { Authorization: `Bearer ${learnerToken}` },
    });
    assert.equal(vehiclesRes.status, 403);

    const rtoPatchRes = await fetch(`${baseUrl}/api/rto/applications/11111111-1111-4111-8111-111111111111`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${learnerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ testResult: 'PASS' }),
    });
    assert.equal(rtoPatchRes.status, 403);
  });
});

test('Validation middleware rejects invalid lesson progress ratings', async () => {
  await withServer(async (baseUrl) => {
    const instToken = await getToken(baseUrl, {
      userId: 'INST-01',
      role: 'INSTRUCTOR',
      instructorId: 'INST-01',
    });
    const res = await fetch(`${baseUrl}/api/progress/lessons/SLOT-1`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${instToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        learnerId: 'LRN-1001',
        learnerName: 'Aarav',
        lessonDate: '2026-12-26',
        overallRating: 9,
        skills: [],
      }),
    });
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });
});
