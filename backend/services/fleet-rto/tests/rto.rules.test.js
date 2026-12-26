import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLLDates,
  computeReadiness,
  computeVehicleAlerts,
  enrichRtoApplication,
  suggestNextCourse,
  validateTestDateAgainstLL,
} from '../src/modules/rto/rto.rules.js';

test('computeLLDates calculates exact 30-day wait and 6-month LL expiry', () => {
  const { earliestTestDate, llExpiryDate } = computeLLDates('2026-01-10');
  assert.equal(earliestTestDate, '2026-02-09');
  assert.equal(llExpiryDate, '2026-07-10');
});

test('validateTestDateAgainstLL enforces 30-day wait and 6-month expiry', () => {
  // Day 29 => rejected
  assert.throws(
    () => validateTestDateAgainstLL('2026-01-10', '2026-02-08'),
    /minimum 30-day wait/i
  );
  // Day 30 => allowed
  assert.doesNotThrow(() => validateTestDateAgainstLL('2026-01-10', '2026-02-09'));
  // After 6-month expiry => rejected
  assert.throws(
    () => validateTestDateAgainstLL('2026-01-10', '2026-07-11'),
    /expires on 2026-07-10/i
  );
});

test('enrichRtoApplication flags expiring LL and eligible-for-test status', () => {
  const expiring = enrichRtoApplication(
    {
      stage: 'LL_ISSUED',
      ll_issued_date: '2026-06-15',
      earliest_test_date: '2026-07-15',
      ll_expiry_date: '2026-12-15',
    },
    '2026-12-01'
  );
  assert.equal(expiring.llExpiryAlert, 'EXPIRING_SOON');
  assert.equal(expiring.eligibleForTest, true);
  assert.equal(expiring.daysUntilLLExpiry, 14);

  const expired = enrichRtoApplication(
    {
      stage: 'WAITING_30_DAYS',
      ll_issued_date: '2026-01-01',
      earliest_test_date: '2026-01-31',
      ll_expiry_date: '2026-07-01',
    },
    '2026-08-01'
  );
  assert.equal(expired.llExpiryAlert, 'EXPIRED');
  assert.equal(expired.eligibleForTest, false);
});

test('computeVehicleAlerts flags expiring insurance, service due, and repeat breakdowns', () => {
  const alerts = computeVehicleAlerts(
    {
      insurance_expiry_date: '2026-12-30',
      puc_expiry_date: '2027-06-01',
      next_service_due_date: '2026-12-20',
      odometer_km: 24800,
      next_service_due_km: 25000,
      breakdown_count: 3,
    },
    '2026-12-26'
  );
  const codes = alerts.map((a) => a.code);
  assert.ok(codes.includes('INSURANCE_EXPIRING_SOON'));
  assert.ok(codes.includes('SERVICE_OVERDUE'));
  assert.ok(codes.includes('SERVICE_KM_DUE_SOON'));
  assert.ok(codes.includes('REPEAT_BREAKDOWN'));
});

test('computeReadiness tracks NOT_READY, ALMOST_READY, and READY thresholds', () => {
  assert.equal(computeReadiness([]).status, 'NOT_READY');
  assert.equal(computeReadiness([{ score_percent: 65, passed: true }]).status, 'ALMOST_READY');
  assert.equal(
    computeReadiness([
      { score_percent: 80, passed: true },
      { score_percent: 75, passed: true },
    ]).status,
    'READY'
  );
});

test('suggestNextCourse upsells logically after driving test PASS', () => {
  assert.equal(suggestNextCourse('TWO_WHEELER'), 'CAR_LEARNER');
  assert.equal(suggestNextCourse('CAR_LEARNER'), 'CAR_PLUS_LICENCE');
  assert.equal(suggestNextCourse('CAR_PLUS_LICENCE'), 'REFRESHER');
});
