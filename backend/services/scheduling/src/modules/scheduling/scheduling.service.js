import {
  COURSE_CATALOG,
  DOMAIN_EVENTS,
  EXTRA_LESSON_RATE_INR,
  ROLES,
  SLOT_STATUS,
  SLOT_TYPES,
} from '../../config/constants.js';
import { env } from '../../config/env.js';
import { withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { eventBus } from '../../events/eventBus.js';
import {
  assertWithinOperatingHours,
  evaluateCancellationRule,
  generateLessonDates,
  getLessonDurationMinutes,
  isWithinShift,
  minutesToTime,
  parseTimeToMinutes,
} from './time.utils.js';
import * as repo from './scheduling.repository.js';
import { canAccessLearner } from '../../middleware/auth.js';
import { verifyPaidInvoice } from '../../utils/billingClient.js';

/**
 * Helper: ensure a user has access to view a specific learner's schedule/enrollments.
 */
function assertLearnerAccess(user, learnerId) {
  if (!user) return;
  if (!canAccessLearner(user, learnerId)) {
    throw new AppError(
      'You are not authorized to access this learner schedule.',
      403,
      'FORBIDDEN_LEARNER_ACCESS'
    );
  }
}

/**
 * Find constant (instructor, vehicle) pairs completely free across the entire N-day window.
 */
export async function findConstantAvailability(query, actor = null) {
  const durationMinutes = getLessonDurationMinutes(query.vehicleType, SLOT_TYPES.COURSE);
  const window = assertWithinOperatingHours(query.time, durationMinutes);
  const dates = generateLessonDates(query.startDate, query.days, query.excludeWeekdays || []);

  await repo.expireStaleHolds();

  const [instructors, vehicles, conflicts, activeHolds] = await Promise.all([
    repo.findEligibleInstructors({
      vehicleType: query.vehicleType,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
      preferFemale: query.preferFemale,
      pickupRequired: query.pickupRequired,
    }),
    repo.findEligibleVehicles(query.vehicleType),
    repo.findOverlappingBookings({
      dates,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
    }),
    repo.findOverlappingActiveHolds({
      dates,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
      excludeUserId: actor?.userId || null,
    }),
  ]);

  const busyInstructors = new Set([
    ...conflicts.map((c) => c.instructor_id),
    ...activeHolds.map((h) => h.instructor_id),
  ]);
  const busyVehicles = new Set([
    ...conflicts.map((c) => c.vehicle_id),
    ...activeHolds.map((h) => h.vehicle_id),
  ]);

  const freeInstructors = instructors.filter((i) => !busyInstructors.has(i.instructor_id));
  const freeVehicles = vehicles.filter((v) => !busyVehicles.has(v.vehicle_id));

  const suggestedPairs = [];
  const pairCount = Math.min(freeInstructors.length, freeVehicles.length);
  for (let idx = 0; idx < pairCount; idx += 1) {
    suggestedPairs.push({
      instructor: freeInstructors[idx],
      vehicle: freeVehicles[idx],
    });
  }

  return {
    query: {
      vehicleType: query.vehicleType,
      startDate: dates[0],
      endDate: dates[dates.length - 1],
      days: dates.length,
      startTime: window.startTime,
      endTime: window.endTime,
      durationMinutes,
      preferFemale: Boolean(query.preferFemale),
      pickupRequired: Boolean(query.pickupRequired),
    },
    dates,
    freeInstructors,
    freeVehicles,
    suggestedPairs,
    heldCount: activeHolds.length,
    heldPairs: activeHolds.map((h) => ({
      instructorId: h.instructor_id,
      vehicleId: h.vehicle_id,
      expiresAt: h.expires_at,
      remainingSeconds: h.remaining_seconds,
    })),
    isAvailable: suggestedPairs.length > 0,
  };
}

/**
 * Atomic transaction: create enrollment + bulk-insert all COURSE slots (10/20/30 days).
 */
export async function enrollLearner(input, actor, authorization) {
  // Enforce RBAC ownership: PARENT can only enroll linked children; SELF only self; CHILD blocked at route
  assertLearnerAccess(actor, input.learnerId);

  const isSelfOrParent = actor?.role === ROLES.LEARNER_SELF || actor?.role === ROLES.PARENT;
  let paymentInvoiceId = input.paymentInvoiceId || null;
  let paymentStatus = 'WAIVED';

  if (isSelfOrParent || paymentInvoiceId) {
    const verified = await verifyPaidInvoice({
      invoiceId: paymentInvoiceId,
      learnerId: input.learnerId,
      courseType: input.courseType,
      authorization,
    });
    paymentInvoiceId = verified.id;
    paymentStatus = 'PAID';
  }

  const catalog = COURSE_CATALOG[input.courseType];
  if (!catalog) {
    throw new AppError(`Unknown course type: ${input.courseType}`, 400, 'INVALID_COURSE_TYPE');
  }

  const vehicleType = input.vehicleType || catalog.vehicleType;
  if (input.courseType === 'TWO_WHEELER' && vehicleType !== 'SCOOTER') {
    throw new AppError('TWO_WHEELER course must use vehicleType SCOOTER', 400, 'VEHICLE_TYPE_MISMATCH');
  }
  if ((input.courseType === 'CAR_LEARNER' || input.courseType === 'CAR_PLUS_LICENCE') && vehicleType !== 'CAR') {
    throw new AppError(`${input.courseType} course must use vehicleType CAR`, 400, 'VEHICLE_TYPE_MISMATCH');
  }

  const slotType = input.courseType === 'REFRESHER' ? SLOT_TYPES.REFRESHER : SLOT_TYPES.COURSE;
  const durationMinutes =
    input.courseType === 'REFRESHER'
      ? catalog.durationMinutes
      : getLessonDurationMinutes(vehicleType, SLOT_TYPES.COURSE);

  const totalLessons = input.days || catalog.defaultLessons;
  const window = assertWithinOperatingHours(input.startTime, durationMinutes);
  const dates = generateLessonDates(input.startDate, totalLessons, input.excludeWeekdays || []);

  const result = await withTransaction(async (client) => {
    let chosenInstructorId = input.instructorId;
    let chosenVehicleId = input.vehicleId;

    if (!chosenInstructorId || !chosenVehicleId) {
      const [instructors, vehicles, conflicts, activeHolds] = await Promise.all([
        repo.findEligibleInstructors(
          {
            vehicleType,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            preferFemale: input.preferFemaleInstructor,
            pickupRequired: input.pickupRequired,
          },
          client
        ),
        repo.findEligibleVehicles(vehicleType, client),
        repo.findOverlappingBookings(
          {
            dates,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
          },
          client
        ),
        repo.findOverlappingActiveHolds(
          {
            dates,
            startMinute: window.startMinute,
            endMinute: window.endMinute,
            excludeUserId: actor?.userId || null,
          },
          client
        ),
      ]);

      const busyInstructors = new Set([
        ...conflicts.map((c) => c.instructor_id),
        ...activeHolds.map((h) => h.instructor_id),
      ]);
      const busyVehicles = new Set([
        ...conflicts.map((c) => c.vehicle_id),
        ...activeHolds.map((h) => h.vehicle_id),
      ]);

      if (!chosenInstructorId) {
        const freeInst = instructors.find((i) => !busyInstructors.has(i.instructor_id));
        if (!freeInst) {
          throw new AppError(
            `No constant instructor is free for all ${totalLessons} days at ${window.startTime}-${window.endTime} matching the selected preferences.`,
            409,
            'NO_CONSTANT_INSTRUCTOR_AVAILABLE'
          );
        }
        chosenInstructorId = freeInst.instructor_id;
      }

      if (!chosenVehicleId) {
        const freeVeh = vehicles.find((v) => !busyVehicles.has(v.vehicle_id));
        if (!freeVeh) {
          throw new AppError(
            `No constant ${vehicleType} is free for all ${totalLessons} days at ${window.startTime}-${window.endTime}.`,
            409,
            'NO_CONSTANT_VEHICLE_AVAILABLE'
          );
        }
        chosenVehicleId = freeVeh.vehicle_id;
      }
    }

    // Validate chosen instructor & vehicle rules explicitly before insert
    const instructor = await repo.getInstructorById(chosenInstructorId, client);
    if (!instructor || !instructor.is_active) {
      throw new AppError(`Instructor ${chosenInstructorId} not found or inactive.`, 404, 'INSTRUCTOR_NOT_FOUND');
    }
    if (instructor.vehicle_specialization !== 'BOTH' && instructor.vehicle_specialization !== vehicleType) {
      throw new AppError(
        `Instructor ${instructor.instructor_name} is not specialized for ${vehicleType}.`,
        400,
        'INSTRUCTOR_SPECIALIZATION_MISMATCH'
      );
    }
    if (!isWithinShift(window.startMinute, window.endMinute, instructor.shift_start_minute, instructor.shift_end_minute)) {
      throw new AppError(
        `Slot ${window.startTime}-${window.endTime} is outside ${instructor.instructor_name}'s shift (${instructor.shift_start}-${instructor.shift_end}).`,
        400,
        'OUTSIDE_INSTRUCTOR_SHIFT'
      );
    }
    if (input.preferFemaleInstructor && instructor.gender !== 'FEMALE') {
      throw new AppError(
        `Selected instructor ${instructor.instructor_name} does not match female instructor preference.`,
        400,
        'FEMALE_PREFERENCE_MISMATCH'
      );
    }
    if (input.pickupRequired && !instructor.home_pickup_capable) {
      throw new AppError(
        `Selected instructor ${instructor.instructor_name} is not marked home-pickup capable.`,
        400,
        'PICKUP_CAPABILITY_MISMATCH'
      );
    }

    const vehicle = await repo.getVehicleById(chosenVehicleId, client);
    if (!vehicle || !vehicle.is_active) {
      throw new AppError(`Vehicle ${chosenVehicleId} not found or inactive.`, 404, 'VEHICLE_NOT_FOUND');
    }
    if (vehicle.vehicle_type !== vehicleType) {
      throw new AppError(`Vehicle ${vehicle.label} is not a ${vehicleType}.`, 400, 'VEHICLE_TYPE_MISMATCH');
    }
    if (vehicle.status !== 'AVAILABLE') {
      throw new AppError(
        `Vehicle ${vehicle.label} is currently ${vehicle.status} and cannot be enrolled.`,
        409,
        'VEHICLE_UNAVAILABLE'
      );
    }

    // Serialize concurrent hold/enroll operations for this instructor+vehicle pair
    await repo.acquireSlotAdvisoryLocks(
      { instructorId: instructor.instructor_id, vehicleId: vehicle.vehicle_id },
      client
    );
    await repo.expireStaleHolds(client);

    // Block enrollment if ANOTHER user currently holds this instructor or vehicle in checkout
    const competingHolds = await repo.findOverlappingActiveHolds(
      {
        dates,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        instructorId: instructor.instructor_id,
        vehicleId: vehicle.vehicle_id,
        excludeUserId: actor?.userId || null,
      },
      client
    );
    if (competingHolds.length > 0) {
      const first = competingHolds[0];
      const mins = Math.max(1, Math.ceil((first.remaining_seconds || 60) / 60));
      throw new AppError(
        `This instructor/vehicle slot is temporarily held by another learner completing checkout. Try again in ~${mins} min or choose another pair.`,
        409,
        'SLOT_HELD',
        { expiresAt: first.expires_at, remainingSeconds: first.remaining_seconds }
      );
    }

    const enrollment = await repo.insertEnrollment(
      {
        learnerId: input.learnerId,
        learnerName: input.learnerName,
        courseType: input.courseType,
        vehicleType,
        totalLessons,
        theorySessionsTotal: catalog.theorySessions,
        simulatorSessionsTotal: catalog.simulatorSessions,
        primaryInstructorId: instructor.instructor_id,
        primaryVehicleId: vehicle.vehicle_id,
        pickupRequired: input.pickupRequired,
        pickupAddress: input.pickupAddress,
        preferFemaleInstructor: input.preferFemaleInstructor,
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        preferredStartTime: window.startTime,
        createdBy: actor?.userId || 'SYSTEM',
        paymentInvoiceId,
        paymentStatus,
      },
      client
    );

    const slotRows = dates.map((d, idx) => ({
      enrollmentId: enrollment.id,
      learnerId: input.learnerId,
      learnerName: input.learnerName,
      instructorId: instructor.instructor_id,
      vehicleId: vehicle.vehicle_id,
      slotType,
      vehicleType,
      slotDate: d,
      startTime: window.startTime,
      endTime: window.endTime,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
      durationMinutes,
      lessonNumber: idx + 1,
      status: SLOT_STATUS.SCHEDULED,
      pickupRequired: input.pickupRequired,
      pickupAddress: input.pickupAddress,
      notes: input.notes || null,
      priceInr: 0, // Course fee billed via Billing module
    }));

    const slots = await repo.bulkInsertSlots(slotRows, client);

    // Atomically mark the caller's temporary hold as CONVERTED (if present)
    if (input.holdId) {
      await repo.convertSlotHold(input.holdId, enrollment.id, client);
    }

    const payload = {
      enrollmentId: enrollment.id,
      learnerId: enrollment.learner_id,
      learnerName: enrollment.learner_name,
      parentUserId: actor?.role === ROLES.PARENT ? actor.userId : null,
      courseType: enrollment.course_type,
      vehicleType: enrollment.vehicle_type,
      primaryInstructorId: instructor.instructor_id,
      primaryVehicleId: vehicle.vehicle_id,
      totalLessons,
      startDate: enrollment.start_date,
      endDate: enrollment.end_date,
      startTime: window.startTime,
      endTime: window.endTime,
    };

    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.ENROLLMENT_CREATED,
        aggregateType: 'enrollment',
        aggregateId: enrollment.id,
        payload,
      },
      client
    );

    return { enrollment, slots, eventId, eventPayload: payload, instructor, vehicle };
  });

  // Async best-effort publish (never breaks enrollment if Redis is down)
  await eventBus.publish(DOMAIN_EVENTS.ENROLLMENT_CREATED, result.eventPayload, {
    eventId: result.eventId,
  });

  return {
    enrollment: {
      ...result.enrollment,
      primary_instructor_name: result.instructor.instructor_name,
      primary_vehicle_label: result.vehicle.label,
    },
    slotsCreated: result.slots.length,
    slots: result.slots,
  };
}

