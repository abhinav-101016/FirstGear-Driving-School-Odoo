'use strict';

const {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} = require('../../utils/errors');
const {
  inrToPaise,
  paiseToInr,
  calculateGstBreakdown,
  formatInvoiceNumber,
} = require('../../utils/money');
const { EVENT_TYPES } = require('../../events/eventBus');
const {
  ROLES,
  INVOICE_TYPES,
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYOUT_STATUSES,
  DEFAULT_PACKAGES,
} = require('./constants');
const {
  validateUuid,
  validateOptionalUuid,
  validateDate,
  validatePaymentMethod,
  validateVehicleType,
  validatePackageCode,
  validateOptionalGstin,
  validatePositiveInt,
  validateOptionalString,
} = require('./validators');

function presentPackage(pkg) {
  if (!pkg) return null;
  const gst = calculateGstBreakdown({
    schoolAmountPaise: pkg.schoolFeePaise,
    rtoFeePaise: pkg.rtoFeePaise,
    gstRateBps: pkg.gstRateBps,
    gstMode: pkg.gstMode,
  });
  return {
    ...pkg,
    schoolFeeInr: paiseToInr(gst.schoolFeePaise),
    rtoFeeInr: paiseToInr(gst.rtoFeePaise),
    gstAmountInr: paiseToInr(gst.gstTotalPaise),
    totalInr: paiseToInr(gst.totalPaise),
    extraLessonFeeInr: paiseToInr(pkg.extraLessonFeePaise),
  };
}

function presentInvoice(inv, { schoolProfile = null, payments = null } = {}) {
  if (!inv) return null;
  const out = {
    ...inv,
    schoolFeeInr: paiseToInr(inv.schoolFeePaise),
    cgstInr: paiseToInr(inv.cgstPaise),
    sgstInr: paiseToInr(inv.sgstPaise),
    igstInr: paiseToInr(inv.igstPaise),
    gstTotalInr: paiseToInr(inv.gstTotalPaise),
    rtoFeeInr: paiseToInr(inv.rtoFeePaise),
    totalInr: paiseToInr(inv.totalPaise),
    paidInr: paiseToInr(inv.paidPaise),
    balanceDueInr: paiseToInr(inv.balanceDuePaise),
  };
  if (schoolProfile) {
    out.supplier = schoolProfile;
  }
  if (payments) {
    out.payments = payments.map(presentPayment);
  }
  return out;
}

function presentPayment(pay) {
  if (!pay) return null;
  return {
    ...pay,
    amountInr: paiseToInr(pay.amountPaise),
  };
}

function presentPayout(payout) {
  if (!payout) return null;
  return {
    ...payout,
    totalHours: Number((payout.totalMinutes / 60).toFixed(2)),
    hourlyRateInr: paiseToInr(payout.hourlyRatePaise),
    grossInr: paiseToInr(payout.grossPaise),
    deductionsInr: paiseToInr(payout.deductionsPaise),
    netInr: paiseToInr(payout.netPaise),
  };
}

class BillingService {
  constructor({ repository, eventBus, config }) {
    this.repo = repository;
    this.eventBus = eventBus;
    this.config = config;
  }

  _emit(eventType, payload, meta = {}) {
    if (!this.eventBus) return null;
    return this.eventBus.publish(eventType, payload, { meta });
  }

  /**
   * Subscribe to cross-module events from Scheduling (e.g. EXTRA_LESSON_BOOKED -> ₹450 invoice).
   */
  registerEventListeners() {
    this.eventBus.subscribe(
      EVENT_TYPES.EXTRA_LESSON_BOOKED,
      async (event) => {
        await this.handleExtraLessonBooked(event);
      },
      { name: 'billing:onExtraLessonBooked' }
    );
  }

  async seedDefaultPackages() {
    const seeded = [];
    for (const pkg of DEFAULT_PACKAGES) {
      const existing = await this.repo.findPackageByCode(pkg.code);
      if (existing) {
        seeded.push(presentPackage(existing));
      } else {
        const created = await this.repo.createPackage(pkg);
        seeded.push(presentPackage(created));
      }
    }
    return seeded;
  }

  // --- Packages (Course Catalog) ---

  async listPackages({ includeInactive = false } = {}) {
    const items = await this.repo.listPackages({ includeInactive });
    return items.map(presentPackage);
  }

