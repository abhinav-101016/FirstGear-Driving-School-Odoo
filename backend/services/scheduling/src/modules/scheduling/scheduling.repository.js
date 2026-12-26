import { pool } from '../../config/db.js';
import { ACTIVE_SLOT_STATUSES } from '../../config/constants.js';

const getExecutor = (client) => client || pool;

/**
 * Fetch active instructors matching vehicle type, shift window, gender, and home pickup rules.
 */
export async function findEligibleInstructors(
  { vehicleType, startMinute, endMinute, preferFemale = false, pickupRequired = false },
  client
) {
  const params = [vehicleType, startMinute, endMinute];
  const conditions = [
    'is_active = TRUE',
    "(vehicle_specialization = $1 OR vehicle_specialization = 'BOTH')",
    'shift_start_minute <= $2',
    'shift_end_minute >= $3',
  ];

  if (preferFemale) {
    conditions.push("gender = 'FEMALE'");
  }
  if (pickupRequired) {
    conditions.push('home_pickup_capable = TRUE');
  }

  const { rows } = await getExecutor(client).query(
    `
    SELECT instructor_id, instructor_name, phone, gender, vehicle_specialization,
           shift_type, TO_CHAR(shift_start, 'HH24:MI') AS shift_start,
           TO_CHAR(shift_end, 'HH24:MI') AS shift_end,
           shift_start_minute, shift_end_minute, home_pickup_capable, is_active
    FROM scheduling.instructor_shifts
    WHERE ${conditions.join(' AND ')}
    ORDER BY instructor_id ASC
    `,
    params
  );
  return rows;
}

/**
 * Fetch active, AVAILABLE vehicles matching vehicleType.
 */
export async function findEligibleVehicles(vehicleType, client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT vehicle_id, registration_no, label, vehicle_type, transmission, dual_control, status
    FROM scheduling.vehicles
    WHERE is_active = TRUE AND status = 'AVAILABLE' AND vehicle_type = $1
    ORDER BY vehicle_id ASC
    `,
    [vehicleType]
  );
  return rows;
}

export async function getInstructorById(instructorId, client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT instructor_id, instructor_name, phone, gender, vehicle_specialization,
           shift_type, TO_CHAR(shift_start, 'HH24:MI') AS shift_start,
           TO_CHAR(shift_end, 'HH24:MI') AS shift_end,
           shift_start_minute, shift_end_minute, home_pickup_capable, is_active
    FROM scheduling.instructor_shifts
    WHERE instructor_id = $1
    `,
    [instructorId]
  );
  return rows[0] || null;
}

