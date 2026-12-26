import { query } from '../../config/db.js';

export async function insertDocument(client, data) {
  const res = await client.query(
    `INSERT INTO documents (
       learner_id, doc_type, file_name, storage_path, mime_type, file_size_bytes,
       checksum_sha256, signed_by_name, signed_ip, signed_user_agent, signed_at, uploaded_by
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING *`,
    [
      data.learnerId,
      data.docType,
      data.fileName,
      data.storagePath,
      data.mimeType,
      data.fileSizeBytes,
      data.checksumSha256 || null,
      data.signedByName || null,
      data.signedIp || null,
      data.signedUserAgent || null,
      data.signedAt || null,
      data.uploadedBy || null,
    ]
  );
  return res.rows[0];
}

export async function listDocumentsByLearner(learnerId) {
  const res = await query(
    `SELECT * FROM documents
     WHERE learner_id = $1
        OR learner_id IN (SELECT id FROM learner_profiles WHERE user_id = $1)
     ORDER BY created_at DESC`,
    [learnerId]
  );
  return res.rows;
}

export async function findDocumentById(id) {
  const res = await query(`SELECT * FROM documents WHERE id = $1`, [id]);
  return res.rows[0] || null;
}

export async function setDocumentVerified(client, id, verified, verifiedBy) {
  const res = await client.query(
    `UPDATE documents
     SET verified = $2::boolean,
         verified_by = CASE WHEN $2::boolean THEN $3::uuid ELSE NULL END,
         verified_at = CASE WHEN $2::boolean THEN NOW() ELSE NULL END
     WHERE id = $1::uuid
     RETURNING *`,
    [id, Boolean(verified), verifiedBy || null]
  );
  return res.rows[0] || null;
}

export async function markLearnerSigned(client, learnerId) {
  await client.query(
    `UPDATE learner_profiles
     SET enrollment_signed = TRUE,
         enrollment_signed_at = NOW()
     WHERE id = $1`,
    [learnerId]
  );
}

export async function refreshLearnerDocsVerifiedStatus(client, learnerId) {
  // Mark docs_verified when ID_PROOF, ADDRESS_PROOF, and PHOTO are all verified
  const res = await client.query(
    `SELECT ARRAY_AGG(DISTINCT doc_type) AS verified_types
     FROM documents
     WHERE learner_id = $1 AND verified = TRUE`,
    [learnerId]
  );
  const types = new Set(res.rows[0]?.verified_types || []);
  const allCoreVerified =
    types.has('ID_PROOF') && types.has('ADDRESS_PROOF') && types.has('PHOTO');

  await client.query(
    `UPDATE learner_profiles
     SET docs_verified = $2,
         status = CASE
           WHEN $2 AND enrollment_signed AND status IN ('REGISTERED', 'DOCS_PENDING') THEN 'ACTIVE'
           ELSE status
         END
     WHERE id = $1`,
    [learnerId, allCoreVerified]
  );
  return allCoreVerified;
}
