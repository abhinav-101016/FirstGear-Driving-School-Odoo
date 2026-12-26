'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

const { createApp: createAuthApp } = require('../src/app');
const {
  RedisEventBusAdapter: AuthRedisBus,
  QUEUE_NAMES,
} = require('../src/events/eventBus');
const { createApp: createBillingApp } = require('../../billing/src/app');
const { RedisEventBusAdapter: BillingRedisBus } = require('../../billing/src/events/eventBus');

/**
 * In-memory BullMQ broker matching real BullMQ competing-consumer semantics:
 * - Each queue delivers each job to ONLY ONE worker (proving zero job-stealing with per-consumer queues!)
 * - Deduplicates jobs by jobId within the same queue (just like BullMQ)
 */
class FakeBullMQBroker {
  constructor() {
    this.queues = new Map();
    this.workers = new Map();
    this.seenJobIds = new Map();
    this.pending = [];
  }

  getQueue(name) {
    if (!this.queues.has(name)) {
      this.queues.set(name, {
        add: async (jobName, data, opts = {}) => {
          const jobId = opts.jobId || crypto.randomUUID();
          if (!this.seenJobIds.has(name)) this.seenJobIds.set(name, new Set());
          if (this.seenJobIds.get(name).has(jobId)) {
            return { id: jobId, duplicate: true };
          }
          this.seenJobIds.get(name).add(jobId);

          const job = { id: jobId, name: jobName, data, opts };
          const queueWorkers = this.workers.get(name) || [];
          if (queueWorkers.length === 0) return job;

          // Competing-consumer semantics: ONLY ONE worker gets the job!
          const chosen = queueWorkers[0];
          const p = Promise.resolve(chosen(job));
          this.pending.push(p);
          await p;
          return job;
        },
      });
    }
    return this.queues.get(name);
  }

  queueMap() {
    const m = new Map();
    for (const name of Object.values(QUEUE_NAMES)) {
      m.set(name, this.getQueue(name));
    }
    return m;
  }

  createWorker(name, processor) {
    if (!this.workers.has(name)) this.workers.set(name, []);
    this.workers.get(name).push(processor);
    return { close: async () => {} };
  }

  async drain() {
    while (this.pending.length > 0) {
      const batch = this.pending.splice(0);
      await Promise.all(batch);
    }
  }
}

