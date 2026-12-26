import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateVehicleDocument,
  computeExpiryStatus,
} from '../src/modules/fleet/vehicleDocuments.utils.js';

const SAMPLE_PDF_B64 = Buffer.from('%PDF-1.4\n%FirstGear RC copy\n').toString('base64');

describe('Vehicle documents validation & no-queue expiry alerts', () => {
  it('validates base64 and dataUrl documents with SHA-256 checksum (matching Auth format)', () => {
    const doc = validateVehicleDocument({
      docType: 'RC',
      docNumber: 'MH12AB1234',
      issueDate: '2024-01-01',
      expiryDate: '2039-01-01',
      fileName: 'car-7-rc.pdf',
      mimeType: 'application/pdf',
      contentBase64: SAMPLE_PDF_B64,
    });
    assert.equal(doc.docType, 'RC');
    assert.equal(doc.docNumber, 'MH12AB1234');
    assert.equal(doc.fileSizeBytes > 0, true);
    assert.equal(doc.checksumSha256.length, 64);

    const fromDataUrl = validateVehicleDocument({
      docType: 'INSURANCE',
      policyOrDocNumber: 'POL-2026-007',
      expiryDate: '2027-01-05',
      fileName: 'insurance.png',
      dataUrl: `data:image/png;base64,${Buffer.from('fakepng').toString('base64')}`,
    });
    assert.equal(fromDataUrl.docType, 'INSURANCE');
    assert.equal(fromDataUrl.docNumber, 'POL-2026-007');
    assert.equal(fromDataUrl.mimeType, 'image/png');
  });

  it('rejects invalid docType, unsupported mimeType, and expiryDate before issueDate', () => {
    assert.throws(
      () => validateVehicleDocument({ docType: 'PASSPORT', fileName: 'x.pdf', mimeType: 'application/pdf', contentBase64: SAMPLE_PDF_B64 }),
      (err) => err.code === 'INVALID_DOC_TYPE'
    );
    assert.throws(
      () => validateVehicleDocument({ docType: 'PUC', fileName: 'x.exe', mimeType: 'application/x-msdownload', contentBase64: SAMPLE_PDF_B64 }),
      (err) => err.code === 'INVALID_FILE_TYPE'
    );
    assert.throws(
      () => validateVehicleDocument({
        docType: 'FITNESS',
        issueDate: '2027-01-10',
        expiryDate: '2026-01-10',
        fileName: 'fit.pdf',
        mimeType: 'application/pdf',
        contentBase64: SAMPLE_PDF_B64,
      }),
      (err) => err.code === 'INVALID_DATE_RANGE'
    );
  });

  it('computes live expiry status without BullMQ or cron queues', () => {
    assert.deepEqual(computeExpiryStatus('2026-12-20', '2026-12-27'), { daysRemaining: -7, expiryStatus: 'EXPIRED' });
    assert.deepEqual(computeExpiryStatus('2027-01-02', '2026-12-27'), { daysRemaining: 6, expiryStatus: 'DUE_SOON_7D' });
    assert.deepEqual(computeExpiryStatus('2027-01-20', '2026-12-27'), { daysRemaining: 24, expiryStatus: 'DUE_SOON_30D' });
    assert.deepEqual(computeExpiryStatus('2027-06-01', '2026-12-27'), { daysRemaining: 156, expiryStatus: 'VALID' });
    assert.deepEqual(computeExpiryStatus(null, '2026-12-27'), { daysRemaining: null, expiryStatus: 'NO_EXPIRY' });
  });
});