  async createPackage(input, actor) {
    const code = validatePackageCode(input.code);
    const name = validateOptionalString(input.name, 120);
    if (!name) throw new BadRequestError('Package name is required', 'INVALID_NAME');

    const vehicleType = validateVehicleType(input.vehicleType);
    const lessonCount = validatePositiveInt(input.lessonCount, 'lessonCount', 200);
    const lessonDurationMin = validatePositiveInt(input.lessonDurationMin, 'lessonDurationMin', 240);
    const schoolFeePaise = input.schoolFeePaise ?? inrToPaise(input.schoolFeeInr, 'schoolFeeInr');
    const rtoFeePaise =
      input.rtoFeePaise ?? (input.rtoFeeInr !== undefined ? inrToPaise(input.rtoFeeInr, 'rtoFeeInr') : 0);
    const extraLessonFeePaise =
      input.extraLessonFeePaise ??
      (input.extraLessonFeeInr !== undefined
        ? inrToPaise(input.extraLessonFeeInr, 'extraLessonFeeInr')
        : this.config.defaultExtraLessonFeePaise);
    const gstRateBps = input.gstRateBps ?? this.config.defaultGstRateBps;
    const gstMode = (input.gstMode || 'EXCLUSIVE').toUpperCase();

    // Validate GST inputs up front
    calculateGstBreakdown({ schoolAmountPaise: schoolFeePaise, rtoFeePaise, gstRateBps, gstMode });

    const created = await this.repo.createPackage({
      code,
      name,
      description: validateOptionalString(input.description, 400),
      vehicleType,
      lessonCount,
      lessonDurationMin,
      isPerLesson: Boolean(input.isPerLesson),
      schoolFeePaise,
      rtoFeePaise,
      extraLessonFeePaise,
      gstRateBps,
      gstMode,
      isActive: input.isActive ?? true,
    });

    this._emit(EVENT_TYPES.PACKAGE_CREATED, { packageId: created.id, code: created.code }, { actorId: actor?.userId });
    return presentPackage(created);
  }

  async updatePackage(packageId, input, actor) {
    const cleanId = validateUuid(packageId, 'packageId');
    const existing = await this.repo.findPackageById(cleanId);
    if (!existing) throw new NotFoundError('Package not found', 'PACKAGE_NOT_FOUND');

    const patch = {};
    if (input.name !== undefined) patch.name = validateOptionalString(input.name, 120);
    if (input.description !== undefined) patch.description = validateOptionalString(input.description, 400);
    if (input.schoolFeeInr !== undefined) patch.schoolFeePaise = inrToPaise(input.schoolFeeInr, 'schoolFeeInr');
    if (input.rtoFeeInr !== undefined) patch.rtoFeePaise = inrToPaise(input.rtoFeeInr, 'rtoFeeInr');
    if (input.extraLessonFeeInr !== undefined) {
      patch.extraLessonFeePaise = inrToPaise(input.extraLessonFeeInr, 'extraLessonFeeInr');
    }
    if (input.gstRateBps !== undefined) patch.gstRateBps = Number(input.gstRateBps);
    if (input.gstMode !== undefined) patch.gstMode = String(input.gstMode).toUpperCase();
    if (typeof input.isActive === 'boolean') patch.isActive = input.isActive;

    calculateGstBreakdown({
      schoolAmountPaise: patch.schoolFeePaise ?? existing.schoolFeePaise,
      rtoFeePaise: patch.rtoFeePaise ?? existing.rtoFeePaise,
      gstRateBps: patch.gstRateBps ?? existing.gstRateBps,
      gstMode: patch.gstMode ?? existing.gstMode,
    });

    const updated = await this.repo.updatePackage(cleanId, patch);
    this._emit(EVENT_TYPES.PACKAGE_UPDATED, { packageId: updated.id, code: updated.code }, { actorId: actor?.userId });
    return presentPackage(updated);
  }

  // --- GST Invoices (School Fee separated from pass-through govt RTO fee) ---

  async _createInvoiceRecord({
    learnerId,
    payerUserId = null,
    packageId = null,
    enrollmentId = null,
    slotId = null,
    invoiceType,
    description,
    lineItems,
    billing = {},
    schoolAmountPaise,
    rtoFeePaise = 0,
    gstRateBps,
    gstMode = 'EXCLUSIVE',
    dueDate = null,
    actor = null,
  }) {
    const placeOfSupply = String(billing.placeOfSupply || this.config.schoolProfile.stateCode).trim();
    const isInterstate = placeOfSupply !== this.config.schoolProfile.stateCode;
    const gst = calculateGstBreakdown({
      schoolAmountPaise,
      rtoFeePaise,
      gstRateBps,
      gstMode,
      isInterstate,
    });

    const created = await this.repo.withTransaction(async (tx) => {
      const seq = await tx.nextInvoiceSeq();
      const invoiceNumber = formatInvoiceNumber(seq);
      return tx.createInvoice({
        invoiceNumber,
        learnerId,
        payerUserId,
        packageId,
        enrollmentId,
        slotId,
        invoiceType,
        status: INVOICE_STATUSES.ISSUED,
        description,
        lineItems,
        billingName: validateOptionalString(billing.name, 120),
        billingPhone: validateOptionalString(billing.phone, 20),
        billingEmail: validateOptionalString(billing.email, 254),
        billingGstin: validateOptionalGstin(billing.gstin),
        placeOfSupply,
        isInterstate,
        sacCode: this.config.schoolProfile.sacCode,
        gstMode: gst.gstMode,
        gstRateBps: gst.gstRateBps,
        schoolFeePaise: gst.schoolFeePaise,
        cgstPaise: gst.cgstPaise,
        sgstPaise: gst.sgstPaise,
        igstPaise: gst.igstPaise,
        gstTotalPaise: gst.gstTotalPaise,
        rtoFeePaise: gst.rtoFeePaise,
        totalPaise: gst.totalPaise,
        paidPaise: 0,
        balanceDuePaise: gst.totalPaise,
        dueDate: dueDate ? validateDate(dueDate, 'dueDate') : null,
        createdBy: actor?.userId || null,
      });
    });

    this._emit(
      invoiceType === INVOICE_TYPES.EXTRA_LESSON ? EVENT_TYPES.EXTRA_LESSON_CHARGED : EVENT_TYPES.INVOICE_CREATED,
      {
        invoiceId: created.id,
        invoiceNumber: created.invoiceNumber,
        learnerId: created.learnerId,
        invoiceType: created.invoiceType,
        schoolFeePaise: created.schoolFeePaise,
        gstTotalPaise: created.gstTotalPaise,
        rtoFeePaise: created.rtoFeePaise,
        totalPaise: created.totalPaise,
      },
      { actorId: actor?.userId || null }
    );

    return presentInvoice(created, { schoolProfile: this.config.schoolProfile, payments: [] });
  }

