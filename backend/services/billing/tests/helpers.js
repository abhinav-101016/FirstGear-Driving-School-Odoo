'use strict';

const crypto = require('node:crypto');
const { Readable } = require('node:stream');
const { EventEmitter } = require('node:events');
const { createApp } = require('../src/app');
const { ROLES } = require('../src/modules/billing/constants');

const TEST_SECRET = 'test-super-secret-key-at-least-32-chars-long!!';
const TEST_ISSUER = 'firstgear-auth';
const TEST_AUDIENCE = 'firstgear-api';

function b64url(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(JSON.stringify(input), 'utf8');
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function mintJwt(claims) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const body = b64url({
    sub: claims.userId,
    iss: TEST_ISSUER,
    aud: TEST_AUDIENCE,
    iat: now,
    exp: now + 3600,
    tokenVersion: 0,
    mustChangePassword: false,
    profileComplete: true,
    ...claims,
  });
  const sig = b64url(crypto.createHmac('sha256', TEST_SECRET).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

function createMockRequest(method, path, headers, rawBody) {
  const req = new Readable({
    read() {
      if (rawBody !== null && !this._pushed) {
        this._pushed = true;
        this.push(Buffer.from(rawBody, 'utf8'));
      }
      this.push(null);
    },
  });
  req._pushed = false;
  req.method = method.toUpperCase();
  req.url = path;
  req.headers = { host: 'localhost', ...headers };
  req.socket = { remoteAddress: '127.0.0.1' };
  return req;
}

function createMockResponse(resolve) {
  const res = new EventEmitter();
  res.statusCode = 200;
  res.writableEnded = false;
  const headerMap = new Map();
  const chunks = [];
  res.setHeader = (n, v) => headerMap.set(String(n).toLowerCase(), String(v));
  res.getHeader = (n) => headerMap.get(String(n).toLowerCase());
  res.end = (chunk) => {
    if (res.writableEnded) return;
    if (chunk !== undefined && chunk !== null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    res.writableEnded = true;
    const text = Buffer.concat(chunks).toString('utf8');
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    const headers = {};
    for (const [k, v] of headerMap.entries()) headers[k] = v;
    resolve({ status: res.statusCode, headers, body: json, text });
  };
  return res;
}

async function startTestApp(configOverrides = {}) {
  const app = createApp({
    configOverrides: {
      jwtSecret: TEST_SECRET,
      jwtIssuer: TEST_ISSUER,
      jwtAudience: TEST_AUDIENCE,
      ...configOverrides,
    },
  });
  await app.billingService.seedDefaultPackages();

  async function request(method, path, { token = null, body = undefined, headers = {} } = {}) {
    const reqHeaders = {};
    for (const [k, v] of Object.entries(headers)) reqHeaders[k.toLowerCase()] = v;
    if (token) reqHeaders.authorization = `Bearer ${token}`;
    let rawBody = null;
    if (body !== undefined) {
      rawBody = JSON.stringify(body);
      reqHeaders['content-type'] = 'application/json';
      reqHeaders['content-length'] = String(Buffer.byteLength(rawBody));
    }
    const req = createMockRequest(method, path, reqHeaders, rawBody);
    return new Promise((resolve, reject) => {
      const res = createMockResponse(resolve);
      try { app.server.emit('request', req, res); } catch (err) { reject(err); }
    });
  }

  function createPersonas() {
    const ids = {
      admin: crypto.randomUUID(),
      fieldStaff: crypto.randomUUID(),
      officeStaff: crypto.randomUUID(),
      instructorA: crypto.randomUUID(),
      instructorB: crypto.randomUUID(),
      parentA: crypto.randomUUID(),
      childA: crypto.randomUUID(),
      parentB: crypto.randomUUID(),
      childB: crypto.randomUUID(),
      selfA: crypto.randomUUID(),
      selfB: crypto.randomUUID(),
    };
    return {
      admin: { id: ids.admin, token: mintJwt({ userId: ids.admin, role: ROLES.ADMIN }) },
      fieldStaff: { id: ids.fieldStaff, token: mintJwt({ userId: ids.fieldStaff, role: ROLES.FIELD_STAFF }) },
      officeStaff: { id: ids.officeStaff, token: mintJwt({ userId: ids.officeStaff, role: ROLES.OFFICE_STAFF }) },
      instructorA: { id: ids.instructorA, token: mintJwt({ userId: ids.instructorA, role: ROLES.INSTRUCTOR }) },
      instructorB: { id: ids.instructorB, token: mintJwt({ userId: ids.instructorB, role: ROLES.INSTRUCTOR }) },
      parentA: {
        id: ids.parentA,
        token: mintJwt({ userId: ids.parentA, role: ROLES.PARENT, linkedLearnerId: ids.childA, linkedLearnerIds: [ids.childA] }),
      },
      childA: { id: ids.childA, token: mintJwt({ userId: ids.childA, role: ROLES.CHILD }) },
      parentB: {
        id: ids.parentB,
        token: mintJwt({ userId: ids.parentB, role: ROLES.PARENT, linkedLearnerId: ids.childB, linkedLearnerIds: [ids.childB] }),
      },
      childB: { id: ids.childB, token: mintJwt({ userId: ids.childB, role: ROLES.CHILD }) },
      selfA: { id: ids.selfA, token: mintJwt({ userId: ids.selfA, role: ROLES.SELF }) },
      selfB: { id: ids.selfB, token: mintJwt({ userId: ids.selfB, role: ROLES.SELF }) },
    };
  }

  return { app, request, createPersonas, mintJwt };
}

module.exports = { startTestApp, mintJwt };
