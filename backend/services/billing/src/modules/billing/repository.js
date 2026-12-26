'use strict';

const crypto = require('node:crypto');
const { ConflictError } = require('../../utils/errors');

function clone(v) {
  return v === null || v === undefined ? v : structuredClone(v);
}

/**
 * Strict in-memory repository implementing the exact constraints and transactional
 * semantics of migrations/001_billing.sql (schema: billing.*).
 */
class InMemoryBillingRepository {
  constructor() {
    this.packages = new Map();
    this.invoices = new Map();
    this.payments = new Map();
    this.payouts = new Map();
    this.processedEvents = new Map();
    this.invoiceSequence = 0;
    this._txDepth = 0;
  }

  _snapshot() {
    return {
      packages: clone(this.packages),
      invoices: clone(this.invoices),
      payments: clone(this.payments),
      payouts: clone(this.payouts),
      processedEvents: clone(this.processedEvents),
      invoiceSequence: this.invoiceSequence,
    };
  }

  _restore(snap) {
    this.packages = snap.packages;
    this.invoices = snap.invoices;
    this.payments = snap.payments;
    this.payouts = snap.payouts;
    this.processedEvents = snap.processedEvents;
    this.invoiceSequence = snap.invoiceSequence;
  }

  async withTransaction(fn) {
    const snap = this._txDepth === 0 ? this._snapshot() : null;
    this._txDepth += 1;
    try {
      const result = await fn(this);
      this._txDepth -= 1;
      return result;
    } catch (err) {
      this._txDepth -= 1;
      if (snap) this._restore(snap);
      throw err;
    }
  }

  // --- packages ---

  async createPackage(data) {
    for (const existing of this.packages.values()) {
      if (existing.code === data.code) {
        throw new ConflictError(`Package code '${data.code}' already exists`, 'PACKAGE_CODE_EXISTS');
      }
    }
    const now = new Date().toISOString();
    const pkg = {
      id: data.id || crypto.randomUUID(),
      code: data.code,
      name: data.name,
      description: data.description || null,
      vehicleType: data.vehicleType,
      lessonCount: data.lessonCount,
      lessonDurationMin: data.lessonDurationMin,
      isPerLesson: Boolean(data.isPerLesson),
      schoolFeePaise: data.schoolFeePaise,
      rtoFeePaise: data.rtoFeePaise ?? 0,
      extraLessonFeePaise: data.extraLessonFeePaise ?? 45000,
      gstRateBps: data.gstRateBps ?? 1800,
      gstMode: data.gstMode || 'EXCLUSIVE',
      isActive: data.isActive ?? true,
      createdAt: now,
      updatedAt: now,
    };
    this.packages.set(pkg.id, pkg);
    return clone(pkg);
  }

  async findPackageById(id) {
    return clone(this.packages.get(id) || null);
  }

  async findPackageByCode(code) {
    for (const pkg of this.packages.values()) {
      if (pkg.code === code) return clone(pkg);
    }
    return null;
  }

  async listPackages({ includeInactive = false } = {}) {
    return [...this.packages.values()]
      .filter((p) => includeInactive || p.isActive)
      .sort((a, b) => a.schoolFeePaise - b.schoolFeePaise)
      .map(clone);
  }

  async updatePackage(id, patch) {
    const pkg = this.packages.get(id);
    if (!pkg) return null;
    const allowed = [
      'name',
      'description',
      'schoolFeePaise',
      'rtoFeePaise',
      'extraLessonFeePaise',
      'gstRateBps',
      'gstMode',
      'isActive',
      'lessonCount',
      'lessonDurationMin',
    ];
    for (const key of allowed) {
      if (patch[key] !== undefined) pkg[key] = patch[key];
    }
    pkg.updatedAt = new Date().toISOString();
    return clone(pkg);
  }

  // --- invoices ---

  async nextInvoiceSeq() {
    this.invoiceSequence += 1;
    return this.invoiceSequence;
  }