  async createLearnerCheckoutInvoice(learnerId, input, actor) {
    const cleanLearnerId = validateUuid(learnerId, 'learnerId');
    const rawCode = input.packageCode || input.courseType || '';
    const normalizedCode =
      String(rawCode).trim().toUpperCase() === 'CAR_PLUS_LICENCE' ? 'CAR_LICENCE' : rawCode;

    let pkg = null;
    if (input.packageId) {
      pkg = await this.repo.findPackageById(validateUuid(input.packageId, 'packageId'));
    } else if (normalizedCode) {
      pkg = await this.repo.findPackageByCode(validatePackageCode(normalizedCode));
    }
    if (!pkg || !pkg.isActive) {
      throw new NotFoundError('Active course package not found', 'PACKAGE_NOT_FOUND');
    }

    // Reuse an existing unpaid/open invoice for the same learner + package to prevent duplicate spam
    const existingInvoices = await this.repo.listInvoices({ learnerId: cleanLearnerId });
    const reusable = existingInvoices.find(
      (inv) =>
        inv.packageId === pkg.id &&
        (inv.status === INVOICE_STATUSES.ISSUED || inv.status === INVOICE_STATUSES.PARTIALLY_PAID) &&
        inv.balanceDuePaise > 0
    );
    if (reusable) {
      return {
        invoice: presentInvoice(reusable, { schoolProfile: this.config.schoolProfile }),
        package: presentPackage(pkg),
        alreadyExisted: true,
      };
    }

    const invoice = await this.createCourseInvoice(
      {
        learnerId: cleanLearnerId,
        payerUserId: actor?.userId || null,
        packageId: pkg.id,
        quantity: input.quantity || 1,
        includeRtoFee: input.includeRtoFee,
        billing: input.billing || {},
      },
      actor
    );

    return {
      invoice,
      package: presentPackage(pkg),
      alreadyExisted: false,
    };
  }

  async createCourseInvoice(input, actor) {
    const learnerId = validateUuid(input.learnerId, 'learnerId');
    let pkg = null;
    if (input.packageId) {
      pkg = await this.repo.findPackageById(validateUuid(input.packageId, 'packageId'));
    } else if (input.packageCode) {
      pkg = await this.repo.findPackageByCode(validatePackageCode(input.packageCode));
    }
    if (!pkg || !pkg.isActive) {
      throw new NotFoundError('Active course package not found', 'PACKAGE_NOT_FOUND');
    }

    const quantity = pkg.isPerLesson ? validatePositiveInt(input.quantity || 1, 'quantity', 50) : 1;
    const schoolAmountPaise = pkg.schoolFeePaise * quantity;
    const rtoFeePaise = pkg.rtoFeePaise * (pkg.isPerLesson ? 0 : 1);
    const includeRto = input.includeRtoFee === undefined ? rtoFeePaise > 0 : Boolean(input.includeRtoFee);
    const effectiveRtoPaise = includeRto
      ? input.customRtoFeeInr !== undefined
        ? inrToPaise(input.customRtoFeeInr, 'customRtoFeeInr')
        : rtoFeePaise
      : 0;

    const lineItems = [
      {
        code: pkg.code,
        label: pkg.isPerLesson ? `${pkg.name} (${quantity} x ${pkg.lessonDurationMin} min)` : pkg.name,
        category: pkg.isPerLesson ? INVOICE_TYPES.REFRESHER : INVOICE_TYPES.COURSE,
        quantity,
        unitAmountInr: paiseToInr(pkg.schoolFeePaise),
        amountInr: paiseToInr(schoolAmountPaise),
        taxable: true,
        sacCode: this.config.schoolProfile.sacCode,
      },
    ];
    if (effectiveRtoPaise > 0) {
      lineItems.push({
        code: 'GOVT_RTO_FEE',
        label: 'Government RTO Licence & Test Fee (Pass-through, GST Exempt)',
        category: INVOICE_TYPES.RTO_SERVICE,
        quantity: 1,
        unitAmountInr: paiseToInr(effectiveRtoPaise),
        amountInr: paiseToInr(effectiveRtoPaise),
        taxable: false,
      });
    }

    return this._createInvoiceRecord({
      learnerId,
      payerUserId: validateOptionalUuid(input.payerUserId, 'payerUserId'),
      packageId: pkg.id,
      enrollmentId: validateOptionalUuid(input.enrollmentId, 'enrollmentId'),
      invoiceType: pkg.isPerLesson ? INVOICE_TYPES.REFRESHER : INVOICE_TYPES.COURSE,
      description: pkg.isPerLesson ? `${pkg.name} (${quantity} lesson${quantity > 1 ? 's' : ''})` : `${pkg.name} Course`,
      lineItems,
      billing: input.billing || {},
      schoolAmountPaise,
      rtoFeePaise: effectiveRtoPaise,
      gstRateBps: pkg.gstRateBps,
      gstMode: input.gstMode ? String(input.gstMode).toUpperCase() : pkg.gstMode,
      dueDate: input.dueDate || null,
      actor,
    });
  }

