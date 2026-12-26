'use strict';

const { Readable } = require('node:stream');
const { EventEmitter } = require('node:events');
const { createApp } = require('../src/app');
const { ROLES } = require('../src/modules/auth/constants');

const SAMPLE_PDF_B64 = Buffer.from('%PDF-1.4\n%FirstGear sample doc\n').toString('base64');
const SAMPLE_SIGNUP_DOCS = [
  {
    docType: 'ID_PROOF',
    docNumber: 'XXXX-XXXX-1234',
    fileName: 'aadhaar.pdf',
    mimeType: 'application/pdf',
    contentBase64: SAMPLE_PDF_B64,
  },
  {
    docType: 'ADDRESS_PROOF',
    fileName: 'address-bill.pdf',
    mimeType: 'application/pdf',
    contentBase64: SAMPLE_PDF_B64,
  },
];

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

  res.setHeader = (name, value) => {
    headerMap.set(String(name).toLowerCase(), String(value));
  };
  res.getHeader = (name) => headerMap.get(String(name).toLowerCase());
  res.removeHeader = (name) => headerMap.delete(String(name).toLowerCase());
  res.write = (chunk) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    return true;
  };
  res.end = (chunk) => {
    if (res.writableEnded) return;
    if (chunk !== undefined && chunk !== null) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    res.writableEnded = true;
    const text = Buffer.concat(chunks).toString('utf8');
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    const headersObj = {};
    for (const [k, v] of headerMap.entries()) {
      headersObj[k] = v;
    }
    res.emit('finish');
    resolve({
      status: res.statusCode,
      headers: headersObj,
      body: json,
      text,
    });
  };
  return res;
}

