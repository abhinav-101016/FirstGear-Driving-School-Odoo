import { query } from '../../config/db.js';

export async function ensurePlaceholderProfile({
  userId,
  evaluationId,
  fullName,
  phone,
  email,
  vehicleSpecialization,
}) {
  const res = await query(
    `INSERT INTO instructor_profiles (
       user_id, evaluation_id, full_name, phone, email, vehicle_specialization,
       profile_complete, status
     ) VALUES ($1,$2,$3,$4,$5,$6,FALSE,'PENDING_PROFILE')
     ON CONFLICT (user_id) DO NOTHING
     RETURNING *`,
    [userId, evaluationId, fullName, phone, email.toLowerCase(), vehicleSpecialization]
  );
  return res.rows[0] || null;
}

export async function upsertProfile(client, userId, data) {
  const res = await client.query(
    `INSERT INTO instructor_profiles (
       user_id, full_name, phone, email, gender, date_of_birth, address,
       emergency_contact, licence_number, licence_expiry, experience_years,
       shift, vehicle_specialization, profile_complete, status
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,TRUE,'ACTIVE')
     ON CONFLICT (user_id) DO UPDATE SET
       full_name = EXCLUDED.full_name,
       phone = EXCLUDED.phone,
       email = EXCLUDED.email,
       gender = EXCLUDED.gender,
       date_of_birth = COALESCE(EXCLUDED.date_of_birth, instructor_profiles.date_of_birth),
       address = EXCLUDED.address,
       emergency_contact = COALESCE(EXCLUDED.emergency_contact, instructor_profiles.emergency_contact),
       licence_number = EXCLUDED.licence_number,
       licence_expiry = EXCLUDED.licence_expiry,
       experience_years = EXCLUDED.experience_years,
       shift = EXCLUDED.shift,
       vehicle_specialization = EXCLUDED.vehicle_specialization,
       profile_complete = TRUE,
       status = 'ACTIVE'
     RETURNING *`,
    [
      userId,
      data.fullName,
      data.phone,
      data.email.toLowerCase(),
      data.gender,
      data.dateOfBirth || null,
      data.address,
      data.emergencyContact || null,
      data.licenceNumber,
      data.licenceExpiry,
      data.experienceYears,
      data.shift,
      data.vehicleSpecialization,
    ]
  );
  return res.rows[0];
}

export async function findByUserId(userId) {
  const res = await query(`SELECT * FROM instructor_profiles WHERE user_id = $1`, [userId]);
  return res.rows[0] || null;
}