/**
 * List free instructors & vehicles for a single ad-hoc EXTRA / TRIAL / REFRESHER lesson.
 * Floats the learner's primary instructor to the top if free.
 */
export async function findExtraAvailability(query) {
  const durationMinutes = getLessonDurationMinutes(query.vehicleType, query.slotType);
  const window = assertWithinOperatingHours(query.time, durationMinutes);

  const [instructors, vehicles, conflicts, primaryEnrollment] = await Promise.all([
    repo.findEligibleInstructors({
      vehicleType: query.vehicleType,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
      preferFemale: query.preferFemale,
      pickupRequired: query.pickupRequired,
    }),
    repo.findEligibleVehicles(query.vehicleType),
    repo.findOverlappingBookings({
      dates: [query.date],
      startMinute: window.startMinute,
      endMinute: window.endMinute,
    }),
    query.learnerId ? repo.getPrimaryInstructorForLearner(query.learnerId, query.vehicleType) : null,
  ]);

  const busyInstructors = new Set(conflicts.map((c) => c.instructor_id));
  const busyVehicles = new Set(conflicts.map((c) => c.vehicle_id));
  const primaryId = primaryEnrollment?.primary_instructor_id || null;

  const freeInstructors = instructors
    .filter((i) => !busyInstructors.has(i.instructor_id))
    .map((i) => ({
      ...i,
      isPrimary: Boolean(primaryId && i.instructor_id === primaryId),
    }))
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));

  const freeVehicles = vehicles
    .filter((v) => !busyVehicles.has(v.vehicle_id))
    .map((v) => ({
      ...v,
      isPrimaryVehicle: Boolean(
        primaryEnrollment?.primary_vehicle_id && v.vehicle_id === primaryEnrollment.primary_vehicle_id
      ),
    }))
    .sort((a, b) => Number(b.isPrimaryVehicle) - Number(a.isPrimaryVehicle));

  return {
    date: query.date,
    startTime: window.startTime,
    endTime: window.endTime,
    durationMinutes,
    slotType: query.slotType,
    priceInr:
      query.slotType === SLOT_TYPES.EXTRA
        ? EXTRA_LESSON_RATE_INR
        : query.slotType === SLOT_TYPES.REFRESHER
          ? COURSE_CATALOG.REFRESHER.priceInr
          : 0,
    primaryInstructorId: primaryId,
    freeInstructors,
    freeVehicles,
  };
}

