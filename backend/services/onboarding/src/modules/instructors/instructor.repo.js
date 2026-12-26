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

export async function upsertInstructorDocument(client, doc) {
  const res = await client.query(
    `INSERT INTO onboarding.instructor_documents (
       instructor_profile_id, user_id, doc_type, doc_number, expiry_date,
       file_name, storage_path, mime_type, file_size_bytes, checksum_sha256, uploaded_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (instructor_profile_id, doc_type) DO UPDATE SET
       doc_number = EXCLUDED.doc_number,
       expiry_date = EXCLUDED.expiry_date,
       file_name = EXCLUDED.file_name,
       storage_path = EXCLUDED.storage_path,
       mime_type = EXCLUDED.mime_type,
       file_size_bytes = EXCLUDED.file_size_bytes,
       checksum_sha256 = EXCLUDED.checksum_sha256,
       verified = FALSE,
       verified_by = NULL,
       verified_at = NULL,
       uploaded_by = EXCLUDED.uploaded_by
     RETURNING *`,
    [
      doc.instructorProfileId,
      doc.userId,
      doc.docType,
      doc.docNumber || null,
      doc.expiryDate || null,
      doc.fileName,
      doc.storagePath,
      doc.mimeType,
      doc.fileSizeBytes,
      doc.checksumSha256 || null,
      doc.uploadedBy || null,
    ]
  );
  return res.rows[0];
}

export async function listInstructorDocumentsByUserId(userId) {
  const res = await query(
    `SELECT * FROM onboarding.instructor_documents WHERE user_id = $1 ORDER BY doc_type ASC`,
    [userId]
  );
  return res.rows;
}

export async function findInstructorDocumentById(id) {
  const res = await query(`SELECT * FROM onboarding.instructor_documents WHERE id = $1`, [id]);
  return res.rows[0] || null;
}

export async function setInstructorDocumentVerified(id, verified, verifiedBy) {
  const res = await query(
    `UPDATE onboarding.instructor_documents
     SET verified = $2,
         verified_by = CASE WHEN $2 THEN $3 ELSE NULL END,
         verified_at = CASE WHEN $2 THEN NOW() ELSE NULL END
     WHERE id = $1
     RETURNING *`,
    [id, Boolean(verified), verifiedBy || null]
  );
  return res.rows[0] || null;
}
