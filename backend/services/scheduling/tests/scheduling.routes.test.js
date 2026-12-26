import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

async function withServer(fn) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

async function getToken(baseUrl, claims) {
  const res = await fetch(`${baseUrl}/api/scheduling/dev/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(claims),
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  return body.data.token;
}

test('GET /api/scheduling/meta returns courses, 06:00-20:00 hours, and 3-hour cancellation rule', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/scheduling/meta`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.operatingHours.OPEN_TIME, '06:00');
    assert.equal(body.data.operatingHours.CLOSE_TIME, '20:00');
    assert.equal(body.data.cancellationRule.FREE_CANCEL_HOURS, 3);
    assert.equal(body.data.extraLessonRateInr, 450);
    assert.equal(body.data.courses.length, 4);
  });
});

test('Protected scheduling routes reject unauthenticated requests with 401', async () => {
  await withServer(async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/scheduling/slots`);
    assert.equal(res.status, 401);
  });
});

test('RBAC blocks LEARNER_CHILD from mutating routes and FIELD_STAFF from scheduling', async () => {
  await withServer(async (baseUrl) => {
    const childToken = await getToken(baseUrl, {
      userId: 'LRN-1001',
      role: 'LEARNER_CHILD',
      linkedLearnerId: 'LRN-1001',
    });

    const cancelRes = await fetch(
      `${baseUrl}/api/scheduling/slots/11111111-1111-4111-8111-111111111111/cancel`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${childToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ reason: 'Try cancel as child' }),
      }
    );
    assert.equal(cancelRes.status, 403);

    const extraBookRes = await fetch(`${baseUrl}/api/scheduling/extra/book`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${childToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({}),
    });
    assert.equal(extraBookRes.status, 403);

    const fieldToken = await getToken(baseUrl, {
      userId: 'FLD-01',
      role: 'FIELD_STAFF',
    });
    const slotsRes = await fetch(`${baseUrl}/api/scheduling/slots`, {
      headers: { Authorization: `Bearer ${fieldToken}` },
    });
    assert.equal(slotsRes.status, 403);
  });
});

test('Validation middleware rejects malformed availability query with 400', async () => {
  await withServer(async (baseUrl) => {
    const adminToken = await getToken(baseUrl, { userId: 'ADM-01', role: 'ADMIN' });
    const res = await fetch(
      `${baseUrl}/api/scheduling/availability?vehicleType=TRUCK&time=25:99&startDate=bad-date`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    const body = await res.json();
    assert.equal(res.status, 400);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });
});