  async createExtraLessonInvoice(input, actor) {
    const learnerId = validateUuid(input.learnerId, 'learnerId');
    const quantity = validatePositiveInt(input.quantity || 1, 'quantity', 20);
    const unitFeePaise =
      input.unitFeeInr !== undefined
        ? inrToPaise(input.unitFeeInr, 'unitFeeInr')
        : this.config.defaultExtraLessonFeePaise;
    const schoolAmountPaise = unitFeePaise * quantity;

    const lineItems = [
      {
        code: 'EXTRA_LESSON',
        label: `Extra Driving Lesson (${quantity} x ₹${paiseToInr(unitFeePaise)})`,
        category: INVOICE_TYPES.EXTRA_LESSON,
        quantity,
        unitAmountInr: paiseToInr(unitFeePaise),
        amountInr: paiseToInr(schoolAmountPaise),
        taxable: true,
        sacCode: this.config.schoolProfile.sacCode,
      },
    ];

    return this._createInvoiceRecord({
      learnerId,
      payerUserId: validateOptionalUuid(input.payerUserId, 'payerUserId'),
      slotId: validateOptionalUuid(input.slotId, 'slotId'),
      invoiceType: INVOICE_TYPES.EXTRA_LESSON,
      description: `Extra lesson charge (${quantity})`,
      lineItems,
      billing: input.billing || {},
      schoolAmountPaise,
      rtoFeePaise: 0,
      gstRateBps: input.gstRateBps ?? this.config.defaultGstRateBps,
      gstMode: input.gstMode ? String(input.gstMode).toUpperCase() : 'EXCLUSIVE',
      dueDate: input.dueDate || null,
      actor,
    });
  }

  async createRtoServiceInvoice(input, actor) {
    const learnerId = validateUuid(input.learnerId, 'learnerId');
    const rtoFeePaise = inrToPaise(input.rtoFeeInr, 'rtoFeeInr');
    const serviceFeePaise = input.serviceFeeInr !== undefined ? inrToPaise(input.serviceFeeInr, 'serviceFeeInr') : 0;
    if (rtoFeePaise === 0 && serviceFeePaise === 0) {
      throw new BadRequestError('At least one of rtoFeeInr or serviceFeeInr must be greater than zero', 'INVALID_AMOUNT');
    }

    const lineItems = [];
    if (serviceFeePaise > 0) {
      lineItems.push({
        code: 'RTO_ASSISTANCE',
        label: 'RTO Documentation & Assistance Fee (School Fee)',
        category: INVOICE_TYPES.RTO_SERVICE,
        quantity: 1,
        unitAmountInr: paiseToInr(serviceFeePaise),
        amountInr: paiseToInr(serviceFeePaise),
        taxable: true,
        sacCode: this.config.schoolProfile.sacCode,
      });
    }
    if (rtoFeePaise > 0) {
      lineItems.push({
        code: 'GOVT_RTO_FEE',
        label: 'Government RTO Licence & Test Fee (Pass-through, GST Exempt)',
        category: INVOICE_TYPES.RTO_SERVICE,
        quantity: 1,
        unitAmountInr: paiseToInr(rtoFeePaise),
        amountInr: paiseToInr(rtoFeePaise),
        taxable: false,
      });
    }

    return this._createInvoiceRecord({
      learnerId,
      payerUserId: validateOptionalUuid(input.payerUserId, 'payerUserId'),
      invoiceType: INVOICE_TYPES.RTO_SERVICE,
      description: validateOptionalString(input.description, 200) || 'RTO Licence Service',
      lineItems,
      billing: input.billing || {},
      schoolAmountPaise: serviceFeePaise,
      rtoFeePaise,
      gstRateBps: input.gstRateBps ?? this.config.defaultGstRateBps,
      gstMode: input.gstMode ? String(input.gstMode).toUpperCase() : 'EXCLUSIVE',
      dueDate: input.dueDate || null,
      actor,
    });
  }

