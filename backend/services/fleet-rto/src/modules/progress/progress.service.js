import { DOMAIN_EVENTS } from '../../config/constants.js';
import { withTransaction } from '../../config/db.js';
import { eventBus } from '../../events/eventBus.js';
import { AppError } from '../../utils/AppError.js';
import { canAccessLearner } from '../../middleware/auth.js';
import { insertOutboxEvent } from '../fleet/fleet.repository.js';
import * as repo from './progress.repository.js';

function deriveSkillStatus(rating) {
  if (rating >= 4) return 'CONFIDENT';
  if (rating === 3) return 'PRACTICING';
  return 'NEEDS_WORK';
}

export async function logLessonProgress(slotId, input, actor) {
  const instructorId = input.instructorId || actor?.instructorId || actor?.userId;
  const instructorName = input.instructorName || actor?.name || instructorId;

  const skills = input.skills.map((s) => ({
    ...s,
    status: s.status || deriveSkillStatus(s.rating),
  }));

  const weakSkills = skills.filter((s) => s.rating <= 2).map((s) => s.skill);
  const nextFocusAreas = input.nextFocusAreas?.length ? input.nextFocusAreas : weakSkills;

  const result = await withTransaction(async (client) => {
    const entry = await repo.upsertLessonProgress(
      {
        slotId,
        learnerId: input.learnerId,
        learnerName: input.learnerName,
        instructorId,
        instructorName,
        lessonDate: input.lessonDate,
        lessonNumber: input.lessonNumber,
        skills,
        overallRating: input.overallRating,
        notes: input.notes,
        nextFocusAreas,
      },
      client
    );

    const payload = {
      progressId: entry.id,
      slotId,
      learnerId: entry.learner_id,
      instructorId,
      overallRating: entry.overall_rating,
      nextFocusAreas,
    };

    const eventId = await insertOutboxEvent(
      {
        eventType: DOMAIN_EVENTS.PROGRESS_LOGGED,
        aggregateType: 'lesson_progress',
        aggregateId: entry.id,
        payload,
      },
      client
    );

    return { entry, eventId, payload };
  });

  await eventBus.publish(DOMAIN_EVENTS.PROGRESS_LOGGED, result.payload, { eventId: result.eventId });
  return result.entry;
}

/**
 * Shared learner progress view for learners, parents, and ANY instructor (including substitutes).
 */
export async function getLearnerProgress(learnerId, actor) {
  if (!canAccessLearner(actor, learnerId)) {
    throw new AppError('You are not authorized to view this learner progress.', 403, 'FORBIDDEN_LEARNER_ACCESS');
  }

  const logs = await repo.listProgressByLearner(learnerId);
  const skillBuckets = new Map();

  for (const log of logs) {
    const entries = Array.isArray(log.skills) ? log.skills : [];
    for (const s of entries) {
      const existing = skillBuckets.get(s.skill) || {
        skill: s.skill,
        ratings: [],
        latestRating: s.rating,
        latestStatus: s.status || deriveSkillStatus(s.rating),
        latestDate: log.lesson_date,
        latestNote: s.note || null,
      };
      existing.ratings.push(Number(s.rating));
      skillBuckets.set(s.skill, existing);
    }
  }

  const skillSummary = Array.from(skillBuckets.values()).map((bucket) => {
    const avg = bucket.ratings.reduce((a, b) => a + b, 0) / bucket.ratings.length;
    return {
      skill: bucket.skill,
      averageRating: Number(avg.toFixed(1)),
      latestRating: bucket.latestRating,
      status: bucket.latestStatus,
      latestDate: bucket.latestDate,
      latestNote: bucket.latestNote,
      timesPracticed: bucket.ratings.length,
    };
  });

  const needsWork = skillSummary.filter((s) => s.status === 'NEEDS_WORK').map((s) => s.skill);
  const confident = skillSummary.filter((s) => s.status === 'CONFIDENT').map((s) => s.skill);
  const averageOverall = logs.length
    ? Number((logs.reduce((acc, l) => acc + l.overall_rating, 0) / logs.length).toFixed(1))
    : 0;

  return {
    learnerId,
    learnerName: logs[0]?.learner_name || null,
    totalLessonsLogged: logs.length,
    averageOverallRating: averageOverall,
    needsWork,
    confident,
    skillSummary,
    history: logs,
  };
}