async function startTestApp(configOverrides = {}) {
  const app = createApp({
    configOverrides: {
      jwtSecret: 'test-super-secret-key-at-least-32-chars-long!!',
      rateLimitMaxRequests: 10000,
      authRateLimitMaxRequests: 10000,
      maxLoginAttempts: 5,
      lockoutDurationSec: 60,
      ...configOverrides,
    },
  });

  async function request(method, path, { token = null, body = undefined, headers = {} } = {}) {
    const reqHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      reqHeaders[k.toLowerCase()] = v;
    }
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
      try {
        // Dispatch through the actual http.Server request listener (Router + Gateway + Error handler)
        app.server.emit('request', req, res);
      } catch (err) {
        reject(err);
      }
    });
  }

  async function close() {
    await app.eventBus.flush();
    if (app.server.listening) {
      await new Promise((resolve) => app.server.close(resolve));
    }
  }

  async function seedAllPersonas() {
    const adminUser = await app.authService.seedAdmin({
      email: 'admin@firstgear.in',
      phone: '+919800000001',
      fullName: 'FirstGear Owner',
      password: 'AdminPassword@1',
    });

    const adminLogin = await request('POST', '/api/v1/auth/login', {
      body: { email: 'admin@firstgear.in', password: 'AdminPassword@1' },
    });
    const adminToken = adminLogin.body.accessToken;

    // Seed FIELD_STAFF & OFFICE_STAFF via Admin API and complete password change
    const fieldSeed = await request('POST', '/api/v1/auth/admin/staff', {
      token: adminToken,
      body: { role: ROLES.FIELD_STAFF, email: 'field@firstgear.in', phone: '+919800000002', fullName: 'Field Evaluator' },
    });
    const fieldTempLogin = await request('POST', '/api/v1/auth/login', {
      body: { email: 'field@firstgear.in', password: fieldSeed.body.temporaryPassword },
    });
    const fieldChanged = await request('POST', '/api/v1/auth/change-password', {
      token: fieldTempLogin.body.accessToken,
      body: { currentPassword: fieldSeed.body.temporaryPassword, newPassword: 'FieldPassword@1' },
    });

    const officeSeed = await request('POST', '/api/v1/auth/admin/staff', {
      token: adminToken,
      body: { role: ROLES.OFFICE_STAFF, email: 'office@firstgear.in', phone: '+919800000003', fullName: 'Office Staff' },
    });
    const officeTempLogin = await request('POST', '/api/v1/auth/login', {
      body: { email: 'office@firstgear.in', password: officeSeed.body.temporaryPassword },
    });
    const officeChanged = await request('POST', '/api/v1/auth/change-password', {
      token: officeTempLogin.body.accessToken,
      body: { currentPassword: officeSeed.body.temporaryPassword, newPassword: 'OfficePassword@1' },
    });

    // Flow B: Field staff evaluates two instructors PASS -> Auth creates creds -> change pwd + complete profile
    const createInstructor = async (email, phone, fullName) => {
      await request('POST', '/api/v1/onboarding/evaluations', {
        token: fieldChanged.body.accessToken,
        body: { candidate: { fullName, email, phone, vehicleType: 'CAR' }, result: 'PASS', notes: 'Strong dual-control test' },
      });
      await app.eventBus.flush();
      const notif = app.modules.notifications.getQueue().find((n) => n.toEmail === email && n.type === 'INSTRUCTOR_CREDENTIALS_CREATED');
      const login1 = await request('POST', '/api/v1/auth/login', {
        body: { loginId: notif.payload.loginId, password: notif.payload.temporaryPassword },
      });
      const changed = await request('POST', '/api/v1/auth/change-password', {
        token: login1.body.accessToken,
        body: { currentPassword: notif.payload.temporaryPassword, newPassword: 'InstructorPassword@1' },
      });
      await request('PUT', '/api/v1/onboarding/instructor/profile', {
        token: changed.body.accessToken,
        body: { shift: 'MORNING', vehicleType: 'CAR', licenseNumber: 'MH12-2026-0001' },
      });
      const freshLogin = await request('POST', '/api/v1/auth/login', {
        body: { email, password: 'InstructorPassword@1' },
      });
      return { user: freshLogin.body.user, token: freshLogin.body.accessToken, loginId: notif.payload.loginId };
    };

    const instructorA = await createInstructor('inst.a@firstgear.in', '+919800000010', 'Instructor A');
    const instructorB = await createInstructor('inst.b@firstgear.in', '+919800000011', 'Instructor B');

    // Flow C: Track A (SELF learners A & B)
    const selfA = await request('POST', '/api/v1/auth/register/self', {
      body: { email: 'self.a@firstgear.in', phone: '+919800000020', fullName: 'Self Learner A', password: 'SelfPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });
    const selfB = await request('POST', '/api/v1/auth/register/self', {
      body: { email: 'self.b@firstgear.in', phone: '+919800000021', fullName: 'Self Learner B', password: 'SelfPassword@1', documents: SAMPLE_SIGNUP_DOCS },
    });

    // Flow C: Track B (PARENT + CHILD pairs A & B)
    const familyA = await request('POST', '/api/v1/auth/register/parent-child', {
      body: {
        parent: { email: 'parent.a@firstgear.in', phone: '+919800000030', fullName: 'Parent A', password: 'ParentPassword@1' },
        child: { email: 'child.a@firstgear.in', phone: '+919800000031', fullName: 'Child A', password: 'ChildPassword@1', documents: SAMPLE_SIGNUP_DOCS },
        relationship: 'FATHER',
      },
    });
    const childALogin = await request('POST', '/api/v1/auth/login', {
      body: { email: 'child.a@firstgear.in', password: 'ChildPassword@1' },
    });

    const familyB = await request('POST', '/api/v1/auth/register/parent-child', {
      body: {
        parent: { email: 'parent.b@firstgear.in', phone: '+919800000032', fullName: 'Parent B', password: 'ParentPassword@1' },
        child: { email: 'child.b@firstgear.in', phone: '+919800000033', fullName: 'Child B', password: 'ChildPassword@1', documents: SAMPLE_SIGNUP_DOCS },
        relationship: 'MOTHER',
      },
    });
    const childBLogin = await request('POST', '/api/v1/auth/login', {
      body: { email: 'child.b@firstgear.in', password: 'ChildPassword@1' },
    });

    // Assign instructorA to selfA and childA (NOT selfB or childB)
    app.modules.scheduling.assignInstructorToLearner(instructorA.user.id, selfA.body.user.id);
    app.modules.scheduling.assignInstructorToLearner(instructorA.user.id, familyA.body.child.id);

    return {
      admin: { user: adminUser, token: adminToken },
      fieldStaff: { user: fieldChanged.body.user, token: fieldChanged.body.accessToken },
      officeStaff: { user: officeChanged.body.user, token: officeChanged.body.accessToken },
      instructorA,
      instructorB,
      selfA: { user: selfA.body.user, token: selfA.body.accessToken },
      selfB: { user: selfB.body.user, token: selfB.body.accessToken },
      parentA: { user: familyA.body.parent, token: familyA.body.parentAuth.accessToken },
      childA: { user: familyA.body.child, token: childALogin.body.accessToken },
      parentB: { user: familyB.body.parent, token: familyB.body.parentAuth.accessToken },
      childB: { user: familyB.body.child, token: childBLogin.body.accessToken },
    };
  }

  return { app, request, close, seedAllPersonas };
}

module.exports = { startTestApp, SAMPLE_SIGNUP_DOCS, SAMPLE_PDF_B64 };