  async createInvoice(data) {
    for (const existing of this.invoices.values()) {
      if (existing.invoiceNumber === data.invoiceNumber) {
        throw new ConflictError(`Invoice number '${data.invoiceNumber}' already exists`, 'INVOICE_NUMBER_EXISTS');
      }
    }
    const now = new Date().toISOString();
    const invoice = {
      id: data.id || crypto.randomUUID(),
      invoiceNumber: data.invoiceNumber,
      learnerId: data.learnerId,
      payerUserId: data.payerUserId || null,
      packageId: data.packageId || null,
      enrollmentId: data.enrollmentId || null,
      slotId: data.slotId || null,
      invoiceType: data.invoiceType,
      status: data.status || 'ISSUED',
      description: data.description,
      lineItems: clone(data.lineItems || []),
      billingName: data.billingName || null,
      billingPhone: data.billingPhone || null,
      billingEmail: data.billingEmail || null,
      billingGstin: data.billingGstin || null,
      placeOfSupply: data.placeOfSupply || '27',
      isInterstate: Boolean(data.isInterstate),
      sacCode: data.sacCode || '999293',
      gstMode: data.gstMode || 'EXCLUSIVE',
      gstRateBps: data.gstRateBps,
      schoolFeePaise: data.schoolFeePaise,
      cgstPaise: data.cgstPaise,
      sgstPaise: data.sgstPaise,
      igstPaise: data.igstPaise,
      gstTotalPaise: data.gstTotalPaise,
      rtoFeePaise: data.rtoFeePaise,
      totalPaise: data.totalPaise,
      paidPaise: data.paidPaise ?? 0,
      balanceDuePaise: data.balanceDuePaise ?? data.totalPaise,
      dueDate: data.dueDate || null,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      createdBy: data.createdBy || null,
      createdAt: data.createdAt || now,
      updatedAt: now,
    };
    this.invoices.set(invoice.id, invoice);
    return clone(invoice);
  }

  async findInvoiceById(id) {
    return clone(this.invoices.get(id) || null);
  }