/**
 * Book a single ad-hoc EXTRA, TRIAL, or REFRESHER lesson slot.
 */
export async function bookExtraLesson(input, actor) {
  assertLearnerAccess(actor, input.learnerId);
  if (actor?.role === ROLES.LEARNER_CHILD) {
    throw new AppError('Child learners have read-only scheduling access.', 403, 'FORBIDDEN');
  }

  const durationMinutes = getLessonDurationMinutes(input.vehicleType, input.slotType);
  const window = assertWithinOperatingHours(input.time, durationMinutes);
  const priceInr =
    input.slotType === SLOT_TYPES.EXTRA
      ? EXTRA_LESSON_RATE_INR
      : input.slotType === SLOT_TYPES.REFRESHER
        ? COURSE_CATALOG.REFRESHER.priceInr
        : 0;

  const result = await withTransaction(async (client) => {
    const instructor = await repo.getInstructorById(input.instructorId, client);
    if (!instructor || !instructor.is_active) {
      throw new AppError(`Instructor ${input.instructorId} not found or inactive.`, 404, 'INSTRUCTOR_NOT_FOUND');
    }
    if (instructor.vehicle_specialization !== 'BOTH' && instructor.vehicle_specialization !== input.vehicleType) {
      throw new AppError(
        `Instructor ${instructor.instructor_name} does not teach ${input.vehicleType}.`,
        400,
        'INSTRUCTOR_SPECIALIZATION_MISMATCH'
      );
    }
    if (!isWithinShift(window.startMinute, window.endMinute, instructor.shift_start_minute, instructor.shift_end_minute)) {
      throw new AppError(
        `Time ${window.startTime}-${window.endTime} is outside ${instructor.instructor_name}'s shift (${instructor.shift_start}-${instructor.shift_end}).`,
        400,
        'OUTSIDE_INSTRUCTOR_SHIFT'
      );
    }

    const vehicle = await repo.getVehicleById(input.vehicleId, client);
    if (!vehicle || !vehicle.is_active || vehicle.status !== 'AVAILABLE') {
      throw new AppError(`Vehicle ${input.vehicleId} is unavailable for booking.`, 409, 'VEHICLE_UNAVAILABLE');
    }
    if (vehicle.vehicle_type !== input.vehicleType) {
      throw new AppError(`Vehicle ${vehicle.label} is not a ${input.vehicleType}.`, 400, 'VEHICLE_TYPE_MISMATCH');
    }

    const slot = await repo.insertSingleSlot(
      {
        enrollmentId: input.enrollmentId || null,
        learnerId: input.learnerId,
        learnerName: input.learnerName,
        instructorId: instructor.instructor_id,
        vehicleId: vehicle.vehicle_id,
        slotType: input.slotType,
        vehicleType: input.vehicleType,
        slotDate: input.date,
        startTime: window.startTime,
        endTime: window.endTime,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        durationMinutes,
        lessonNumber: null,
        status: SLOT_STATUS.SCHEDULED,
        pickupRequired: input.pickupRequired,
        pickupAddress: input.pickupAddress,
        notes: input.notes || null,
        priceInr,
      },
      client
    );

    await repo.recordSlotAudit(
      {
        slotId: slot.id,
        action: 'SLOT_BOOKED',
        actorId: actor?.userId,
        actorRole: actor?.role,
        toState: { status: slot.status, slotType: slot.slot_type, priceInr },
        reason: `${input.slotType} lesson booked`,
      },
      client
    );

    const payload = {
      slotId: slot.id,
      learnerId: slot.learner_id,
      instructorId: slot.instructor_id,
      vehicleId: slot.vehicle_id,
      slotType: slot.slot_type,
      slotDate: slot.slot_date,
      startTime: slot.start_time,
      endTime: slot.end_time,
      priceInr,
    };

    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.SLOT_BOOKED,
        aggregateType: 'lesson_slot',
        aggregateId: slot.id,
        payload,
      },
      client
    );

    return { slot, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.SLOT_BOOKED, result.payload, { eventId: result.eventId });
  return result.slot;
}