export async function getVehicleById(vehicleId, client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT vehicle_id, registration_no, label, vehicle_type, transmission, dual_control, status, is_active
    FROM scheduling.vehicles
    WHERE vehicle_id = $1
    `,
    [vehicleId]
  );
  return rows[0] || null;
}

/**
 * Return all conflicting active slot bookings overlapping [startMinute, endMinute) on any of the given dates.
 */
export async function findOverlappingBookings({ dates, startMinute, endMinute, excludeSlotId = null }, client) {
  const params = [dates, ACTIVE_SLOT_STATUSES, startMinute, endMinute];
  let extra = '';
  if (excludeSlotId) {
    params.push(excludeSlotId);
    extra = `AND id <> $5`;
  }

  const { rows } = await getExecutor(client).query(
    `
    SELECT id, instructor_id, vehicle_id, learner_id, slot_date, start_minute, end_minute, status
    FROM scheduling.lesson_slots
    WHERE slot_date = ANY($1::date[])
      AND status = ANY($2::text[])
      AND start_minute < $4
      AND end_minute > $3
      ${extra}
    `,
    params
  );
  return rows;
}

/**
 * Return learner's most recent active enrollment primary instructor (to float to top for extra lessons).
 */
export async function getPrimaryInstructorForLearner(learnerId, vehicleType = null, client) {
  const params = [learnerId];
  let vehFilter = '';
  if (vehicleType) {
    params.push(vehicleType);
    vehFilter = 'AND vehicle_type = $2';
  }
  const { rows } = await getExecutor(client).query(
    `
    SELECT id, primary_instructor_id, primary_vehicle_id, course_type, remaining_lessons
    FROM scheduling.enrollments
    WHERE learner_id = $1 AND status = 'ACTIVE' ${vehFilter}
    ORDER BY created_at DESC
    LIMIT 1
    `,
    params
  );
  return rows[0] || null;
}

/**
 * Create an enrollment record.
 */
export async function insertEnrollment(data, client) {
  const { rows } = await getExecutor(client).query(
    `
    INSERT INTO scheduling.enrollments (
      learner_id, learner_name, course_type, vehicle_type,
      total_lessons, completed_lessons, remaining_lessons,
      theory_sessions_total, simulator_sessions_total,
      primary_instructor_id, primary_vehicle_id,
      pickup_required, pickup_address, prefer_female_instructor,
      start_date, end_date, preferred_start_time, status, created_by
    )
    VALUES ($1,$2,$3,$4,$5,0,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'ACTIVE',$16)
    RETURNING *, TO_CHAR(preferred_start_time, 'HH24:MI') AS preferred_start_time
    `,
    [
      data.learnerId,
      data.learnerName,
      data.courseType,
      data.vehicleType,
      data.totalLessons,
      data.theorySessionsTotal,
      data.simulatorSessionsTotal,
      data.primaryInstructorId,
      data.primaryVehicleId,
      data.pickupRequired,
      data.pickupAddress || null,
      data.preferFemaleInstructor,
      data.startDate,
      data.endDate,
      data.preferredStartTime,
      data.createdBy || null,
    ]
  );
  return rows[0];
}

/**
 * Bulk-insert lesson_slots inside a single transaction.
 */
export async function bulkInsertSlots(slots, client) {
  if (!slots.length) return [];

  const values = [];
  const colsPerRow = 19;
  const tuples = slots.map((s, idx) => {
    const base = idx * colsPerRow;
    values.push(
      s.enrollmentId || null,
      s.learnerId,
      s.learnerName,
      s.instructorId,
      s.vehicleId,
      s.slotType,
      s.vehicleType,
      s.slotDate,
      s.startTime,
      s.endTime,
      s.startMinute,
      s.endMinute,
      s.durationMinutes,
      s.lessonNumber ?? null,
      s.status || 'SCHEDULED',
      Boolean(s.pickupRequired),
      s.pickupAddress || null,
      s.notes || null,
      s.priceInr ?? 0
    );
    const placeholders = Array.from({ length: colsPerRow }, (_, i) => `$${base + i + 1}`).join(',');
    return `(${placeholders})`;
  });

  const { rows } = await getExecutor(client).query(
    `
    INSERT INTO scheduling.lesson_slots (
      enrollment_id, learner_id, learner_name, instructor_id, vehicle_id,
      slot_type, vehicle_type, slot_date, start_time, end_time,
      start_minute, end_minute, duration_minutes, lesson_number, status,
      pickup_required, pickup_address, notes, price_inr
    )
    VALUES ${tuples.join(',')}
    RETURNING *, TO_CHAR(start_time, 'HH24:MI') AS start_time, TO_CHAR(end_time, 'HH24:MI') AS end_time
    `,
    values
  );
  return rows;
}

export async function insertSingleSlot(slot, client) {
  const rows = await bulkInsertSlots([slot], client);
  return rows[0];
}

const SLOT_SELECT_COLUMNS = `
  s.id, s.enrollment_id, s.learner_id, s.learner_name,
  s.instructor_id, i.instructor_name, i.gender AS instructor_gender,
  s.vehicle_id, v.label AS vehicle_label, v.registration_no AS vehicle_reg_no, v.status AS vehicle_status,
  s.slot_type, s.vehicle_type, s.slot_date,
  TO_CHAR(s.start_time, 'HH24:MI') AS start_time,
  TO_CHAR(s.end_time, 'HH24:MI') AS end_time,
  s.start_minute, s.end_minute, s.duration_minutes, s.lesson_number, s.status,
  s.pickup_required, s.pickup_address, s.notes, s.price_inr, s.quota_deducted,
  s.completed_at, s.cancelled_at, s.cancellation_reason,
  s.reassigned_from_instructor_id, s.reassigned_from_vehicle_id, s.rescheduled_from_slot_id,
  s.created_at, s.updated_at
`;

export async function getSlotById(slotId, client, { forUpdate = false } = {}) {
  const lockClause = forUpdate ? 'FOR UPDATE OF s' : '';
  const { rows } = await getExecutor(client).query(
    `
    SELECT ${SLOT_SELECT_COLUMNS}
    FROM scheduling.lesson_slots s
    JOIN scheduling.instructor_shifts i ON i.instructor_id = s.instructor_id
    JOIN scheduling.vehicles v ON v.vehicle_id = s.vehicle_id
    WHERE s.id = $1
    ${lockClause}
    `,
    [slotId]
  );
  return rows[0] || null;
}

export async function listSlots(filters = {}, client) {
  const params = [];
  const where = [];

  const add = (clause, value) => {
    params.push(value);
    where.push(clause.replace('?', `$${params.length}`));
  };

  if (filters.date) add('s.slot_date = ?', filters.date);
  if (filters.startDate) add('s.slot_date >= ?', filters.startDate);
  if (filters.endDate) add('s.slot_date <= ?', filters.endDate);
  if (filters.instructorId) add('s.instructor_id = ?', filters.instructorId);
  if (filters.learnerId) add('s.learner_id = ?', filters.learnerId);
  if (filters.vehicleId) add('s.vehicle_id = ?', filters.vehicleId);
  if (filters.enrollmentId) add('s.enrollment_id = ?', filters.enrollmentId);
  if (filters.status) add('s.status = ?', filters.status);
  if (filters.slotType) add('s.slot_type = ?', filters.slotType);

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await getExecutor(client).query(
    `
    SELECT ${SLOT_SELECT_COLUMNS}
    FROM scheduling.lesson_slots s
    JOIN scheduling.instructor_shifts i ON i.instructor_id = s.instructor_id
    JOIN scheduling.vehicles v ON v.vehicle_id = s.vehicle_id
    ${whereSql}
    ORDER BY s.slot_date ASC, s.start_minute ASC, s.instructor_id ASC
    `,
    params
  );
  return rows;
}

export async function decrementEnrollmentQuota(enrollmentId, { markCompletedLesson = false } = {}, client) {
  const completedInc = markCompletedLesson ? 1 : 0;
  const { rows } = await getExecutor(client).query(
    `
    UPDATE scheduling.enrollments
    SET remaining_lessons = GREATEST(remaining_lessons - 1, 0),
        completed_lessons = completed_lessons + $2,
        status = CASE WHEN remaining_lessons - 1 <= 0 THEN 'COMPLETED' ELSE status END
    WHERE id = $1
    RETURNING *, TO_CHAR(preferred_start_time, 'HH24:MI') AS preferred_start_time
    `,
    [enrollmentId, completedInc]
  );
  return rows[0] || null;
}

export async function listEnrollments(filters = {}, client) {
  const params = [];
  const where = [];

  if (filters.learnerId) {
    params.push(filters.learnerId);
    where.push(`e.learner_id = $${params.length}`);
  }
  if (filters.instructorId) {
    params.push(filters.instructorId);
    where.push(`e.primary_instructor_id = $${params.length}`);
  }
  if (filters.status) {
    params.push(filters.status);
    where.push(`e.status = $${params.length}`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { rows } = await getExecutor(client).query(
    `
    SELECT e.*, TO_CHAR(e.preferred_start_time, 'HH24:MI') AS preferred_start_time,
           i.instructor_name AS primary_instructor_name,
           v.label AS primary_vehicle_label,
           v.registration_no AS primary_vehicle_reg_no
    FROM scheduling.enrollments e
    JOIN scheduling.instructor_shifts i ON i.instructor_id = e.primary_instructor_id
    JOIN scheduling.vehicles v ON v.vehicle_id = e.primary_vehicle_id
    ${whereSql}
    ORDER BY e.created_at DESC
    `,
    params
  );
  return rows;
}

export async function getEnrollmentById(enrollmentId, client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT e.*, TO_CHAR(e.preferred_start_time, 'HH24:MI') AS preferred_start_time,
           i.instructor_name AS primary_instructor_name,
           v.label AS primary_vehicle_label,
           v.registration_no AS primary_vehicle_reg_no
    FROM scheduling.enrollments e
    JOIN scheduling.instructor_shifts i ON i.instructor_id = e.primary_instructor_id
    JOIN scheduling.vehicles v ON v.vehicle_id = e.primary_vehicle_id
    WHERE e.id = $1
    `,
    [enrollmentId]
  );
  return rows[0] || null;
}

