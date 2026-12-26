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
  const res = await fetch(`${baseUrl}/api/notifications/dev/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(claims),
  });
  const body = await res.json();
  assert.equal(res.status, 200);
  return body.data.token;
}

test('Notification routes enforce auth (401) and RBAC (403 for learners on send/list)', async () => {
  await withServer(async (baseUrl) => {
    const unauth = await fetch(`${baseUrl}/api/notifications`);
    assert.equal(unauth.status, 401);

    const learnerToken = await getToken(baseUrl, { userId: 'LRN-1002', role: 'LEARNER_SELF' });
    const sendRes = await fetch(`${baseUrl}/api/notifications/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${learnerToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ channel: 'SMS', recipientContact: '9999999999', body: 'hi' }),
    });
    assert.equal(sendRes.status, 403);

    const listRes = await fetch(`${baseUrl}/api/notifications`, {
      headers: { Authorization: `Bearer ${learnerToken}` },
    });
    assert.equal(listRes.status, 403);
  });
});