/**
 * Mark lesson completed and decrement COURSE quota atomically.
 */
export async function completeSlot(slotId, input, actor) {
  const result = await withTransaction(async (client) => {
    const slot = await repo.getSlotById(slotId, client, { forUpdate: true });
    if (!slot) {
      throw new AppError('Lesson slot not found.', 404, 'SLOT_NOT_FOUND');
    }

    if (actor?.role === ROLES.INSTRUCTOR) {
      const actorInstId = actor.instructorId || actor.userId;
      if (slot.instructor_id !== actorInstId) {
        throw new AppError('Instructors can only complete their own assigned lessons.', 403, 'FORBIDDEN');
      }
    }

    if (slot.status === SLOT_STATUS.COMPLETED) {
      throw new AppError('Lesson slot is already marked completed.', 409, 'ALREADY_COMPLETED');
    }
    if (![SLOT_STATUS.SCHEDULED, SLOT_STATUS.NEEDS_SUBSTITUTE].includes(slot.status)) {
      throw new AppError(
        `Cannot complete a slot with status ${slot.status}.`,
        409,
        'INVALID_SLOT_TRANSITION'
      );
    }

    const shouldDeductQuota =
      slot.slot_type === SLOT_TYPES.COURSE && Boolean(slot.enrollment_id) && !slot.quota_deducted;

    const { rows: updatedRows } = await client.query(
      `
      UPDATE scheduling.lesson_slots
      SET status = 'COMPLETED',
          completed_at = NOW(),
          quota_deducted = CASE WHEN $2 THEN TRUE ELSE quota_deducted END,
          notes = COALESCE($3, notes)
      WHERE id = $1
      RETURNING *, TO_CHAR(start_time, 'HH24:MI') AS start_time, TO_CHAR(end_time, 'HH24:MI') AS end_time
      `,
      [slotId, shouldDeductQuota, input.notes || null]
    );
    const updatedSlot = updatedRows[0];

    let updatedEnrollment = null;
    if (shouldDeductQuota) {
      updatedEnrollment = await repo.decrementEnrollmentQuota(
        slot.enrollment_id,
        { markCompletedLesson: true },
        client
      );
    }

    await repo.recordSlotAudit(
      {
        slotId,
        action: 'SLOT_COMPLETED',
        actorId: actor?.userId,
        actorRole: actor?.role,
        fromState: { status: slot.status, quotaDeducted: slot.quota_deducted },
        toState: { status: updatedSlot.status, quotaDeducted: updatedSlot.quota_deducted },
        reason: input.notes || 'Lesson completed',
      },
      client
    );

    const payload = {
      slotId: updatedSlot.id,
      enrollmentId: updatedSlot.enrollment_id,
      learnerId: updatedSlot.learner_id,
      instructorId: updatedSlot.instructor_id,
      vehicleId: updatedSlot.vehicle_id,
      slotType: updatedSlot.slot_type,
      durationMinutes: updatedSlot.duration_minutes,
      quotaDeducted: shouldDeductQuota,
      remainingLessons: updatedEnrollment?.remaining_lessons ?? null,
    };

    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.SLOT_COMPLETED,
        aggregateType: 'lesson_slot',
        aggregateId: updatedSlot.id,
        payload,
      },
      client
    );

    return { slot: updatedSlot, enrollment: updatedEnrollment, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.SLOT_COMPLETED, result.payload, { eventId: result.eventId });
  return {
    slot: result.slot,
    enrollment: result.enrollment,
  };
}

/**
 * Cancel a slot enforcing the 3-hour cancellation rule:
 * - < 3 hours before start => LATE_CANCEL (still deducts 1 lesson for COURSE slots)
 * - >= 3 hours before start => CANCELLED (frees the slot without quota deduction)
 */
export async function cancelSlot(slotId, input, actor) {
  const now =
    input.nowIso && env.nodeEnv !== 'production' ? new Date(input.nowIso) : new Date();

  const result = await withTransaction(async (client) => {
    const slot = await repo.getSlotById(slotId, client, { forUpdate: true });
    if (!slot) {
      throw new AppError('Lesson slot not found.', 404, 'SLOT_NOT_FOUND');
    }

    if (actor?.role === ROLES.LEARNER_CHILD) {
      throw new AppError('Child learners cannot cancel lessons directly.', 403, 'FORBIDDEN');
    }
    assertLearnerAccess(actor, slot.learner_id);

    if (![SLOT_STATUS.SCHEDULED, SLOT_STATUS.NEEDS_SUBSTITUTE].includes(slot.status)) {
      throw new AppError(
        `Cannot cancel a slot with status ${slot.status}.`,
        409,
        'INVALID_SLOT_TRANSITION'
      );
    }

    const rule = evaluateCancellationRule(slot.slot_date, slot.start_time, now);
    const newStatus = rule.isLateCancel ? SLOT_STATUS.LATE_CANCEL : SLOT_STATUS.CANCELLED;
    const shouldDeductQuota =
      rule.isLateCancel &&
      slot.slot_type === SLOT_TYPES.COURSE &&
      Boolean(slot.enrollment_id) &&
      !slot.quota_deducted;

    const { rows: updatedRows } = await client.query(
      `
      UPDATE scheduling.lesson_slots
      SET status = $2,
          cancelled_at = NOW(),
          cancellation_reason = $3,
          quota_deducted = CASE WHEN $4 THEN TRUE ELSE quota_deducted END
      WHERE id = $1
      RETURNING *, TO_CHAR(start_time, 'HH24:MI') AS start_time, TO_CHAR(end_time, 'HH24:MI') AS end_time
      `,
      [slotId, newStatus, input.reason || null, shouldDeductQuota]
    );
    const updatedSlot = updatedRows[0];

    let updatedEnrollment = null;
    if (shouldDeductQuota) {
      updatedEnrollment = await repo.decrementEnrollmentQuota(
        slot.enrollment_id,
        { markCompletedLesson: false },
        client
      );
    }

    await repo.recordSlotAudit(
      {
        slotId,
        action: rule.isLateCancel ? 'SLOT_LATE_CANCELLED' : 'SLOT_CANCELLED',
        actorId: actor?.userId,
        actorRole: actor?.role,
        fromState: { status: slot.status },
        toState: { status: newStatus, quotaDeducted: shouldDeductQuota, rule },
        reason: input.reason || (rule.isLateCancel ? 'Cancelled < 3 hours before start' : 'Free cancellation'),
      },
      client
    );

    const payload = {
      slotId: updatedSlot.id,
      enrollmentId: updatedSlot.enrollment_id,
      learnerId: updatedSlot.learner_id,
      instructorId: updatedSlot.instructor_id,
      vehicleId: updatedSlot.vehicle_id,
      slotDate: updatedSlot.slot_date,
      startTime: updatedSlot.start_time,
      status: newStatus,
      isLateCancel: rule.isLateCancel,
      minutesUntilStart: rule.minutesUntilStart,
      quotaDeducted: shouldDeductQuota,
      remainingLessons: updatedEnrollment?.remaining_lessons ?? null,
    };

    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.SLOT_CANCELLED,
        aggregateType: 'lesson_slot',
        aggregateId: updatedSlot.id,
        payload,
      },
      client
    );

    return { slot: updatedSlot, enrollment: updatedEnrollment, rule, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.SLOT_CANCELLED, result.payload, { eventId: result.eventId });
  return {
    slot: result.slot,
    enrollment: result.enrollment,
    cancellationRule: result.rule,
    quotaDeducted: result.payload.quotaDeducted,
  };
}