  async getInvoiceById(invoiceId) {
    const cleanId = validateUuid(invoiceId, 'invoiceId');
    const inv = await this.repo.findInvoiceById(cleanId);
    if (!inv) throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
    const payments = await this.repo.listPayments({ invoiceId: inv.id });
    return presentInvoice(inv, { schoolProfile: this.config.schoolProfile, payments });
  }

  async listInvoicesForLearner(learnerId) {
    const cleanId = validateUuid(learnerId, 'learnerId');
    const invoices = await this.repo.listInvoices({ learnerId: cleanId });
    const result = [];
    for (const inv of invoices) {
      const payments = await this.repo.listPayments({ invoiceId: inv.id });
      result.push(presentInvoice(inv, { schoolProfile: this.config.schoolProfile, payments }));
    }
    return result;
  }

  async voidInvoice(invoiceId, { reason, actor }) {
    const cleanId = validateUuid(invoiceId, 'invoiceId');
    const cleanReason = validateOptionalString(reason, 240);
    if (!cleanReason) {
      throw new BadRequestError('Void reason is required', 'REASON_REQUIRED');
    }

    const updated = await this.repo.withTransaction(async (tx) => {
      const inv = await tx.findInvoiceById(cleanId);
      if (!inv) throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
      if (inv.status === INVOICE_STATUSES.VOID) {
        throw new ConflictError('Invoice is already voided', 'ALREADY_VOID');
      }
      if (inv.paidPaise > 0) {
        throw new ConflictError('Cannot void an invoice with active payments. Refund payments first.', 'HAS_PAYMENTS');
      }
      return tx.updateInvoice(cleanId, {
        status: INVOICE_STATUSES.VOID,
        balanceDuePaise: 0,
        voidReason: cleanReason,
        voidedBy: actor?.userId || null,
        voidedAt: new Date().toISOString(),
      });
    });

    this._emit(EVENT_TYPES.INVOICE_VOIDED, { invoiceId: updated.id, reason: cleanReason }, { actorId: actor?.userId });
    return presentInvoice(updated, { schoolProfile: this.config.schoolProfile });
  }

  // --- Split Payments (Cash / UPI / Card) with Idempotency & Overpayment Guard ---

  async recordPayment({ invoiceId, learnerId = null, method, amountInr, reference = null, notes = null, idempotencyKey = null, actor, allowCash = false }) {
    const cleanInvoiceId = validateUuid(invoiceId, 'invoiceId');
    const cleanMethod = validatePaymentMethod(method);
    if (!allowCash && cleanMethod === PAYMENT_METHODS.CASH) {
      throw new ForbiddenError('Cash payments can only be recorded by Office Staff or Admin', 'CASH_OFFLINE_ONLY');
    }

    const amountPaise = inrToPaise(amountInr, 'amountInr');
    if (amountPaise <= 0) {
      throw new BadRequestError('Payment amount must be greater than zero', 'INVALID_AMOUNT');
    }
    const cleanKey = validateOptionalString(idempotencyKey, 120);

    // Idempotency return for duplicate retries / double-clicks
    if (cleanKey) {
      const existingPay = await this.repo.findPaymentByIdempotencyKey(cleanKey);
      if (existingPay) {
        const inv = await this.repo.findInvoiceById(existingPay.invoiceId);
        return {
          payment: presentPayment(existingPay),
          invoice: presentInvoice(inv, { schoolProfile: this.config.schoolProfile }),
          idempotentReplay: true,
        };
      }
    }

    const outcome = await this.repo.withTransaction(async (tx) => {
      const inv = await tx.findInvoiceById(cleanInvoiceId);
      if (!inv) throw new NotFoundError('Invoice not found', 'INVOICE_NOT_FOUND');
      if (learnerId && inv.learnerId !== learnerId) {
        throw new ForbiddenError('Invoice does not belong to the specified learner', 'INVOICE_LEARNER_MISMATCH');
      }
      if (inv.status === INVOICE_STATUSES.VOID) {
        throw new ConflictError('Cannot accept payment on a voided invoice', 'INVOICE_VOID');
      }
      if (inv.status === INVOICE_STATUSES.PAID || inv.balanceDuePaise === 0) {
        throw new ConflictError('Invoice is already fully paid', 'INVOICE_ALREADY_PAID');
      }
      if (amountPaise > inv.balanceDuePaise) {
        throw new ConflictError(
          `Payment of ₹${paiseToInr(amountPaise)} exceeds balance due of ₹${paiseToInr(inv.balanceDuePaise)}`,
          'OVERPAYMENT_NOT_ALLOWED',
          { balanceDueInr: paiseToInr(inv.balanceDuePaise) }
        );
      }

      const payment = await tx.createPayment({
        invoiceId: inv.id,
        learnerId: inv.learnerId,
        recordedBy: actor?.userId || null,
        payerRole: actor?.role || null,
        method: cleanMethod,
        amountPaise,
        reference: validateOptionalString(reference, 120),
        notes: validateOptionalString(notes, 240),
        idempotencyKey: cleanKey,
      });

      const nextPaid = inv.paidPaise + amountPaise;
      const nextBalance = inv.totalPaise - nextPaid;
      const nextStatus = nextBalance === 0 ? INVOICE_STATUSES.PAID : INVOICE_STATUSES.PARTIALLY_PAID;

      const updatedInvoice = await tx.updateInvoice(inv.id, {
        paidPaise: nextPaid,
        balanceDuePaise: nextBalance,
        status: nextStatus,
      });

      return { payment, invoice: updatedInvoice };
    });

    this._emit(
      EVENT_TYPES.PAYMENT_RECORDED,
      {
        paymentId: outcome.payment.id,
        invoiceId: outcome.invoice.id,
        learnerId: outcome.invoice.learnerId,
        method: outcome.payment.method,
        amountPaise: outcome.payment.amountPaise,
        balanceDuePaise: outcome.invoice.balanceDuePaise,
      },
      { actorId: actor?.userId || null }
    );

    if (outcome.invoice.status === INVOICE_STATUSES.PAID) {
      this._emit(EVENT_TYPES.INVOICE_PAID, {
        invoiceId: outcome.invoice.id,
        invoiceNumber: outcome.invoice.invoiceNumber,
        learnerId: outcome.invoice.learnerId,
        totalPaise: outcome.invoice.totalPaise,
      });
    }

    return {
      payment: presentPayment(outcome.payment),
      invoice: presentInvoice(outcome.invoice, { schoolProfile: this.config.schoolProfile }),
      idempotentReplay: false,
    };
  }

