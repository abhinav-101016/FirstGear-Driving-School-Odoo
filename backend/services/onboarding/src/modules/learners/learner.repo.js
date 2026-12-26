import { query } from '../../config/db.js';

export async function findLearnerBasic(id) {
  const res = await query(
    `SELECT * FROM learner_profiles WHERE id = $1 OR user_id = $1 LIMIT 1`,
    [id]
  );
  return res.rows[0] || null;
}

export async function searchLearners({ q, limit, offset }) {
  const params = [];
  let whereClause = '';
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    whereClause = `WHERE (
      LOWER(lp.full_name) LIKE $1
      OR lp.phone LIKE $1
      OR LOWER(lp.learner_code) LIKE $1
      OR LOWER(COALESCE(lp.email, '')) LIKE $1
      OR LOWER(COALESCE(pp.full_name, '')) LIKE $1
      OR COALESCE(pp.phone, '') LIKE $1
    )`;
  }

  params.push(limit, offset);
  const res = await query(
    `SELECT
       lp.*,
       pp.full_name AS parent_name,
       pp.phone AS parent_phone,
       pp.email AS parent_email,
       l.source AS lead_source,
       l.status AS lead_status,
       (SELECT COUNT(*)::int FROM documents d WHERE d.learner_id = lp.id) AS document_count,
       (SELECT COUNT(*)::int FROM documents d WHERE d.learner_id = lp.id AND d.verified = TRUE) AS verified_document_count
     FROM learner_profiles lp
     LEFT JOIN parent_profiles pp ON pp.id = lp.parent_profile_id
     LEFT JOIN leads l ON l.id = lp.lead_id
     ${whereClause}
     ORDER BY lp.created_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return res.rows;
}

export async function getLearnerFullHistory(id) {
  const learnerRes = await query(
    `SELECT lp.*, row_to_json(pp.*) AS parent_profile, row_to_json(l.*) AS origin_lead
     FROM learner_profiles lp
     LEFT JOIN parent_profiles pp ON pp.id = lp.parent_profile_id
     LEFT JOIN leads l ON l.id = lp.lead_id
     WHERE lp.id = $1`,
    [id]
  );

  if (learnerRes.rowCount === 0) return null;

  const docsRes = await query(
    `SELECT id, doc_type, file_name, mime_type, file_size_bytes,
            signed_by_name, signed_at, verified, verified_at, created_at
     FROM documents
     WHERE learner_id = $1
     ORDER BY created_at DESC`,
    [id]
  );

  return {
    ...learnerRes.rows[0],
    documents: docsRes.rows,
  };
}