/**
 * Reschedule a single slot to a new date/time atomically (frees the old slot).
 */
export async function rescheduleSlot(slotId, input, actor) {
  const result = await withTransaction(async (client) => {
    const oldSlot = await repo.getSlotById(slotId, client, { forUpdate: true });
    if (!oldSlot) {
      throw new AppError('Lesson slot not found.', 404, 'SLOT_NOT_FOUND');
    }
    if (actor?.role === ROLES.LEARNER_CHILD) {
      throw new AppError('Child learners cannot reschedule lessons directly.', 403, 'FORBIDDEN');
    }
    assertLearnerAccess(actor, oldSlot.learner_id);

    if (![SLOT_STATUS.SCHEDULED, SLOT_STATUS.NEEDS_SUBSTITUTE].includes(oldSlot.status)) {
      throw new AppError(`Cannot reschedule slot with status ${oldSlot.status}.`, 409, 'INVALID_SLOT_TRANSITION');
    }

    const isStaff = actor?.role === ROLES.ADMIN || actor?.role === ROLES.OFFICE_STAFF;
    if (!isStaff) {
      const rule = evaluateCancellationRule(oldSlot.slot_date, oldSlot.start_time, new Date());
      if (rule.isLateCancel) {
        throw new AppError(
          `Self-reschedule is only free at least ${rule.thresholdHours} hours before start time.`,
          409,
          'RESCHEDULE_WINDOW_CLOSED',
          rule
        );
      }
    }

    const targetInstructorId = input.instructorId || oldSlot.instructor_id;
    const targetVehicleId = input.vehicleId || oldSlot.vehicle_id;
    const window = assertWithinOperatingHours(input.time, oldSlot.duration_minutes);

    const instructor = await repo.getInstructorById(targetInstructorId, client);
    if (!instructor || !instructor.is_active) {
      throw new AppError(`Instructor ${targetInstructorId} not found or inactive.`, 404, 'INSTRUCTOR_NOT_FOUND');
    }
    if (!isWithinShift(window.startMinute, window.endMinute, instructor.shift_start_minute, instructor.shift_end_minute)) {
      throw new AppError(
        `Requested time ${window.startTime}-${window.endTime} is outside ${instructor.instructor_name}'s shift.`,
        400,
        'OUTSIDE_INSTRUCTOR_SHIFT'
      );
    }
    const vehicle = await repo.getVehicleById(targetVehicleId, client);
    if (!vehicle || !vehicle.is_active || vehicle.status !== 'AVAILABLE') {
      throw new AppError(`Vehicle ${targetVehicleId} is unavailable.`, 409, 'VEHICLE_UNAVAILABLE');
    }

    // Mark old slot RESCHEDULED first to release partial unique/exclusion constraint
    await client.query(
      `UPDATE scheduling.lesson_slots SET status = 'RESCHEDULED', cancellation_reason = $2 WHERE id = $1`,
      [slotId, input.reason || 'Rescheduled to new slot']
    );

    const newSlot = await repo.insertSingleSlot(
      {
        enrollmentId: oldSlot.enrollment_id,
        learnerId: oldSlot.learner_id,
        learnerName: oldSlot.learner_name,
        instructorId: targetInstructorId,
        vehicleId: targetVehicleId,
        slotType: oldSlot.slot_type,
        vehicleType: oldSlot.vehicle_type,
        slotDate: input.date,
        startTime: window.startTime,
        endTime: window.endTime,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        durationMinutes: oldSlot.duration_minutes,
        lessonNumber: oldSlot.lesson_number,
        status: SLOT_STATUS.SCHEDULED,
        pickupRequired: oldSlot.pickup_required,
        pickupAddress: oldSlot.pickup_address,
        notes: oldSlot.notes,
        priceInr: oldSlot.price_inr,
      },
      client
    );

    await client.query(
      `UPDATE scheduling.lesson_slots SET rescheduled_from_slot_id = $2 WHERE id = $1`,
      [newSlot.id, oldSlot.id]
    );

    await repo.recordSlotAudit(
      {
        slotId: oldSlot.id,
        action: 'SLOT_RESCHEDULED',
        actorId: actor?.userId,
        actorRole: actor?.role,
        fromState: { date: oldSlot.slot_date, time: oldSlot.start_time, status: oldSlot.status },
        toState: { date: newSlot.slot_date, time: newSlot.start_time, newSlotId: newSlot.id },
        reason: input.reason || 'Rescheduled',
      },
      client
    );

    const payload = {
      oldSlotId: oldSlot.id,
      newSlotId: newSlot.id,
      learnerId: oldSlot.learner_id,
      newDate: newSlot.slot_date,
      newStartTime: newSlot.start_time,
    };

    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.SLOT_RESCHEDULED,
        aggregateType: 'lesson_slot',
        aggregateId: newSlot.id,
        payload,
      },
      client
    );

    return { oldSlotId: oldSlot.id, newSlot, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.SLOT_RESCHEDULED, result.payload, { eventId: result.eventId });
  return { oldSlotId: result.oldSlotId, newSlot: result.newSlot };
}

/**
 * Single-day exception reassignment: swap substitute instructor or replacement vehicle for ONE day only.
 * Never modifies the enrollment's primary instructor/vehicle or the other 19-29 lesson slots.
 */