  async refundPayment(paymentId, { reason, actor }) {
    const cleanId = validateUuid(paymentId, 'paymentId');
    const cleanReason = validateOptionalString(reason, 240);
    if (!cleanReason) {
      throw new BadRequestError('Refund reason is required', 'REASON_REQUIRED');
    }

    const outcome = await this.repo.withTransaction(async (tx) => {
      const payment = await tx.findPaymentById(cleanId);
      if (!payment) throw new NotFoundError('Payment not found', 'PAYMENT_NOT_FOUND');
      if (payment.status === PAYMENT_STATUSES.REFUNDED) {
        throw new ConflictError('Payment has already been refunded', 'ALREADY_REFUNDED');
      }

      const inv = await tx.findInvoiceById(payment.invoiceId);
      if (!inv) throw new NotFoundError('Associated invoice not found', 'INVOICE_NOT_FOUND');

      const updatedPayment = await tx.updatePayment(cleanId, {
        status: PAYMENT_STATUSES.REFUNDED,
        refundReason: cleanReason,
        refundedBy: actor?.userId || null,
        refundedAt: new Date().toISOString(),
      });

      const nextPaid = Math.max(0, inv.paidPaise - payment.amountPaise);
      const nextBalance = inv.totalPaise - nextPaid;
      const nextStatus =
        nextPaid === 0
          ? INVOICE_STATUSES.ISSUED
          : nextBalance === 0
            ? INVOICE_STATUSES.PAID
            : INVOICE_STATUSES.PARTIALLY_PAID;

      const updatedInvoice = await tx.updateInvoice(inv.id, {
        paidPaise: nextPaid,
        balanceDuePaise: nextBalance,
        status: nextStatus,
      });

      return { payment: updatedPayment, invoice: updatedInvoice };
    });

    this._emit(
      EVENT_TYPES.PAYMENT_REFUNDED,
      {
        paymentId: outcome.payment.id,
        invoiceId: outcome.invoice.id,
        learnerId: outcome.invoice.learnerId,
        amountPaise: outcome.payment.amountPaise,
        reason: cleanReason,
      },
      { actorId: actor?.userId || null }
    );

    return {
      payment: presentPayment(outcome.payment),
      invoice: presentInvoice(outcome.invoice, { schoolProfile: this.config.schoolProfile }),
    };
  }

  async getLearnerBillingSummary(learnerId) {
    const cleanId = validateUuid(learnerId, 'learnerId');
    const [invoices, payments] = await Promise.all([
      this.repo.listInvoices({ learnerId: cleanId }),
      this.repo.listPayments({ learnerId: cleanId }),
    ]);

    const activeInvoices = invoices.filter((i) => i.status !== INVOICE_STATUSES.VOID);
    const totalBilledPaise = activeInvoices.reduce((sum, i) => sum + i.totalPaise, 0);
    const totalPaidPaise = activeInvoices.reduce((sum, i) => sum + i.paidPaise, 0);
    const balanceDuePaise = activeInvoices.reduce((sum, i) => sum + i.balanceDuePaise, 0);

    return {
      learnerId: cleanId,
      totalBilledInr: paiseToInr(totalBilledPaise),
      totalPaidInr: paiseToInr(totalPaidPaise),
      balanceDueInr: paiseToInr(balanceDuePaise),
      invoices: invoices.map((inv) => presentInvoice(inv)),
      payments: payments.map(presentPayment),
    };
  }

