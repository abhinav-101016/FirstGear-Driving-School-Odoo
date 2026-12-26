'use strict';

const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, SAMPLE_SIGNUP_DOCS, SAMPLE_PDF_B64 } = require('./helpers');

describe('Signup documents & Instructor driving licence vault', () => {
  let ctx;

  beforeEach(async () => {
    ctx = await startTestApp();
  });

  afterEach(async () => {
    await ctx.close();
  });

  it('requires ID_PROOF and ADDRESS_PROOF during SELF and PARENT_CHILD signup', async () => {
    const missingSelf = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: { email: 'nodocs@firstgear.in', phone: '+919811111101', fullName: 'No Docs', password: 'StrongPassword@1' },
    });
    assert.equal(missingSelf.status, 400);
    assert.equal(missingSelf.body.error.code, 'DOCUMENTS_REQUIRED');
    assert.equal(await ctx.app.authRepo.findUserByIdentifier('nodocs@firstgear.in'), null);

    // Only ID_PROOF (missing ADDRESS_PROOF) -> rejected
    const partialSelf = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: {
        email: 'partial@firstgear.in',
        phone: '+919811111102',
        fullName: 'Partial Docs',
        password: 'StrongPassword@1',
        documents: [SAMPLE_SIGNUP_DOCS[0]],
      },
    });
    assert.equal(partialSelf.status, 400);
    assert.equal(partialSelf.body.error.code, 'DOCUMENTS_REQUIRED');

    // Invalid file type (.exe) -> rejected
    const badMime = await ctx.request('POST', '/api/v1/auth/register/self', {
      body: {
        email: 'badmime@firstgear.in',
        phone: '+919811111103',
        fullName: 'Bad Mime',
        password: 'StrongPassword@1',
        documents: [
          { docType: 'ID_PROOF', fileName: 'evil.exe', mimeType: 'application/x-msdownload', contentBase64: SAMPLE_PDF_B64 },
          SAMPLE_SIGNUP_DOCS[1],
        ],
      },
    });
    assert.equal(badMime.status, 400);
    assert.equal(badMime.body.error.code, 'INVALID_FILE_TYPE');

    // Missing child docs in parent-child signup -> parent NOT created
    const missingChildDocs = await ctx.request('POST', '/api/v1/auth/register/parent-child', {
      body: {
        parent: { email: 'p.nodoc@firstgear.in', phone: '+919811111104', fullName: 'Parent NoDoc', password: 'ParentPassword@1' },
        child: { email: 'c.nodoc@firstgear.in', phone: '+919811111105', fullName: 'Child NoDoc', password: 'ChildPassword@1' },
      },
    });
    assert.equal(missingChildDocs.status, 400);
    assert.equal(missingChildDocs.body.error.code, 'DOCUMENTS_REQUIRED');
    assert.equal(await ctx.app.authRepo.findUserByIdentifier('p.nodoc@firstgear.in'), null);
  });

  it('stores signup docs, allows Instructor driving licence upload with metadata, enforces RBAC & verification', async () => {
    const p = await ctx.seedAllPersonas();

    // Self A sees own 2 signup docs; Self B cannot read Self A's docs
    const ownDocs = await ctx.request('GET', `/api/v1/auth/users/${p.selfA.user.id}/documents`, { token: p.selfA.token });
    assert.equal(ownDocs.status, 200);
    assert.equal(ownDocs.body.documents.length, 2);
    assert.equal(ownDocs.body.documents[0].verified, false);

    assert.equal(
      (await ctx.request('GET', `/api/v1/auth/users/${p.selfA.user.id}/documents`, { token: p.selfB.token })).status,
      403
    );

    // Parent A can read Child A's docs; Parent B cannot
    assert.equal(
      (await ctx.request('GET', `/api/v1/auth/users/${p.childA.user.id}/documents`, { token: p.parentA.token })).status,
      200
    );
    assert.equal(
      (await ctx.request('GET', `/api/v1/auth/users/${p.childA.user.id}/documents`, { token: p.parentB.token })).status,
      403
    );

    // Instructor driving licence requires docNumber + expiryDate
    const missingMeta = await ctx.request('POST', `/api/v1/auth/users/${p.instructorA.user.id}/documents`, {
      token: p.instructorA.token,
      body: {
        docType: 'DRIVING_LICENCE',
        fileName: 'dl.pdf',
        mimeType: 'application/pdf',
        contentBase64: SAMPLE_PDF_B64,
      },
    });
    assert.equal(missingMeta.status, 400);
    assert.equal(missingMeta.body.error.code, 'LICENCE_NUMBER_REQUIRED');

    // Valid Instructor driving licence upload succeeds
    const dlUpload = await ctx.request('POST', `/api/v1/auth/users/${p.instructorA.user.id}/documents`, {
      token: p.instructorA.token,
      body: {
        docType: 'DRIVING_LICENCE',
        docNumber: 'MH12 20200012345',
        expiryDate: '2035-06-30',
        fileName: 'instructor-dl.pdf',
        mimeType: 'application/pdf',
        contentBase64: SAMPLE_PDF_B64,
      },
    });
    assert.equal(dlUpload.status, 201);
    assert.equal(dlUpload.body.document.docType, 'DRIVING_LICENCE');
    assert.equal(dlUpload.body.document.docNumber, 'MH12 20200012345');
    assert.equal(dlUpload.body.document.expiryDate, '2035-06-30');
    assert.ok(dlUpload.body.document.checksumSha256);

    // Instructor B cannot upload onto Instructor A
    assert.equal(
      (await ctx.request('POST', `/api/v1/auth/users/${p.instructorA.user.id}/documents`, {
        token: p.instructorB.token,
        body: {
          docType: 'DRIVING_LICENCE',
          docNumber: 'MH12 9999999',
          expiryDate: '2035-06-30',
          fileName: 'fake.pdf',
          mimeType: 'application/pdf',
          contentBase64: SAMPLE_PDF_B64,
        },
      })).status,
      403
    );

    // Only ADMIN / OFFICE_STAFF can verify documents
    assert.equal(
      (await ctx.request('PATCH', `/api/v1/auth/admin/documents/${dlUpload.body.document.id}/verify`, {
        token: p.instructorA.token,
        body: { verified: true },
      })).status,
      403
    );
    const verified = await ctx.request('PATCH', `/api/v1/auth/admin/documents/${dlUpload.body.document.id}/verify`, {
      token: p.officeStaff.token,
      body: { verified: true },
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.document.verified, true);
  });
});
