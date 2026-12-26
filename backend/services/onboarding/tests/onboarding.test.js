import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-key-for-onboarding-service-32ch';
process.env.JWT_ISSUER = 'firstgear-auth';
process.env.REDIS_ENABLED = 'false';

const { createApp } = await import('../src/app.js');
const { computeEvaluationOutcome } = await import(
  '../src/modules/field-evaluations/evaluation.service.js'
);
const { resolveCourse } = await import('../src/modules/enrollments/enrollment.service.js');

const app = createApp();

function signToken(role, userId = '11111111-1111-4111-8111-111111111111', linkedLearnerId = null) {
  return jwt.sign(
    {
      userId,
      role,
      ...(linkedLearnerId ? { linkedLearnerId } : {}),
    },
    process.env.JWT_SECRET,
    { issuer: process.env.JWT_ISSUER, expiresIn: '1h' }
  );
}

describe('Onboarding business rules', () => {
  it('computes instructor PASS when overall >= 70 and each score >= 60', () => {
    const out = computeEvaluationOutcome({
      drivingSkillScore: 80,
      teachingSkillScore: 75,
      trafficRulesScore: 85,
    });
    assert.equal(out.result, 'PASS');
    assert.equal(out.overallScore, 80);
  });

  it('computes instructor FAIL if any individual score < 60', () => {
    const out = computeEvaluationOutcome({
      drivingSkillScore: 90,
      teachingSkillScore: 55,
      trafficRulesScore: 95,
    });
    assert.equal(out.result, 'FAIL');
    assert.equal(out.overallScore, 80);
  });

  it('resolves FirstGear course fees accurately', () => {
    assert.equal(resolveCourse('TWO_WHEELER').feeInr, 3500);
    assert.equal(resolveCourse('CAR_LEARNER').feeInr, 7500);
    assert.equal(resolveCourse('CAR_PLUS_LICENCE').feeInr, 10500);
    assert.equal(resolveCourse('REFRESHER').feeInr, 700);
    assert.throws(() => resolveCourse('UNKNOWN_COURSE'));
  });
});

describe('Onboarding HTTP RBAC & validation guards', () => {
  it('rejects unauthenticated requests to protected lead routes with 401', async () => {
    const res = await request(app).get('/api/leads');
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'UNAUTHORIZED');
  });

  it('blocks FIELD_STAFF from leads, learner search, and enrollment creation (403)', async () => {
    const fieldToken = signToken('FIELD_STAFF');

    const leadsRes = await request(app)
      .get('/api/leads')
      .set('Authorization', `Bearer ${fieldToken}`);
    assert.equal(leadsRes.status, 403);

    const searchRes = await request(app)
      .get('/api/learners/search?q=patil')
      .set('Authorization', `Bearer ${fieldToken}`);
    assert.equal(searchRes.status, 403);

    const enrollRes = await request(app)
      .post('/api/enrollments/register/self')
      .set('Authorization', `Bearer ${fieldToken}`)
      .send({
        fullName: 'Test Learner',
        phone: '9823012345',
        vehicleType: 'CAR',
        courseCode: 'CAR_LEARNER',
      });
    assert.equal(enrollRes.status, 403);
  });

  it('blocks OFFICE_STAFF from field instructor evaluations (403)', async () => {
    const officeToken = signToken('OFFICE_STAFF');
    const res = await request(app)
      .post('/api/field/evaluations')
      .set('Authorization', `Bearer ${officeToken}`)
      .send({
        candidateName: 'Candidate A',
        candidatePhone: '9823011223',
        candidateEmail: 'a@example.com',
        vehicleSpecialization: 'CAR',
        drivingSkillScore: 80,
        teachingSkillScore: 80,
        trafficRulesScore: 80,
      });
    assert.equal(res.status, 403);
  });

  it('blocks CHILD account from e-sign mutations (403 read-only)', async () => {
    const learnerId = '22222222-2222-4222-8222-222222222222';
    const childToken = signToken('CHILD', '33333333-3333-4333-8333-333333333333', learnerId);

    const res = await request(app)
      .post('/api/documents/e-sign')
      .set('Authorization', `Bearer ${childToken}`)
      .send({
        learnerId,
        signedByName: 'Aarav Patil',
        signatureData: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"></svg>',
        consentAccepted: true,
      });
    assert.equal(res.status, 403);
  });

  it('blocks PARENT from reading another child documents (403)', async () => {
    const ownChildId = '22222222-2222-4222-8222-222222222222';
    const otherChildId = '44444444-4444-4444-8444-444444444444';
    const parentToken = signToken('PARENT', '55555555-5555-4555-8555-555555555555', ownChildId);

    const res = await request(app)
      .get(`/api/documents/${otherChildId}`)
      .set('Authorization', `Bearer ${parentToken}`);
    assert.equal(res.status, 403);
  });

  it('validates pickupAddress when pickupRequired is true on leads (400)', async () => {
    const officeToken = signToken('OFFICE_STAFF');
    const res = await request(app)
      .post('/api/leads')
      .set('Authorization', `Bearer ${officeToken}`)
      .send({
        fullName: 'Amit Joshi',
        phone: '9822098765',
        source: 'WHATSAPP',
        vehicleType: 'CAR',
        pickupRequired: true,
      });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('validates mandatory parent info on PARENT_CHILD registration (400)', async () => {
    const res = await request(app)
      .post('/api/enrollments/register/parent-child')
      .send({
        child: {
          fullName: 'Aarav Patil',
          phone: '9823044557',
          vehicleType: 'CAR',
          courseCode: 'CAR_PLUS_LICENCE',
        },
      });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  });

  it('returns 404 JSON on unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'ROUTE_NOT_FOUND');
  });
});