  async listInvoices({ learnerId = null, status = null, invoiceType = null, from = null, to = null } = {}) {
    return [...this.invoices.values()]
      .filter((inv) => {
        if (learnerId && inv.learnerId !== learnerId) return false;
        if (status && inv.status !== status) return false;
        if (invoiceType && inv.invoiceType !== invoiceType) return false;
        if (from && inv.createdAt < from) return false;
        if (to && inv.createdAt > to) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async updateInvoice(id, patch) {
    const inv = this.invoices.get(id);
    if (!inv) return null;
    const allowed = ['status', 'paidPaise', 'balanceDuePaise', 'voidReason', 'voidedBy', 'voidedAt', 'dueDate'];
    for (const key of allowed) {
      if (patch[key] !== undefined) inv[key] = patch[key];
    }
    inv.updatedAt = new Date().toISOString();
    return clone(inv);
  }

  // --- payments ---

  async createPayment(data) {
    if (data.idempotencyKey) {
      for (const existing of this.payments.values()) {
        if (existing.idempotencyKey === data.idempotencyKey) {
          throw new ConflictError('Duplicate idempotency key', 'IDEMPOTENCY_CONFLICT');
        }
      }
    }
    const payment = {
      id: data.id || crypto.randomUUID(),
      invoiceId: data.invoiceId,
      learnerId: data.learnerId,
      recordedBy: data.recordedBy || null,
      payerRole: data.payerRole || null,
      method: data.method,
      amountPaise: data.amountPaise,
      reference: data.reference || null,
      notes: data.notes || null,
      idempotencyKey: data.idempotencyKey || null,
      status: 'COMPLETED',
      refundReason: null,
      refundedBy: null,
      refundedAt: null,
      createdAt: data.createdAt || new Date().toISOString(),
    };
    this.payments.set(payment.id, payment);
    return clone(payment);
  }

  async findPaymentById(id) {
    return clone(this.payments.get(id) || null);
  }

  async findPaymentByIdempotencyKey(key) {
    if (!key) return null;
    for (const payment of this.payments.values()) {
      if (payment.idempotencyKey === key) return clone(payment);
    }
    return null;
  }

  async listPayments({ invoiceId = null, learnerId = null, method = null, status = null, from = null, to = null } = {}) {
    return [...this.payments.values()]
      .filter((pay) => {
        if (invoiceId && pay.invoiceId !== invoiceId) return false;
        if (learnerId && pay.learnerId !== learnerId) return false;
        if (method && pay.method !== method) return false;
        if (status && pay.status !== status) return false;
        if (from && pay.createdAt < from) return false;
        if (to && pay.createdAt > to) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async updatePayment(id, patch) {
    const pay = this.payments.get(id);
    if (!pay) return null;
    const allowed = ['status', 'refundReason', 'refundedBy', 'refundedAt'];
    for (const key of allowed) {
      if (patch[key] !== undefined) pay[key] = patch[key];
    }
    return clone(pay);
  }

  // --- instructor_payouts ---

  async createPayout(data) {
    for (const existing of this.payouts.values()) {
      if (
        existing.instructorId === data.instructorId &&
        existing.periodStart === data.periodStart &&
        existing.periodEnd === data.periodEnd
      ) {
        throw new ConflictError(
          `Payout already exists for instructor '${data.instructorId}' for ${data.periodStart} to ${data.periodEnd}`,
          'DUPLICATE_PAYOUT_PERIOD'
        );
      }
    }
    const now = new Date().toISOString();
    const payout = {
      id: data.id || crypto.randomUUID(),
      instructorId: data.instructorId,
      periodStart: data.periodStart,
      periodEnd: data.periodEnd,
      lessonsTaught: data.lessonsTaught ?? 0,
      totalMinutes: data.totalMinutes,
      hourlyRatePaise: data.hourlyRatePaise,
      grossPaise: data.grossPaise,
      deductionsPaise: data.deductionsPaise ?? 0,
      netPaise: data.netPaise,
      status: 'PENDING',
      paymentMethod: null,
      paymentRef: null,
      notes: data.notes || null,
      createdBy: data.createdBy || null,
      approvedBy: null,
      approvedAt: null,
      paidBy: null,
      paidAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.payouts.set(payout.id, payout);
    return clone(payout);
  }

  async findPayoutById(id) {
    return clone(this.payouts.get(id) || null);
  }

  async listPayouts({ instructorId = null, status = null } = {}) {
    return [...this.payouts.values()]
      .filter((p) => {
        if (instructorId && p.instructorId !== instructorId) return false;
        if (status && p.status !== status) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(clone);
  }

  async updatePayout(id, patch) {
    const payout = this.payouts.get(id);
    if (!payout) return null;
    const allowed = ['status', 'approvedBy', 'approvedAt', 'paidBy', 'paidAt', 'paymentMethod', 'paymentRef', 'notes'];
    for (const key of allowed) {
      if (patch[key] !== undefined) payout[key] = patch[key];
    }
    payout.updatedAt = new Date().toISOString();
    return clone(payout);
  }

  // --- processed_events ---

  async hasProcessedEvent(eventId) {
    return this.processedEvents.has(eventId);
  }

  async markEventProcessed(eventId, eventType) {
    this.processedEvents.set(eventId, {
      eventId,
      eventType,
      processedAt: new Date().toISOString(),
    });
  }
}

/**
 * PostgreSQL repository adapter matching migrations/001_billing.sql (schema: billing.*).
 */
class PgBillingRepository {
  constructor(pool, client = null) {
    this.pool = pool;
    this.client = client || pool;
  }

  async withTransaction(fn) {
    if (this.client !== this.pool) return fn(this);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(new PgBillingRepository(this.pool, client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async createPackage(data) {
    try {
      const { rows } = await this.client.query(
        `INSERT INTO billing.packages
          (code, name, description, vehicle_type, lesson_count, lesson_duration_min, is_per_lesson,
           school_fee_paise, rto_fee_paise, extra_lesson_fee_paise, gst_rate_bps, gst_mode, is_active)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING *`,
        [
          data.code,
          data.name,
          data.description || null,
          data.vehicleType,
          data.lessonCount,
          data.lessonDurationMin,
          Boolean(data.isPerLesson),
          data.schoolFeePaise,
          data.rtoFeePaise ?? 0,
          data.extraLessonFeePaise ?? 45000,
          data.gstRateBps ?? 1800,
          data.gstMode || 'EXCLUSIVE',
          data.isActive ?? true,
        ]
      );
      return PgBillingRepository._mapPackage(rows[0]);
    } catch (err) {
      if (err && err.code === '23505') {
        throw new ConflictError(`Package code '${data.code}' already exists`, 'PACKAGE_CODE_EXISTS');
      }
      throw err;
    }
  }

  async findPackageById(id) {
    const { rows } = await this.client.query(`SELECT * FROM billing.packages WHERE id = $1`, [id]);
    return PgBillingRepository._mapPackage(rows[0]);
  }

  async findPackageByCode(code) {
    const { rows } = await this.client.query(`SELECT * FROM billing.packages WHERE code = $1`, [code]);
    return PgBillingRepository._mapPackage(rows[0]);
  }

  async listPackages({ includeInactive = false } = {}) {
    const whereSql = includeInactive ? '' : 'WHERE is_active = TRUE';
    const { rows } = await this.client.query(
      `SELECT * FROM billing.packages ${whereSql} ORDER BY school_fee_paise ASC`
    );
    return rows.map(PgBillingRepository._mapPackage);
  }

  async updatePackage(id, patch) {
    const colMap = {
      name: 'name',
      description: 'description',
      schoolFeePaise: 'school_fee_paise',
      rtoFeePaise: 'rto_fee_paise',
      extraLessonFeePaise: 'extra_lesson_fee_paise',
      gstRateBps: 'gst_rate_bps',
      gstMode: 'gst_mode',
      isActive: 'is_active',
      lessonCount: 'lesson_count',
      lessonDurationMin: 'lesson_duration_min',
    };
    const sets = [];
    const params = [id];
    for (const [k, col] of Object.entries(colMap)) {
      if (patch[k] !== undefined) {
        params.push(patch[k]);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (!sets.length) return this.findPackageById(id);
    const { rows } = await this.client.query(
      `UPDATE billing.packages SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params
    );
    return PgBillingRepository._mapPackage(rows[0]);
  }

  // --- invoices ---

  async nextInvoiceSeq() {
    const { rows } = await this.client.query(
      `SELECT COALESCE(COUNT(*), 0)::int + 1 AS seq FROM billing.invoices`
    );
    return rows[0].seq;
  }

  async createInvoice(data) {
    try {
      const { rows } = await this.client.query(
        `INSERT INTO billing.invoices
          (invoice_number, learner_id, payer_user_id, package_id, enrollment_id, slot_id,
           invoice_type, status, description, line_items, billing_name, billing_phone,
           billing_email, billing_gstin, place_of_supply, is_interstate, sac_code, gst_mode,
           gst_rate_bps, school_fee_paise, cgst_paise, sgst_paise, igst_paise, gst_total_paise,
           rto_fee_paise, total_paise, paid_paise, balance_due_paise, due_date, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30)
         RETURNING *`,
        [
          data.invoiceNumber,
          data.learnerId,
          data.payerUserId || null,
          data.packageId || null,
          data.enrollmentId || null,
          data.slotId || null,
          data.invoiceType,
          data.status || 'ISSUED',
          data.description,
          JSON.stringify(data.lineItems || []),
          data.billingName || null,
          data.billingPhone || null,
          data.billingEmail || null,
          data.billingGstin || null,
          data.placeOfSupply || '27',
          Boolean(data.isInterstate),
          data.sacCode || '999293',
          data.gstMode || 'EXCLUSIVE',
          data.gstRateBps,
          data.schoolFeePaise,
          data.cgstPaise,
          data.sgstPaise,
          data.igstPaise,
          data.gstTotalPaise,
          data.rtoFeePaise,
          data.totalPaise,
          data.paidPaise ?? 0,
          data.balanceDuePaise ?? data.totalPaise,
          data.dueDate || null,
          data.createdBy || null,
        ]
      );
      return PgBillingRepository._mapInvoice(rows[0]);
    } catch (err) {
      if (err && err.code === '23505') {
        throw new ConflictError(`Invoice number '${data.invoiceNumber}' already exists`, 'INVOICE_NUMBER_EXISTS');
      }
      throw err;
    }
  }

  async findInvoiceById(id) {
    const { rows } = await this.client.query(`SELECT * FROM billing.invoices WHERE id = $1`, [id]);
    return PgBillingRepository._mapInvoice(rows[0]);
  }

  async listInvoices({ learnerId = null, status = null, invoiceType = null, from = null, to = null } = {}) {
    const where = [];
    const params = [];
    if (learnerId) { params.push(learnerId); where.push(`learner_id = $${params.length}`); }
    if (status) { params.push(status); where.push(`status = $${params.length}`); }
    if (invoiceType) { params.push(invoiceType); where.push(`invoice_type = $${params.length}`); }
    if (from) { params.push(from); where.push(`created_at >= $${params.length}`); }
    if (to) { params.push(to); where.push(`created_at <= $${params.length}`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await this.client.query(
      `SELECT * FROM billing.invoices ${whereSql} ORDER BY created_at DESC`,
      params
    );
    return rows.map(PgBillingRepository._mapInvoice);
  }

  async updateInvoice(id, patch) {
    const colMap = {
      status: 'status',
      paidPaise: 'paid_paise',
      balanceDuePaise: 'balance_due_paise',
      voidReason: 'void_reason',
      voidedBy: 'voided_by',
      voidedAt: 'voided_at',
      dueDate: 'due_date',
    };
    const sets = [];
    const params = [id];
    for (const [k, col] of Object.entries(colMap)) {
      if (patch[k] !== undefined) {
        params.push(patch[k]);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (!sets.length) return this.findInvoiceById(id);
    const { rows } = await this.client.query(
      `UPDATE billing.invoices SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params
    );
    return PgBillingRepository._mapInvoice(rows[0]);
  }

  // --- payments ---

  async createPayment(data) {
    try {
      const { rows } = await this.client.query(
        `INSERT INTO billing.payments
          (invoice_id, learner_id, recorded_by, payer_role, method, amount_paise, reference, notes, idempotency_key)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         RETURNING *`,
        [
          data.invoiceId,
          data.learnerId,
          data.recordedBy || null,
          data.payerRole || null,
          data.method,
          data.amountPaise,
          data.reference || null,
          data.notes || null,
          data.idempotencyKey || null,
        ]
      );
      return PgBillingRepository._mapPayment(rows[0]);
    } catch (err) {
      if (err && err.code === '23505') {
        throw new ConflictError('Duplicate idempotency key', 'IDEMPOTENCY_CONFLICT');
      }
      throw err;
    }
  }

  async findPaymentById(id) {
    const { rows } = await this.client.query(`SELECT * FROM billing.payments WHERE id = $1`, [id]);
    return PgBillingRepository._mapPayment(rows[0]);
  }

  async findPaymentByIdempotencyKey(key) {
    if (!key) return null;
    const { rows } = await this.client.query(
      `SELECT * FROM billing.payments WHERE idempotency_key = $1`,
      [key]
    );
    return PgBillingRepository._mapPayment(rows[0]);
  }

  async listPayments({ invoiceId = null, learnerId = null, method = null, status = null, from = null, to = null } = {}) {
    const where = [];
    const params = [];
    if (invoiceId) { params.push(invoiceId); where.push(`invoice_id = $${params.length}`); }
    if (learnerId) { params.push(learnerId); where.push(`learner_id = $${params.length}`); }
    if (method) { params.push(method); where.push(`method = $${params.length}`); }
    if (status) { params.push(status); where.push(`status = $${params.length}`); }
    if (from) { params.push(from); where.push(`created_at >= $${params.length}`); }
    if (to) { params.push(to); where.push(`created_at <= $${params.length}`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await this.client.query(
      `SELECT * FROM billing.payments ${whereSql} ORDER BY created_at DESC`,
      params
    );
    return rows.map(PgBillingRepository._mapPayment);
  }

  async updatePayment(id, patch) {
    const colMap = {
      status: 'status',
      refundReason: 'refund_reason',
      refundedBy: 'refunded_by',
      refundedAt: 'refunded_at',
    };
    const sets = [];
    const params = [id];
    for (const [k, col] of Object.entries(colMap)) {
      if (patch[k] !== undefined) {
        params.push(patch[k]);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (!sets.length) return this.findPaymentById(id);
    const { rows } = await this.client.query(
      `UPDATE billing.payments SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params
    );
    return PgBillingRepository._mapPayment(rows[0]);
  }

  // --- instructor_payouts ---

  async createPayout(data) {
    try {
      const { rows } = await this.client.query(
        `INSERT INTO billing.instructor_payouts
          (instructor_id, period_start, period_end, lessons_taught, total_minutes, hourly_rate_paise,
           gross_paise, deductions_paise, net_paise, notes, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         RETURNING *`,
        [
          data.instructorId,
          data.periodStart,
          data.periodEnd,
          data.lessonsTaught ?? 0,
          data.totalMinutes,
          data.hourlyRatePaise,
          data.grossPaise,
          data.deductionsPaise ?? 0,
          data.netPaise,
          data.notes || null,
          data.createdBy || null,
        ]
      );
      return PgBillingRepository._mapPayout(rows[0]);
    } catch (err) {
      if (err && err.code === '23505') {
        throw new ConflictError('Payout already exists for this instructor and period', 'DUPLICATE_PAYOUT_PERIOD');
      }
      throw err;
    }
  }

  async findPayoutById(id) {
    const { rows } = await this.client.query(
      `SELECT * FROM billing.instructor_payouts WHERE id = $1`,
      [id]
    );
    return PgBillingRepository._mapPayout(rows[0]);
  }

  async listPayouts({ instructorId = null, status = null } = {}) {
    const where = [];
    const params = [];
    if (instructorId) { params.push(instructorId); where.push(`instructor_id = $${params.length}`); }
    if (status) { params.push(status); where.push(`status = $${params.length}`); }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await this.client.query(
      `SELECT * FROM billing.instructor_payouts ${whereSql} ORDER BY created_at DESC`,
      params
    );
    return rows.map(PgBillingRepository._mapPayout);
  }

  async updatePayout(id, patch) {
    const colMap = {
      status: 'status',
      approvedBy: 'approved_by',
      approvedAt: 'approved_at',
      paidBy: 'paid_by',
      paidAt: 'paid_at',
      paymentMethod: 'payment_method',
      paymentRef: 'payment_ref',
      notes: 'notes',
    };
    const sets = [];
    const params = [id];
    for (const [k, col] of Object.entries(colMap)) {
      if (patch[k] !== undefined) {
        params.push(patch[k]);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (!sets.length) return this.findPayoutById(id);
    const { rows } = await this.client.query(
      `UPDATE billing.instructor_payouts SET ${sets.join(', ')} WHERE id = $1 RETURNING *`,
      params
    );
    return PgBillingRepository._mapPayout(rows[0]);
  }

  // --- processed_events ---

  async hasProcessedEvent(eventId) {
    const { rows } = await this.client.query(
      `SELECT 1 FROM billing.processed_events WHERE event_id = $1`,
      [eventId]
    );
    return rows.length > 0;
  }

  async markEventProcessed(eventId, eventType) {
    await this.client.query(
      `INSERT INTO billing.processed_events (event_id, event_type) VALUES ($1,$2) ON CONFLICT (event_id) DO NOTHING`,
      [eventId, eventType]
    );
  }

  // --- mappers ---

  static _mapPackage(r) {
    if (!r) return null;
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      description: r.description,
      vehicleType: r.vehicle_type,
      lessonCount: r.lesson_count,
      lessonDurationMin: r.lesson_duration_min,
      isPerLesson: r.is_per_lesson,
      schoolFeePaise: Number(r.school_fee_paise),
      rtoFeePaise: Number(r.rto_fee_paise),
      extraLessonFeePaise: Number(r.extra_lesson_fee_paise),
      gstRateBps: r.gst_rate_bps,
      gstMode: r.gst_mode,
      isActive: r.is_active,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  static _mapInvoice(r) {
    if (!r) return null;
    return {
      id: r.id,
      invoiceNumber: r.invoice_number,
      learnerId: r.learner_id,
      payerUserId: r.payer_user_id,
      packageId: r.package_id,
      enrollmentId: r.enrollment_id,
      slotId: r.slot_id,
      invoiceType: r.invoice_type,
      status: r.status,
      description: r.description,
      lineItems: r.line_items || [],
      billingName: r.billing_name,
      billingPhone: r.billing_phone,
      billingEmail: r.billing_email,
      billingGstin: r.billing_gstin,
      placeOfSupply: r.place_of_supply,
      isInterstate: r.is_interstate,
      sacCode: r.sac_code,
      gstMode: r.gst_mode,
      gstRateBps: r.gst_rate_bps,
      schoolFeePaise: Number(r.school_fee_paise),
      cgstPaise: Number(r.cgst_paise),
      sgstPaise: Number(r.sgst_paise),
      igstPaise: Number(r.igst_paise),
      gstTotalPaise: Number(r.gst_total_paise),
      rtoFeePaise: Number(r.rto_fee_paise),
      totalPaise: Number(r.total_paise),
      paidPaise: Number(r.paid_paise),
      balanceDuePaise: Number(r.balance_due_paise),
      dueDate: r.due_date ? String(r.due_date).slice(0, 10) : null,
      voidReason: r.void_reason,
      voidedBy: r.voided_by,
      voidedAt: r.voided_at ? new Date(r.voided_at).toISOString() : null,
      createdBy: r.created_by,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  static _mapPayment(r) {
    if (!r) return null;
    return {
      id: r.id,
      invoiceId: r.invoice_id,
      learnerId: r.learner_id,
      recordedBy: r.recorded_by,
      payerRole: r.payer_role,
      method: r.method,
      amountPaise: Number(r.amount_paise),
      reference: r.reference,
      notes: r.notes,
      idempotencyKey: r.idempotency_key,
      status: r.status,
      refundReason: r.refund_reason,
      refundedBy: r.refunded_by,
      refundedAt: r.refunded_at ? new Date(r.refunded_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  static _mapPayout(r) {
    if (!r) return null;
    return {
      id: r.id,
      instructorId: r.instructor_id,
      periodStart: String(r.period_start).slice(0, 10),
      periodEnd: String(r.period_end).slice(0, 10),
      lessonsTaught: Number(r.lessons_taught),
      totalMinutes: Number(r.total_minutes),
      hourlyRatePaise: Number(r.hourly_rate_paise),
      grossPaise: Number(r.gross_paise),
      deductionsPaise: Number(r.deductions_paise),
      netPaise: Number(r.net_paise),
      status: r.status,
      paymentMethod: r.payment_method,
      paymentRef: r.payment_ref,
      notes: r.notes,
      createdBy: r.created_by,
      approvedBy: r.approved_by,
      approvedAt: r.approved_at ? new Date(r.approved_at).toISOString() : null,
      paidBy: r.paid_by,
      paidAt: r.paid_at ? new Date(r.paid_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }
}

module.exports = { InMemoryBillingRepository, PgBillingRepository };
