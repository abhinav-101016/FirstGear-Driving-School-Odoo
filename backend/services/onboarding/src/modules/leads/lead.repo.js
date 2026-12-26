import { query } from '../../config/db.js';

export async function insertLead(client, data, createdBy) {
  const trialStatus = data.wantsTrial
    ? data.trialDate
      ? 'SCHEDULED'
      : 'NOT_REQUESTED'
    : 'NOT_REQUESTED';
  const status = data.wantsTrial && data.trialDate ? 'TRIAL_SCHEDULED' : 'NEW';

  const res = await client.query(
    `INSERT INTO leads (
       full_name, phone, email, source, vehicle_type, interested_course,
       has_learners_licence, ll_number, pickup_required, pickup_address,
       preferred_time_slot, female_instructor_pref, wants_trial, trial_date,
       trial_time, trial_status, registration_track, status, notes, created_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
     RETURNING *`,
    [
      data.fullName,
      data.phone,
      data.email || null,
      data.source,
      data.vehicleType,
      data.interestedCourse || null,
      data.hasLearnersLicence,
      data.llNumber || null,
      data.pickupRequired,
      data.pickupAddress || null,
      data.preferredTimeSlot || null,
      data.femaleInstructorPref,
      data.wantsTrial,
      data.trialDate || null,
      data.trialTime || null,
      trialStatus,
      data.registrationTrack || null,
      status,
      data.notes || null,
      createdBy,
    ]
  );
  return res.rows[0];
}

export async function findLeadById(id, client = null) {
  const executor = client || { query };
  const res = await executor.query(`SELECT * FROM leads WHERE id = $1`, [id]);
  return res.rows[0] || null;
}

export async function listLeads({ status, source, vehicleType, q, limit, offset }) {
  const params = [];
  const where = [];

  if (status) {
    params.push(status);
    where.push(`status = $${params.length}`);
  }
  if (source) {
    params.push(source);
    where.push(`source = $${params.length}`);
  }
  if (vehicleType) {
    params.push(vehicleType);
    where.push(`vehicle_type = $${params.length}`);
  }
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where.push(
      `(LOWER(full_name) LIKE $${params.length} OR phone LIKE $${params.length} OR LOWER(COALESCE(email, '')) LIKE $${params.length})`
    );
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  params.push(limit, offset);

  const res = await query(
    `SELECT * FROM leads
     ${whereClause}
     ORDER BY created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return res.rows;
}

export async function updateLead(id, patch) {
  const fieldMap = {
    status: 'status',
    trialStatus: 'trial_status',
    trialDate: 'trial_date',
    trialTime: 'trial_time',
    trialNotes: 'trial_notes',
    interestedCourse: 'interested_course',
    pickupRequired: 'pickup_required',
    pickupAddress: 'pickup_address',
    preferredTimeSlot: 'preferred_time_slot',
    femaleInstructorPref: 'female_instructor_pref',
    notes: 'notes',
  };

  const sets = [];
  const params = [];
  for (const [key, col] of Object.entries(fieldMap)) {
    if (patch[key] !== undefined) {
      params.push(patch[key]);
      sets.push(`${col} = $${params.length}`);
    }
  }
  if (sets.length === 0) return findLeadById(id);

  params.push(id);
  const res = await query(
    `UPDATE leads SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING *`,
    params
  );
  return res.rows[0] || null;
}

export async function markLeadConverted(client, leadId, learnerId, registrationTrack) {
  const res = await client.query(
    `UPDATE leads
     SET status = 'CONVERTED',
         converted_learner_id = $2,
         registration_track = $3
     WHERE id = $1
     RETURNING *`,
    [leadId, learnerId, registrationTrack]
  );
  return res.rows[0];
}