export async function listAllInstructors(client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT instructor_id, instructor_name, phone, gender, vehicle_specialization,
           shift_type, TO_CHAR(shift_start, 'HH24:MI') AS shift_start,
           TO_CHAR(shift_end, 'HH24:MI') AS shift_end,
           shift_start_minute, shift_end_minute, home_pickup_capable, is_active
    FROM scheduling.instructor_shifts
    ORDER BY instructor_id ASC
    `
  );
  return rows;
}

export async function upsertInstructorShift(data, client) {
  const { rows } = await getExecutor(client).query(
    `
    INSERT INTO scheduling.instructor_shifts (
      instructor_id, instructor_name, phone, gender, vehicle_specialization,
      shift_type, shift_start, shift_end, shift_start_minute, shift_end_minute,
      home_pickup_capable, is_active
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    ON CONFLICT (instructor_id) DO UPDATE SET
      instructor_name = EXCLUDED.instructor_name,
      phone = EXCLUDED.phone,
      gender = EXCLUDED.gender,
      vehicle_specialization = EXCLUDED.vehicle_specialization,
      shift_type = EXCLUDED.shift_type,
      shift_start = EXCLUDED.shift_start,
      shift_end = EXCLUDED.shift_end,
      shift_start_minute = EXCLUDED.shift_start_minute,
      shift_end_minute = EXCLUDED.shift_end_minute,
      home_pickup_capable = EXCLUDED.home_pickup_capable,
      is_active = EXCLUDED.is_active
    RETURNING *, TO_CHAR(shift_start, 'HH24:MI') AS shift_start, TO_CHAR(shift_end, 'HH24:MI') AS shift_end
    `,
    [
      data.instructorId,
      data.instructorName,
      data.phone || null,
      data.gender,
      data.vehicleSpecialization,
      data.shiftType,
      data.shiftStart,
      data.shiftEnd,
      data.shiftStartMinute,
      data.shiftEndMinute,
      data.homePickupCapable,
      data.isActive,
    ]
  );
  return rows[0];
}

export async function listAllVehicles(client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT vehicle_id, registration_no, label, vehicle_type, transmission, dual_control, status, is_active
    FROM scheduling.vehicles
    ORDER BY vehicle_type ASC, vehicle_id ASC
    `
  );
  return rows;
}