export async function reassignSlot(slotId, input, actor) {
  if (!input.instructorId && !input.vehicleId) {
    throw new AppError(
      'Provide at least one of instructorId or vehicleId to reassign.',
      400,
      'NOTHING_TO_REASSIGN'
    );
  }

  const result = await withTransaction(async (client) => {
    const slot = await repo.getSlotById(slotId, client, { forUpdate: true });
    if (!slot) {
      throw new AppError('Lesson slot not found.', 404, 'SLOT_NOT_FOUND');
    }
    if (![SLOT_STATUS.SCHEDULED, SLOT_STATUS.NEEDS_SUBSTITUTE].includes(slot.status)) {
      throw new AppError(
        `Only SCHEDULED or NEEDS_SUBSTITUTE slots can be reassigned (current: ${slot.status}).`,
        409,
        'INVALID_SLOT_TRANSITION'
      );
    }

    const nextInstructorId = input.instructorId || slot.instructor_id;
    const nextVehicleId = input.vehicleId || slot.vehicle_id;

    if (input.instructorId) {
      const inst = await repo.getInstructorById(nextInstructorId, client);
      if (!inst || !inst.is_active) {
        throw new AppError(`Substitute instructor ${nextInstructorId} not found or inactive.`, 404, 'INSTRUCTOR_NOT_FOUND');
      }
      if (inst.vehicle_specialization !== 'BOTH' && inst.vehicle_specialization !== slot.vehicle_type) {
        throw new AppError(
          `Substitute instructor ${inst.instructor_name} does not teach ${slot.vehicle_type}.`,
          400,
          'INSTRUCTOR_SPECIALIZATION_MISMATCH'
        );
      }
      if (!isWithinShift(slot.start_minute, slot.end_minute, inst.shift_start_minute, inst.shift_end_minute)) {
        throw new AppError(
          `Slot ${slot.start_time}-${slot.end_time} falls outside ${inst.instructor_name}'s shift (${inst.shift_start}-${inst.shift_end}).`,
          400,
          'OUTSIDE_INSTRUCTOR_SHIFT'
        );
      }
    }

    if (input.vehicleId) {
      const veh = await repo.getVehicleById(nextVehicleId, client);
      if (!veh || !veh.is_active || veh.status !== 'AVAILABLE') {
        throw new AppError(`Replacement vehicle ${nextVehicleId} is unavailable.`, 409, 'VEHICLE_UNAVAILABLE');
      }
      if (veh.vehicle_type !== slot.vehicle_type) {
        throw new AppError(`Replacement vehicle ${veh.label} is not a ${slot.vehicle_type}.`, 400, 'VEHICLE_TYPE_MISMATCH');
      }
    }

    const { rows: updatedRows } = await client.query(
      `
      UPDATE scheduling.lesson_slots
      SET instructor_id = $2,
          vehicle_id = $3,
          reassigned_from_instructor_id = CASE WHEN $2 <> instructor_id THEN instructor_id ELSE reassigned_from_instructor_id END,
          reassigned_from_vehicle_id = CASE WHEN $3 <> vehicle_id THEN vehicle_id ELSE reassigned_from_vehicle_id END,
          status = 'SCHEDULED',
          notes = CONCAT_WS(' | ', notes, $4)
      WHERE id = $1
      RETURNING *, TO_CHAR(start_time, 'HH24:MI') AS start_time, TO_CHAR(end_time, 'HH24:MI') AS end_time
      `,
      [slotId, nextInstructorId, nextVehicleId, `Reassigned: ${input.reason}`]
    );
    const updatedSlot = updatedRows[0];

    await repo.recordSlotAudit(
      {
        slotId,
        action: 'SLOT_REASSIGNED',
        actorId: actor?.userId,
        actorRole: actor?.role,
        fromState: { instructorId: slot.instructor_id, vehicleId: slot.vehicle_id, status: slot.status },
        toState: { instructorId: nextInstructorId, vehicleId: nextVehicleId, status: 'SCHEDULED' },
        reason: input.reason,
      },
      client
    );

    const payload = {
      slotId: updatedSlot.id,
      learnerId: updatedSlot.learner_id,
      slotDate: updatedSlot.slot_date,
      startTime: updatedSlot.start_time,
      previousInstructorId: slot.instructor_id,
      newInstructorId: nextInstructorId,
      previousVehicleId: slot.vehicle_id,
      newVehicleId: nextVehicleId,
      reason: input.reason,
    };

    const eventId = await repo.insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.SLOT_REASSIGNED,
        aggregateType: 'lesson_slot',
        aggregateId: updatedSlot.id,
        payload,
      },
      client
    );

    return { slot: updatedSlot, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.SLOT_REASSIGNED, result.payload, { eventId: result.eventId });
  return result.slot;
}

/**
 * Handle VEHICLE_BREAKDOWN event ("Car 7 won't start!").
 * Marks ONLY the affected date's SCHEDULED slots as NEEDS_SUBSTITUTE and suggests free replacement vehicles.
 */
export async function handleVehicleBreakdown(input, actor) {
  const result = await withTransaction(async (client) => {
    if (input.eventId) {
      const isNew = await repo.markEventProcessed(input.eventId, DOMAIN_EVENTS.VEHICLE_BREAKDOWN, client);
      if (!isNew) {
        return { duplicate: true, affectedSlots: [] };
      }
    }

    const vehicle = await repo.updateVehicleStatus(input.vehicleId, input.markVehicleStatus, client);
    if (!vehicle) {
      throw new AppError(`Vehicle ${input.vehicleId} not found.`, 404, 'VEHICLE_NOT_FOUND');
    }

    const { rows: affected } = await client.query(
      `
      UPDATE scheduling.lesson_slots
      SET status = 'NEEDS_SUBSTITUTE',
          notes = CONCAT_WS(' | ', notes, $3)
      WHERE vehicle_id = $1
        AND slot_date = $2
        AND status = 'SCHEDULED'
      RETURNING *, TO_CHAR(start_time, 'HH24:MI') AS start_time, TO_CHAR(end_time, 'HH24:MI') AS end_time
      `,
      [input.vehicleId, input.date, `Vehicle breakdown: ${input.reason}`]
    );

    const suggestions = [];
    for (const slot of affected) {
      const [vehicles, conflicts] = await Promise.all([
        repo.findEligibleVehicles(slot.vehicle_type, client),
        repo.findOverlappingBookings(
          { dates: [slot.slot_date], startMinute: slot.start_minute, endMinute: slot.end_minute },
          client
        ),
      ]);
      const busyVehicles = new Set(conflicts.map((c) => c.vehicle_id));
      const replacementVehicles = vehicles.filter((v) => !busyVehicles.has(v.vehicle_id));

      await repo.recordSlotAudit(
        {
          slotId: slot.id,
          action: 'MARKED_NEEDS_SUBSTITUTE_BREAKDOWN',
          actorId: actor?.userId || 'FLEET_EVENT',
          actorRole: actor?.role || 'SYSTEM',
          fromState: { status: 'SCHEDULED', vehicleId: slot.vehicle_id },
          toState: { status: 'NEEDS_SUBSTITUTE' },
          reason: input.reason,
        },
        client
      );

      await repo.insertOutboxEvent(
        {
          eventType: DOMAIN_EVENTS.SLOT_NEEDS_SUBSTITUTE,
          aggregateType: 'lesson_slot',
          aggregateId: slot.id,
          payload: {
            slotId: slot.id,
            learnerId: slot.learner_id,
            slotDate: slot.slot_date,
            startTime: slot.start_time,
            cause: 'VEHICLE_BREAKDOWN',
            vehicleId: input.vehicleId,
            reason: input.reason,
          },
        },
        client
      );

      suggestions.push({
        slot,
        suggestedVehicles: replacementVehicles.slice(0, 5),
      });
    }

    return { duplicate: false, vehicle, affectedSlots: suggestions };
  });

  if (!result.duplicate) {
    for (const item of result.affectedSlots) {
      await eventBus.publish(DOMAIN_EVENTS.SLOT_NEEDS_SUBSTITUTE, {
        slotId: item.slot.id,
        learnerId: item.slot.learner_id,
        cause: 'VEHICLE_BREAKDOWN',
        vehicleId: input.vehicleId,
        date: input.date,
      });
    }
  }

  return result;
}