  // --- Instructor Payouts (Hours Taught) ---

  async createInstructorPayout(input, actor) {
    const instructorId = validateUuid(input.instructorId, 'instructorId');
    const periodStart = validateDate(input.periodStart, 'periodStart');
    const periodEnd = validateDate(input.periodEnd, 'periodEnd');
    if (periodEnd < periodStart) {
      throw new BadRequestError('periodEnd must be on or after periodStart', 'INVALID_PERIOD');
    }

    const totalMinutes = validatePositiveInt(input.totalMinutes, 'totalMinutes', 24 * 60 * 62);
    const lessonsTaught = input.lessonsTaught !== undefined ? validatePositiveInt(input.lessonsTaught, 'lessonsTaught', 1000) : 0;
    const hourlyRatePaise =
      input.hourlyRateInr !== undefined
        ? inrToPaise(input.hourlyRateInr, 'hourlyRateInr')
        : this.config.defaultInstructorHourlyRatePaise;
    if (hourlyRatePaise <= 0) {
      throw new BadRequestError('hourlyRateInr must be greater than zero', 'INVALID_RATE');
    }

    const grossPaise = Math.round((totalMinutes * hourlyRatePaise) / 60);
    const deductionsPaise =
      input.deductionsInr !== undefined ? inrToPaise(input.deductionsInr, 'deductionsInr') : 0;
    if (deductionsPaise > grossPaise) {
      throw new BadRequestError('Deductions cannot exceed gross payout amount', 'INVALID_DEDUCTION');
    }
    const netPaise = grossPaise - deductionsPaise;

    const payout = await this.repo.createPayout({
      instructorId,
      periodStart,
      periodEnd,
      lessonsTaught,
      totalMinutes,
      hourlyRatePaise,
      grossPaise,
      deductionsPaise,
      netPaise,
      notes: validateOptionalString(input.notes, 240),
      createdBy: actor?.userId || null,
    });

    this._emit(
      EVENT_TYPES.INSTRUCTOR_PAYOUT_CREATED,
      { payoutId: payout.id, instructorId: payout.instructorId, netPaise: payout.netPaise },
      { actorId: actor?.userId || null }
    );

    return presentPayout(payout);
  }

  async approvePayout(payoutId, actor) {
    const cleanId = validateUuid(payoutId, 'payoutId');
    const payout = await this.repo.findPayoutById(cleanId);
    if (!payout) throw new NotFoundError('Payout not found', 'PAYOUT_NOT_FOUND');
    if (payout.status !== PAYOUT_STATUSES.PENDING) {
      throw new ConflictError(`Cannot approve payout in '${payout.status}' status`, 'INVALID_PAYOUT_STATE');
    }

    const updated = await this.repo.updatePayout(cleanId, {
      status: PAYOUT_STATUSES.APPROVED,
      approvedBy: actor?.userId || null,
      approvedAt: new Date().toISOString(),
    });
    this._emit(EVENT_TYPES.INSTRUCTOR_PAYOUT_APPROVED, { payoutId: updated.id, instructorId: updated.instructorId }, { actorId: actor?.userId });
    return presentPayout(updated);
  }

  async markPayoutPaid(payoutId, { paymentMethod, paymentRef, actor }) {
    const cleanId = validateUuid(payoutId, 'payoutId');
    const method = validatePaymentMethod(paymentMethod);
    const ref = validateOptionalString(paymentRef, 120);
    if (!ref) {
      throw new BadRequestError('paymentRef is required when marking a payout PAID', 'PAYMENT_REF_REQUIRED');
    }

    const payout = await this.repo.findPayoutById(cleanId);
    if (!payout) throw new NotFoundError('Payout not found', 'PAYOUT_NOT_FOUND');
    if (payout.status !== PAYOUT_STATUSES.APPROVED) {
      throw new ConflictError(
        `Payout must be APPROVED before paying (current status: '${payout.status}')`,
        'INVALID_PAYOUT_STATE'
      );
    }

    const updated = await this.repo.updatePayout(cleanId, {
      status: PAYOUT_STATUSES.PAID,
      paymentMethod: method,
      paymentRef: ref,
      paidBy: actor?.userId || null,
      paidAt: new Date().toISOString(),
    });
    this._emit(
      EVENT_TYPES.INSTRUCTOR_PAYOUT_PAID,
      { payoutId: updated.id, instructorId: updated.instructorId, netPaise: updated.netPaise, paymentMethod: method },
      { actorId: actor?.userId }
    );
    return presentPayout(updated);
  }