export async function upsertVehicle(v, client) {
  const { rows } = await getExecutor(client).query(
    `
    INSERT INTO scheduling.vehicles (
      vehicle_id, registration_no, label, vehicle_type, transmission, dual_control, status, is_active
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (vehicle_id) DO UPDATE SET
      registration_no = EXCLUDED.registration_no,
      label = EXCLUDED.label,
      vehicle_type = EXCLUDED.vehicle_type,
      transmission = EXCLUDED.transmission,
      dual_control = EXCLUDED.dual_control,
      status = EXCLUDED.status,
      is_active = EXCLUDED.is_active
    RETURNING *
    `,
    [
      v.vehicleId,
      v.registrationNo,
      v.label,
      v.vehicleType,
      v.transmission || 'MANUAL',
      v.dualControl !== false,
      v.status || 'AVAILABLE',
      v.isActive !== false && v.status !== 'RETIRED',
    ]
  );
  return rows[0];
}

export async function updateVehicleStatus(vehicleId, status, client) {
  const { rows } = await getExecutor(client).query(
    `
    UPDATE scheduling.vehicles
    SET status = $2
    WHERE vehicle_id = $1
    RETURNING *
    `,
    [vehicleId, status]
  );
  return rows[0] || null;
}

export async function recordSlotAudit(entry, client) {
  await getExecutor(client).query(
    `
    INSERT INTO scheduling.slot_audit_trail (slot_id, action, actor_id, actor_role, from_state, to_state, reason)
    VALUES ($1,$2,$3,$4,$5,$6,$7)
    `,
    [
      entry.slotId,
      entry.action,
      entry.actorId || null,
      entry.actorRole || null,
      entry.fromState ? JSON.stringify(entry.fromState) : null,
      entry.toState ? JSON.stringify(entry.toState) : null,
      entry.reason || null,
    ]
  );
}

export async function insertOutboxEvent({ eventType, aggregateType, aggregateId, payload }, client) {
  const { rows } = await getExecutor(client).query(
    `
    INSERT INTO scheduling.outbox_events (event_type, aggregate_type, aggregate_id, payload)
    VALUES ($1,$2,$3,$4)
    RETURNING id
    `,
    [eventType, aggregateType, String(aggregateId), JSON.stringify(payload)]
  );
  return rows[0]?.id;
}

export async function getRecentOutboxEvents(limit = 30, client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT id, event_type, aggregate_type, aggregate_id, payload, status, attempts, created_at, published_at
    FROM scheduling.outbox_events
    ORDER BY created_at DESC
    LIMIT $1
    `,
    [limit]
  );
  return rows;
}

export async function markEventProcessed(eventId, eventType, client) {
  const { rowCount } = await getExecutor(client).query(
    `
    INSERT INTO scheduling.processed_events (event_id, event_type)
    VALUES ($1, $2)
    ON CONFLICT (event_id) DO NOTHING
    `,
    [eventId, eventType]
  );
  return rowCount > 0;
}

/**
 * Trace who was driving a vehicle at a given date + minute-of-day (for traffic fines).
 */
export async function findSlotByVehicleAndMinute(vehicleId, slotDate, minuteOfDay, client) {
  const { rows } = await getExecutor(client).query(
    `
    SELECT ${SLOT_SELECT_COLUMNS}
    FROM scheduling.lesson_slots s
    JOIN scheduling.instructor_shifts i ON i.instructor_id = s.instructor_id
    JOIN scheduling.vehicles v ON v.vehicle_id = s.vehicle_id
    WHERE s.vehicle_id = $1
      AND s.slot_date = $2
      AND s.status IN ('SCHEDULED', 'COMPLETED', 'NEEDS_SUBSTITUTE')
      AND s.start_minute <= $3
      AND s.end_minute >= $3
    ORDER BY s.start_minute ASC
    LIMIT 1
    `,
    [vehicleId, slotDate, minuteOfDay]
  );
  return rows[0] || null;
}