/**
 * Handle single-day instructor sick/leave event ("one instructor has called in sick").
 * Flags ONLY that date's slots as NEEDS_SUBSTITUTE and suggests free substitute instructors.
 */
export async function handleInstructorLeave(input, actor) {
  const result = await withTransaction(async (client) => {
    if (input.eventId) {
      const isNew = await repo.markEventProcessed(input.eventId, DOMAIN_EVENTS.INSTRUCTOR_LEAVE, client);
      if (!isNew) {
        return { duplicate: true, affectedSlots: [] };
      }
    }

    const instructor = await repo.getInstructorById(input.instructorId, client);
    if (!instructor) {
      throw new AppError(`Instructor ${input.instructorId} not found.`, 404, 'INSTRUCTOR_NOT_FOUND');
    }

    const { rows: affected } = await client.query(
      `
      UPDATE scheduling.lesson_slots
      SET status = 'NEEDS_SUBSTITUTE',
          notes = CONCAT_WS(' | ', notes, $3)
      WHERE instructor_id = $1
        AND slot_date = $2
        AND status = 'SCHEDULED'
      RETURNING *, TO_CHAR(start_time, 'HH24:MI') AS start_time, TO_CHAR(end_time, 'HH24:MI') AS end_time
      `,
      [input.instructorId, input.date, `Instructor leave: ${input.reason}`]
    );

    const suggestions = [];
    for (const slot of affected) {
      const [instructors, conflicts] = await Promise.all([
        repo.findEligibleInstructors(
          {
            vehicleType: slot.vehicle_type,
            startMinute: slot.start_minute,
            endMinute: slot.end_minute,
            pickupRequired: slot.pickup_required,
          },
          client
        ),
        repo.findOverlappingBookings(
          { dates: [slot.slot_date], startMinute: slot.start_minute, endMinute: slot.end_minute },
          client
        ),
      ]);
      const busyInstructors = new Set(conflicts.map((c) => c.instructor_id));
      const substitutes = instructors.filter(
        (i) => i.instructor_id !== input.instructorId && !busyInstructors.has(i.instructor_id)
      );

      await repo.recordSlotAudit(
        {
          slotId: slot.id,
          action: 'MARKED_NEEDS_SUBSTITUTE_LEAVE',
          actorId: actor?.userId || 'LEAVE_EVENT',
          actorRole: actor?.role || 'SYSTEM',
          fromState: { status: 'SCHEDULED', instructorId: slot.instructor_id },
          toState: { status: 'NEEDS_SUBSTITUTE' },
          reason: input.reason,
        },
        client
      );

      await repo.insertOutboxEvent(
        {
          eventType: DOMAIN_EVENTS.SLOT_NEEDS_SUBSTITUTE,
          aggregateType: 'lesson_slot',
          aggregateId: slot.id,
          payload: {
            slotId: slot.id,
            learnerId: slot.learner_id,
            slotDate: slot.slot_date,
            startTime: slot.start_time,
            cause: 'INSTRUCTOR_LEAVE',
            instructorId: input.instructorId,
            reason: input.reason,
          },
        },
        client
      );

      suggestions.push({
        slot,
        suggestedInstructors: substitutes.slice(0, 5),
      });
    }

    return { duplicate: false, instructor, affectedSlots: suggestions };
  });

  if (!result.duplicate) {
    for (const item of result.affectedSlots) {
      await eventBus.publish(DOMAIN_EVENTS.SLOT_NEEDS_SUBSTITUTE, {
        slotId: item.slot.id,
        learnerId: item.slot.learner_id,
        cause: 'INSTRUCTOR_LEAVE',
        instructorId: input.instructorId,
        date: input.date,
      });
    }
  }

  return result;
}

/**
 * List lesson slots enforcing role-scoped visibility.
 */
export async function getSlots(filters, actor) {
  const scoped = { ...filters };
  if (actor?.role === ROLES.INSTRUCTOR) {
    scoped.instructorId = actor.instructorId || actor.userId;
  } else if (actor?.role === ROLES.PARENT) {
    if (!actor.linkedLearnerId) {
      throw new AppError('Parent account has no linked learnerId.', 403, 'MISSING_LINKED_LEARNER');
    }
    scoped.learnerId = actor.linkedLearnerId;
  } else if (actor?.role === ROLES.LEARNER_SELF || actor?.role === ROLES.LEARNER_CHILD) {
    scoped.learnerId = actor.linkedLearnerId || actor.userId;
  }

  return repo.listSlots(scoped);
}

export async function getSlotDetails(slotId, actor) {
  const slot = await repo.getSlotById(slotId);
  if (!slot) {
    throw new AppError('Lesson slot not found.', 404, 'SLOT_NOT_FOUND');
  }
  if (actor?.role === ROLES.INSTRUCTOR && slot.instructor_id !== (actor.instructorId || actor.userId)) {
    throw new AppError('Instructors can only inspect their own assigned slots.', 403, 'FORBIDDEN');
  }
  if (
    actor?.role === ROLES.PARENT ||
    actor?.role === ROLES.LEARNER_SELF ||
    actor?.role === ROLES.LEARNER_CHILD
  ) {
    assertLearnerAccess(actor, slot.learner_id);
  }
  return slot;
}

export async function getEnrollments(filters, actor) {
  const scoped = { ...filters };
  if (actor?.role === ROLES.INSTRUCTOR) {
    scoped.instructorId = actor.instructorId || actor.userId;
  } else if (actor?.role === ROLES.PARENT) {
    scoped.learnerId = actor.linkedLearnerId;
  } else if (actor?.role === ROLES.LEARNER_SELF || actor?.role === ROLES.LEARNER_CHILD) {
    scoped.learnerId = actor.linkedLearnerId || actor.userId;
  }
  return repo.listEnrollments(scoped);
}

export async function getEnrollmentDetails(enrollmentId, actor) {
  const enrollment = await repo.getEnrollmentById(enrollmentId);
  if (!enrollment) {
    throw new AppError('Enrollment not found.', 404, 'ENROLLMENT_NOT_FOUND');
  }
  if (
    actor?.role === ROLES.PARENT ||
    actor?.role === ROLES.LEARNER_SELF ||
    actor?.role === ROLES.LEARNER_CHILD
  ) {
    assertLearnerAccess(actor, enrollment.learner_id);
  } else if (
    actor?.role === ROLES.INSTRUCTOR &&
    enrollment.primary_instructor_id !== (actor.instructorId || actor.userId)
  ) {
    throw new AppError('Instructors can only view their own assigned enrollments.', 403, 'FORBIDDEN');
  }
  const slots = await repo.listSlots({ enrollmentId });
  return { enrollment, slots };
}