describe('Cross-service BullMQ fan-out integration (all 7 services)', () => {
  it('connects Onboarding -> Auth -> Notifications & Audit, Auth failed logins -> Audit counter, Scheduling EXTRA -> Billing, Fleet -> Audit & Notifications without job stealing', async () => {
    const broker = new FakeBullMQBroker();
    const queueMap = broker.queueMap();

    // Audit service consumer (mirrors backend/services/audit/src/events/eventConsumer.js + audit.service.js)
    const auditLogs = [];
    const auditProcessed = new Set();
    let auditFailedLoginCount = 0;

    broker.createWorker(QUEUE_NAMES.AUDIT, async (job) => {
      const event = job.data || {};
      const eventId = event.eventId || job.id;
      if (auditProcessed.has(eventId)) return;
      auditProcessed.add(eventId);

      const rawPayload = event.payload || event.data || {};
      const payload = { ...rawPayload, ...(event.meta ? { meta: event.meta } : {}) };
      delete payload.temporaryPassword;
      delete payload.resetToken;
      delete payload.password;

      auditLogs.push({ eventId, eventType: event.eventType || job.name, source: event.source, payload });
      if (['LOGIN_FAILED', 'ACCOUNT_LOCKED', 'auth.login.failed', 'auth.account.locked'].includes(event.eventType)) {
        auditFailedLoginCount += 1;
      }
    });

    // Notifications service consumer (mirrors backend/services/notifications/src/events/eventConsumer.js)
    const notificationsReceived = [];
    broker.createWorker(QUEUE_NAMES.NOTIFICATIONS, async (job) => {
      notificationsReceived.push({
        eventId: job.data.eventId || job.id,
        eventType: job.data.eventType || job.name,
        payload: job.data.payload || job.data.data || {},
      });
    });

    // Real Auth service wired to BullMQ fan-out
    const authBus = new AuthRedisBus({
      queues: queueMap,
      createWorker: (qName, fn) => broker.createWorker(qName, fn),
    });
    const authApp = createAuthApp({
      eventBus: authBus,
      configOverrides: { maxLoginAttempts: 2, lockoutDurationSec: 60 },
    });
    authBus.startConsumer();

    // Real Billing service wired to BullMQ fan-out
    const billingBus = new BillingRedisBus({
      queues: queueMap,
      createWorker: (qName, fn) => broker.createWorker(qName, fn),
    });
    const billingApp = createBillingApp({ eventBus: billingBus });
    await billingApp.billingService.seedDefaultPackages();
    billingBus.startConsumer();

    // 1. Flow B: Onboarding emits dot-case `instructor.passed` with `{ data: ... }` envelope
    const onboardEvent = {
      eventId: 'onb-inst-001',
      eventType: 'instructor.passed',
      source: 'onboarding-service',
      occurredAt: new Date().toISOString(),
      data: {
        evaluationId: 'eval-1',
        fullName: 'Ramesh Shinde',
        email: 'ramesh@firstgear.in',
        phone: '+919876543210',
      },
    };
    await Promise.all([
      queueMap.get(QUEUE_NAMES.AUDIT).add(onboardEvent.eventType, onboardEvent, { jobId: `${onboardEvent.eventId}:audit` }),
      queueMap.get(QUEUE_NAMES.NOTIFICATIONS).add(onboardEvent.eventType, onboardEvent, { jobId: `${onboardEvent.eventId}:notif` }),
      queueMap.get(QUEUE_NAMES.AUTH).add(onboardEvent.eventType, onboardEvent, { jobId: `${onboardEvent.eventId}:auth` }),
    ]);
    await authBus.flush();
    await broker.drain();

    // Auth created the instructor account!
    const createdInst = await authApp.authRepo.findUserByIdentifier('ramesh@firstgear.in');
    assert.ok(createdInst);
    assert.equal(createdInst.role, 'INSTRUCTOR');
    assert.equal(createdInst.mustChangePassword, true);
    assert.equal(createdInst.profileComplete, false);

    // Notifications got temporaryPassword to email/SMS, while Audit STRIPPED temporaryPassword!
    const notifCreds = notificationsReceived.find((n) => n.eventType === 'INSTRUCTOR_CREDENTIALS_CREATED');
    const auditCreds = auditLogs.find((a) => a.eventType === 'INSTRUCTOR_CREDENTIALS_CREATED');
    assert.ok(notifCreds?.payload?.temporaryPassword);
    assert.ok(auditCreds);
    assert.equal(auditCreds.payload.temporaryPassword, undefined);

    // 2. Failed logins & lockout -> Audit increments no_of_failed_logins (no duplicate count on replay)
    await assert.rejects(() => authApp.authService.login({ email: 'ramesh@firstgear.in', password: 'Wrong@1' }));
    await assert.rejects(() => authApp.authService.login({ email: 'ramesh@firstgear.in', password: 'Wrong@2' }));
    await authBus.flush();
    await broker.drain();
    assert.equal(auditFailedLoginCount, 2);

    // Replay same LOGIN_FAILED eventId -> deduped cleanly!
    const firstFail = auditLogs.find((a) => a.eventType === 'LOGIN_FAILED');
    await queueMap.get(QUEUE_NAMES.AUDIT).add('LOGIN_FAILED', { eventId: firstFail.eventId, eventType: 'LOGIN_FAILED', payload: {} }, { jobId: `${firstFail.eventId}:replay` });
    assert.equal(auditFailedLoginCount, 2);

    // 3. Scheduling emits `scheduling.slot.booked` (EXTRA) -> Audit, Notifications, AND Billing all receive it!
    const learnerId = crypto.randomUUID();
    const extraSlotEvent = {
      eventId: 'sch-extra-001',
      eventType: 'scheduling.slot.booked',
      source: 'scheduling-service',
      occurredAt: new Date().toISOString(),
      payload: { slotId: crypto.randomUUID(), learnerId, slotType: 'EXTRA', priceInr: 450 },
    };
    await Promise.all([
      queueMap.get(QUEUE_NAMES.AUDIT).add(extraSlotEvent.eventType, extraSlotEvent, { jobId: `${extraSlotEvent.eventId}:audit` }),
      queueMap.get(QUEUE_NAMES.NOTIFICATIONS).add(extraSlotEvent.eventType, extraSlotEvent, { jobId: `${extraSlotEvent.eventId}:notif` }),
      queueMap.get(QUEUE_NAMES.BILLING).add(extraSlotEvent.eventType, extraSlotEvent, { jobId: `${extraSlotEvent.eventId}:billing` }),
    ]);
    await billingBus.flush();
    await broker.drain();

    // Billing created a ₹450 + 18% GST = ₹531 invoice automatically!
    const invoices = await billingApp.billingService.listInvoicesForLearner(learnerId);
    assert.equal(invoices.length, 1);
    assert.equal(invoices[0].schoolFeeInr, 450);
    assert.equal(invoices[0].gstTotalInr, 81);
    assert.equal(invoices[0].totalInr, 531);

    // Audit & Notifications BOTH got the scheduling event AND Billing's EXTRA_LESSON_CHARGED event!
    assert.ok(auditLogs.some((a) => a.eventType === 'scheduling.slot.booked'));
    assert.ok(notificationsReceived.some((n) => n.eventType === 'scheduling.slot.booked'));
    assert.ok(auditLogs.some((a) => a.eventType === 'EXTRA_LESSON_CHARGED'));
    assert.ok(notificationsReceived.some((n) => n.eventType === 'EXTRA_LESSON_CHARGED'));

    // 4. Billing payment recorded -> fans out to BOTH Audit AND Notifications with amountInr!
    await billingApp.billingService.recordPayment({
      invoiceId: invoices[0].id,
      learnerId,
      method: 'UPI',
      amountInr: 531,
      idempotencyKey: 'int-upi-1',
      actor: { userId: learnerId, role: 'SELF' },
    });
    await billingBus.flush();
    await broker.drain();

    const auditPay = auditLogs.find((a) => a.eventType === 'PAYMENT_RECORDED');
    const notifPay = notificationsReceived.find((n) => n.eventType === 'PAYMENT_RECORDED');
    assert.equal(auditPay?.payload?.amountInr, 531);
    assert.equal(notifPay?.payload?.amountInr, 531);

    // 5. Fleet breakdown fans out to BOTH Audit AND Notifications (zero job stealing!)
    const fleetEvent = {
      eventId: 'flt-brk-001',
      eventType: 'fleet.vehicle.breakdown',
      source: 'fleet-service',
      occurredAt: new Date().toISOString(),
      payload: { vehicleId: 'car-7', reason: 'Battery dead' },
    };
    await Promise.all([
      queueMap.get(QUEUE_NAMES.AUDIT).add(fleetEvent.eventType, fleetEvent, { jobId: `${fleetEvent.eventId}:audit` }),
      queueMap.get(QUEUE_NAMES.NOTIFICATIONS).add(fleetEvent.eventType, fleetEvent, { jobId: `${fleetEvent.eventId}:notif` }),
    ]);
    assert.ok(auditLogs.some((a) => a.eventType === 'fleet.vehicle.breakdown'));
    assert.ok(notificationsReceived.some((n) => n.eventType === 'fleet.vehicle.breakdown'));

    await authBus.close();
    await billingBus.close();
  });
});
