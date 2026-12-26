import { query } from '../../config/db.js';

export async function insertEvaluation(client, data) {
  const res = await client.query(
    `INSERT INTO instructor_evaluations (
       candidate_name, candidate_phone, candidate_email, vehicle_specialization,
       driving_skill_score, teaching_skill_score, traffic_rules_score, overall_score,
       result, remarks, evaluated_by, credential_event_emitted
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING *`,
    [
      data.candidateName,
      data.candidatePhone,
      data.candidateEmail.toLowerCase(),
      data.vehicleSpecialization,
      data.drivingSkillScore,
      data.teachingSkillScore,
      data.trafficRulesScore,
      data.overallScore,
      data.result,
      data.remarks || null,
      data.evaluatedBy,
      data.result === 'PASS',
    ]
  );
  return res.rows[0];
}

export async function updateProvisionedUser(evaluationId, userId) {
  const res = await query(
    `UPDATE instructor_evaluations
     SET provisioned_user_id = $2
     WHERE id = $1
     RETURNING *`,
    [evaluationId, userId]
  );
  return res.rows[0];
}

export async function listEvaluations({ result, limit, offset }) {
  const params = [];
  const where = [];
  if (result) {
    params.push(result);
    where.push(`result = $${params.length}`);
  }
  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  params.push(limit, offset);

  const res = await query(
    `SELECT * FROM instructor_evaluations
     ${whereClause}
     ORDER BY evaluated_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return res.rows;
}