export async function upsertShift(input) {
  const startMin = parseTimeToMinutes(input.shiftStart);
  const endMin = parseTimeToMinutes(input.shiftEnd);
  if (endMin <= startMin) {
    throw new AppError('shiftEnd must be after shiftStart.', 400, 'INVALID_SHIFT_WINDOW');
  }
  return repo.upsertInstructorShift({
    ...input,
    shiftStart: minutesToTime(startMin),
    shiftEnd: minutesToTime(endMin),
    shiftStartMinute: startMin,
    shiftEndMinute: endMin,
  });
}

/**
 * Trace who was driving a vehicle at an exact timestamp (supports Fleet traffic-fine attribution).
 */
export async function traceFineDriver(vehicleId, timestampIso) {
  const dt = new Date(timestampIso);
  if (Number.isNaN(dt.getTime())) {
    throw new AppError('Invalid timestamp format.', 400, 'INVALID_TIMESTAMP');
  }

  // Convert timestamp to Asia/Kolkata date & minutes-since-midnight
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);

  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const slotDate = `${map.year}-${map.month}-${map.day}`;
  const minuteOfDay = Number(map.hour) * 60 + Number(map.minute);

  const slot = await repo.findSlotByVehicleAndMinute(vehicleId, slotDate, minuteOfDay);
  return {
    vehicleId,
    timestamp: timestampIso,
    istDate: slotDate,
    istTime: minutesToTime(minuteOfDay),
    matched: Boolean(slot),
    driverRecord: slot
      ? {
          slotId: slot.id,
          instructorId: slot.instructor_id,
          instructorName: slot.instructor_name,
          learnerId: slot.learner_id,
          learnerName: slot.learner_name,
          slotStartTime: slot.start_time,
          slotEndTime: slot.end_time,
          status: slot.status,
        }
      : null,
  };
}

/**
 * BookMyShow-style temporary slot hold lock (default 10 minutes TTL).
 * Serialized with deterministic PostgreSQL advisory locks on instructor + vehicle so
 * simultaneous clicks from multiple learners never race or double-reserve.
 */
export async function createSlotHold(input, actor) {
  assertLearnerAccess(actor, input.learnerId);

  const catalog = COURSE_CATALOG[input.courseType];
  if (!catalog) {
    throw new AppError(`Unknown course type: ${input.courseType}`, 400, 'INVALID_COURSE_TYPE');
  }

  const vehicleType = input.vehicleType || catalog.vehicleType;
  const durationMinutes =
    input.courseType === 'REFRESHER'
      ? catalog.durationMinutes
      : getLessonDurationMinutes(vehicleType, SLOT_TYPES.COURSE);
  const totalLessons = input.days || catalog.defaultLessons;
  const window = assertWithinOperatingHours(input.startTime, durationMinutes);
  const dates = generateLessonDates(input.startDate, totalLessons, input.excludeWeekdays || []);
  const ttlSeconds = env.slotHoldTtlSeconds || 600;

  return withTransaction(async (client) => {
    await repo.acquireSlotAdvisoryLocks(
      { instructorId: input.instructorId, vehicleId: input.vehicleId },
      client
    );
    await repo.expireStaleHolds(client);

    // Validate instructor & vehicle exist and are active
    const [instructor, vehicle] = await Promise.all([
      repo.getInstructorById(input.instructorId, client),
      repo.getVehicleById(input.vehicleId, client),
    ]);
    if (!instructor || !instructor.is_active) {
      throw new AppError('Instructor not found or inactive.', 404, 'INSTRUCTOR_NOT_FOUND');
    }
    if (!vehicle || !vehicle.is_active || vehicle.status !== 'AVAILABLE') {
      throw new AppError('Vehicle is not available for reservation.', 409, 'VEHICLE_UNAVAILABLE');
    }

    // Idempotent reuse if this exact user/learner already holds this exact slot
    const existing = await repo.findReusableUserHold(
      {
        learnerId: input.learnerId,
        heldByUserId: actor.userId,
        instructorId: input.instructorId,
        vehicleId: input.vehicleId,
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        startMinute: window.startMinute,
        endMinute: window.endMinute,
      },
      client
    );
    if (existing) {
      return { hold: existing, reused: true, ttlSeconds };
    }

    // Check permanent booked slots
    const booked = await repo.findOverlappingBookings(
      { dates, startMinute: window.startMinute, endMinute: window.endMinute },
      client
    );
    const instructorBooked = booked.some((b) => b.instructor_id === input.instructorId);
    const vehicleBooked = booked.some((b) => b.vehicle_id === input.vehicleId);
    if (instructorBooked || vehicleBooked) {
      throw new AppError(
        `This ${instructorBooked ? 'instructor' : 'vehicle'} was just booked for this time slot. Please pick another pair.`,
        409,
        instructorBooked ? 'INSTRUCTOR_CONFLICT' : 'VEHICLE_CONFLICT'
      );
    }

    // Check competing active holds from other users
    const competing = await repo.findOverlappingActiveHolds(
      {
        dates,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        instructorId: input.instructorId,
        vehicleId: input.vehicleId,
        excludeUserId: actor.userId,
      },
      client
    );
    if (competing.length > 0) {
      const first = competing[0];
      const mins = Math.max(1, Math.ceil((first.remaining_seconds || 60) / 60));
      throw new AppError(
        `Another learner is currently checking out with this ${first.instructor_id === input.instructorId ? 'instructor' : 'vehicle'}. Try again in ~${mins} min or choose another pair.`,
        409,
        'SLOT_HELD',
        { expiresAt: first.expires_at, remainingSeconds: first.remaining_seconds }
      );
    }

    const hold = await repo.insertSlotHold(
      {
        learnerId: input.learnerId,
        heldByUserId: actor.userId,
        instructorId: input.instructorId,
        vehicleId: input.vehicleId,
        vehicleType,
        courseType: input.courseType,
        startDate: dates[0],
        endDate: dates[dates.length - 1],
        holdDates: dates,
        startTime: window.startTime,
        endTime: window.endTime,
        startMinute: window.startMinute,
        endMinute: window.endMinute,
        ttlSeconds,
      },
      client
    );

    return { hold, reused: false, ttlSeconds };
  });
}

export async function getMySlotHolds(actor, learnerId = null) {
  await repo.expireStaleHolds();
  if (learnerId) assertLearnerAccess(actor, learnerId);
  return repo.listActiveHoldsForUser({
    heldByUserId: actor.userId,
    learnerId: learnerId || actor.linkedLearnerId || null,
  });
}

export async function releaseHold(holdId, actor) {
  const hold = await repo.getSlotHoldById(holdId);
  if (!hold) {
    throw new AppError('Slot hold not found.', 404, 'HOLD_NOT_FOUND');
  }
  const isStaff = actor.role === ROLES.ADMIN || actor.role === ROLES.OFFICE_STAFF;
  if (!isStaff && hold.held_by_user_id !== actor.userId && !canAccessLearner(actor, hold.learner_id)) {
    throw new AppError('Not authorized to release this slot hold.', 403, 'FORBIDDEN');
  }
  const released = await repo.releaseSlotHold(holdId);
  return { released: Boolean(released), holdId };
}
