import { pool } from '../../config/db.js';

const exec = (client) => client || pool;

export async function upsertLessonProgress(data, client) {
  const { rows } = await exec(client).query(
    `
    INSERT INTO fleet.lesson_progress (
      slot_id, learner_id, learner_name, instructor_id, instructor_name,
      lesson_date, lesson_number, skills, overall_rating, notes, next_focus_areas
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11::text[])
    ON CONFLICT (slot_id) DO UPDATE SET
      skills = EXCLUDED.skills,
      overall_rating = EXCLUDED.overall_rating,
      notes = EXCLUDED.notes,
      next_focus_areas = EXCLUDED.next_focus_areas,
      instructor_id = EXCLUDED.instructor_id,
      instructor_name = EXCLUDED.instructor_name
    RETURNING *
    `,
    [
      data.slotId,
      data.learnerId,
      data.learnerName,
      data.instructorId,
      data.instructorName,
      data.lessonDate,
      data.lessonNumber ?? null,
      JSON.stringify(data.skills),
      data.overallRating,
      data.notes || null,
      data.nextFocusAreas || [],
    ]
  );
  return rows[0];
}

export async function listProgressByLearner(learnerId, client) {
  const { rows } = await exec(client).query(
    `
    SELECT * FROM fleet.lesson_progress
    WHERE learner_id = $1
    ORDER BY lesson_date DESC, created_at DESC
    `,
    [learnerId]
  );
  return rows;
}