  async listPayouts({ instructorId = null, status = null } = {}) {
    const cleanInstructor = instructorId ? validateUuid(instructorId, 'instructorId') : null;
    const items = await this.repo.listPayouts({ instructorId: cleanInstructor, status });
    return items.map(presentPayout);
  }

  // --- Admin Revenue & Dues Report (Month-end / Today / Week) ---

  async getRevenueReport({ from = null, to = null } = {}) {
    const fromIso = from ? `${validateDate(from, 'from')}T00:00:00.000Z` : null;
    const toIso = to ? `${validateDate(to, 'to')}T23:59:59.999Z` : null;

    const [invoices, payments, payouts] = await Promise.all([
      this.repo.listInvoices({ from: fromIso, to: toIso }),
      this.repo.listPayments({ status: PAYMENT_STATUSES.COMPLETED, from: fromIso, to: toIso }),
      this.repo.listPayouts({ status: PAYOUT_STATUSES.PAID }),
    ]);

    const activeInvoices = invoices.filter((i) => i.status !== INVOICE_STATUSES.VOID);
    const bySource = { COURSE: 0, EXTRA_LESSON: 0, REFRESHER: 0, RTO_SERVICE: 0 };
    const byMethod = { CASH: 0, UPI: 0, CARD: 0 };

    let schoolFeeBilledPaise = 0;
    let gstBilledPaise = 0;
    let rtoFeeBilledPaise = 0;
    let totalBilledPaise = 0;
    let totalDuesPaise = 0;
    const duesByLearner = new Map();

    for (const inv of activeInvoices) {
      bySource[inv.invoiceType] = (bySource[inv.invoiceType] || 0) + inv.totalPaise;
      schoolFeeBilledPaise += inv.schoolFeePaise;
      gstBilledPaise += inv.gstTotalPaise;
      rtoFeeBilledPaise += inv.rtoFeePaise;
      totalBilledPaise += inv.totalPaise;
      totalDuesPaise += inv.balanceDuePaise;

      if (inv.balanceDuePaise > 0) {
        const entry = duesByLearner.get(inv.learnerId) || { learnerId: inv.learnerId, balanceDuePaise: 0, openInvoices: 0 };
        entry.balanceDuePaise += inv.balanceDuePaise;
        entry.openInvoices += 1;
        duesByLearner.set(inv.learnerId, entry);
      }
    }

    let totalCollectedPaise = 0;
    for (const pay of payments) {
      byMethod[pay.method] = (byMethod[pay.method] || 0) + pay.amountPaise;
      totalCollectedPaise += pay.amountPaise;
    }

    const instructorPayoutsPaidPaise = payouts.reduce((sum, p) => sum + p.netPaise, 0);

    return {
      period: { from: from || null, to: to || null },
      totals: {
        billedInr: paiseToInr(totalBilledPaise),
        collectedInr: paiseToInr(totalCollectedPaise),
        outstandingDuesInr: paiseToInr(totalDuesPaise),
        schoolFeeBilledInr: paiseToInr(schoolFeeBilledPaise),
        gstBilledInr: paiseToInr(gstBilledPaise),
        rtoPassThroughInr: paiseToInr(rtoFeeBilledPaise),
        instructorPayoutsPaidInr: paiseToInr(instructorPayoutsPaidPaise),
        netSchoolRevenueInr: paiseToInr(totalCollectedPaise - instructorPayoutsPaidPaise),
      },
      bySourceInr: Object.fromEntries(Object.entries(bySource).map(([k, v]) => [k, paiseToInr(v)])),
      byMethodInr: Object.fromEntries(Object.entries(byMethod).map(([k, v]) => [k, paiseToInr(v)])),
      openDues: [...duesByLearner.values()]
        .sort((a, b) => b.balanceDuePaise - a.balanceDuePaise)
        .map((d) => ({
          learnerId: d.learnerId,
          openInvoices: d.openInvoices,
          balanceDueInr: paiseToInr(d.balanceDuePaise),
        })),
    };
  }

  // --- Idempotent Event Consumer (from Scheduling: EXTRA_LESSON_BOOKED) ---

  async handleExtraLessonBooked(event) {
    const eventId = event?.eventId;
    const payload = event?.payload || {};
    if (!eventId) {
      throw new BadRequestError('EXTRA_LESSON_BOOKED missing eventId', 'INVALID_EVENT');
    }
    if (await this.repo.hasProcessedEvent(eventId)) {
      return { skipped: true, reason: 'ALREADY_PROCESSED' };
    }

    const invoice = await this.createExtraLessonInvoice(
      {
        learnerId: payload.learnerId,
        slotId: payload.slotId || null,
        quantity: payload.quantity || 1,
        unitFeeInr: payload.unitFeeInr,
        billing: payload.billing || {},
      },
      null
    );
    await this.repo.markEventProcessed(eventId, EVENT_TYPES.EXTRA_LESSON_BOOKED);
    return { created: true, invoice };
  }
}

module.exports = {
  BillingService,
  presentPackage,
  presentInvoice,
  presentPayment,
  presentPayout,
};
