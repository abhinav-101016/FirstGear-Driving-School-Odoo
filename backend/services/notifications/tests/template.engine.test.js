import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBackoffSeconds,
  isChannelAllowed,
  mapDomainEventToNotifications,
  renderTemplate,
} from '../src/modules/templates/template.engine.js';

test('renderTemplate interpolates variables safely and blanks missing keys', () => {
  const out = renderTemplate(
    'Hello {{name}}, lesson at {{startTime}} ({{missing}})',
    { name: 'Aarav', startTime: '06:15' }
  );
  assert.equal(out, 'Hello Aarav, lesson at 06:15 ()');
});

test('isChannelAllowed respects per-user opt-out preferences', () => {
  assert.equal(isChannelAllowed('SMS', null), true);
  assert.equal(isChannelAllowed('SMS', { sms_opt_in: false, whatsapp_opt_in: true }), false);
  assert.equal(isChannelAllowed('WHATSAPP', { sms_opt_in: false, whatsapp_opt_in: true }), true);
  assert.equal(isChannelAllowed('EMAIL', { email_opt_in: false }), false);
});

test('mapDomainEventToNotifications schedules day-before reminder on enrollment.created', () => {
  const { jobs, reminders } = mapDomainEventToNotifications({
    eventType: 'scheduling.enrollment.created',
    payload: {
      enrollmentId: 'ENR-1',
      learnerId: 'LRN-1002',
      learnerName: 'Ananya',
      courseType: 'CAR_LEARNER',
      totalLessons: 20,
      startDate: '2027-01-10',
      startTime: '07:00',
    },
  });
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].templateCode, 'ENROLLMENT_CONFIRMED');
  assert.equal(reminders.length, 1);
  assert.equal(reminders[0].reminderType, 'LESSON_DAY_BEFORE');
});

test('mapDomainEventToNotifications maps breakdown & RTO outcomes accurately', () => {
  const brk = mapDomainEventToNotifications({
    eventType: 'fleet.vehicle.breakdown',
    payload: { vehicleId: 'CAR-07', date: '2026-12-26', reason: "Won't start", breakdownCount: 3 },
  });
  assert.equal(brk.jobs[0].channel, 'IN_APP');
  assert.equal(brk.jobs[0].priority, 'HIGH');

  const pass = mapDomainEventToNotifications({
    eventType: 'fleet.rto.test_passed',
    payload: { learnerId: 'LRN-1001', nextCourseOffered: 'REFRESHER' },
  });
  assert.equal(pass.jobs[0].templateCode, 'RTO_PASS_REVIEW_UPSELL');

  const fail = mapDomainEventToNotifications({
    eventType: 'fleet.rto.test_failed',
    payload: { learnerId: 'LRN-1001', extraLessonsRecommended: 3 },
  });
  assert.equal(fail.jobs[0].templateCode, 'RTO_FAIL_RETEST_PROMPT');
});

test('mapDomainEventToNotifications schedules LL expiry reminders 2 days before and on expiry date', () => {
  const { reminders } = mapDomainEventToNotifications({
    eventType: 'fleet.rto.stage_updated',
    payload: {
      applicationId: 'APP-1',
      learnerId: 'LRN-1002',
      learnerName: 'Ananya',
      learnerPhone: '+919822099002',
      stage: 'WAITING_30_DAYS',
      llExpiryDate: '2027-07-10',
    },
  });
  assert.equal(reminders.length, 2);
  assert.equal(reminders[0].reminderType, 'RTO_LL_EXPIRY_2_DAYS');
  assert.equal(reminders[0].sendAt, '2027-07-08T03:30:00.000Z');
  assert.equal(reminders[1].reminderType, 'RTO_LL_EXPIRY_TODAY');
  assert.equal(reminders[1].sendAt, '2027-07-10T03:30:00.000Z');

  // Skips reminders when learner already passed or got DL
  const passed = mapDomainEventToNotifications({
    eventType: 'fleet.rto.stage_updated',
    payload: { learnerId: 'LRN-1002', stage: 'TEST_PASSED', llExpiryDate: '2027-07-10' },
  });
  assert.equal(passed.reminders.length, 0);
});

test('computeBackoffSeconds scales exponentially and caps at 3600s', () => {
  assert.equal(computeBackoffSeconds(1), 60);
  assert.equal(computeBackoffSeconds(3), 240);
  assert.equal(computeBackoffSeconds(12), 3600);
});
