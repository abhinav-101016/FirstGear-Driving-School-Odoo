import { Router } from 'express';
import { DOMAIN_EVENTS, MOCK_TEST_RULES, ROLES } from '../../config/constants.js';
import { pool, withTransaction } from '../../config/db.js';
import { eventBus } from '../../events/eventBus.js';
import { authenticate, authorizeRoles, canAccessLearner } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { insertOutboxEvent } from '../fleet/fleet.repository.js';
import { computeReadiness } from '../rto/rto.rules.js';
import { mockTestQuestionsQuerySchema, submitMockTestSchema } from './mockTests.validators.js';

const router = Router();
router.use(authenticate);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Fetch randomized road-sign & traffic-rule questions (without revealing correct_index)
router.get(
  '/questions',
  validate(mockTestQuestionsQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const params = [req.query.limit];
    let catClause = '';
    if (req.query.category) {
      params.push(req.query.category);
      catClause = 'AND category = $2';
    }
    const { rows } = await pool.query(
      `
      SELECT id, category, question_text, options
      FROM fleet.mock_test_questions
      WHERE is_active = TRUE ${catClause}
      ORDER BY RANDOM()
      LIMIT $1
      `,
      params
    );
    res.json({ success: true, data: rows, passPercent: MOCK_TEST_RULES.PASS_PERCENT });
  })
);

// Submit mock test answers, grade server-side, compute LL readiness
router.post(
  '/submit',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.LEARNER_CHILD, ROLES.PARENT),
  validate(submitMockTestSchema),
  asyncHandler(async (req, res) => {
    if (!canAccessLearner(req.user, req.body.learnerId)) {
      throw new AppError('Not authorized to submit mock test for this learner.', 403, 'FORBIDDEN_LEARNER_ACCESS');
    }

    const questionIds = req.body.answers.map((a) => a.questionId);
    const { rows: questions } = await pool.query(
      `SELECT id, question_text, correct_index, explanation FROM fleet.mock_test_questions WHERE id = ANY($1::int[])`,
      [questionIds]
    );
    const qMap = new Map(questions.map((q) => [q.id, q]));

    let correct = 0;
    const review = req.body.answers.map((ans) => {
      const q = qMap.get(ans.questionId);
      if (!q) throw new AppError(`Question ${ans.questionId} not found.`, 404, 'QUESTION_NOT_FOUND');
      const isCorrect = q.correct_index === ans.selectedIndex;
      if (isCorrect) correct += 1;
      return {
        questionId: ans.questionId,
        selectedIndex: ans.selectedIndex,
        correctIndex: q.correct_index,
        isCorrect,
        explanation: q.explanation,
      };
    });

    const totalQuestions = req.body.answers.length;
    const scorePercent = Number(((correct / totalQuestions) * 100).toFixed(2));
    const passed = scorePercent >= MOCK_TEST_RULES.PASS_PERCENT;

    const result = await withTransaction(async (client) => {
      const { rows: inserted } = await client.query(
        `
        INSERT INTO fleet.mock_tests (
          learner_id, learner_name, total_questions, correct_answers, score_percent, passed, answers
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)
        RETURNING *
        `,
        [
          req.body.learnerId,
          req.body.learnerName,
          totalQuestions,
          correct,
          scorePercent,
          passed,
          JSON.stringify(review),
        ]
      );
      const attempt = inserted[0];

      const { rows: allAttempts } = await client.query(
        `SELECT score_percent, passed FROM fleet.mock_tests WHERE learner_id = $1 ORDER BY taken_at DESC`,
        [req.body.learnerId]
      );
      const readiness = computeReadiness(allAttempts);

      const eventId = await insertOutboxEvent(
        {
          eventType: DOMAIN_EVENTS.MOCK_TEST_SUBMITTED,
          aggregateType: 'mock_test',
          aggregateId: attempt.id,
          payload: {
            attemptId: attempt.id,
            learnerId: req.body.learnerId,
            scorePercent,
            passed,
            readinessStatus: readiness.status,
          },
        },
        client
      );

      return { attempt, readiness, eventId };
    });

    await eventBus.publish(DOMAIN_EVENTS.MOCK_TEST_SUBMITTED, {
      learnerId: req.body.learnerId,
      scorePercent,
      passed,
      readinessStatus: result.readiness.status,
    }, { eventId: result.eventId });

    res.status(201).json({
      success: true,
      data: {
        attempt: result.attempt,
        readiness: result.readiness,
        review,
      },
    });
  })
);

// Dashboard overview: who is ready for next week's LL test?
router.get(
  '/readiness',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT learner_id, learner_name, score_percent, passed, taken_at
      FROM fleet.mock_tests
      ORDER BY learner_id, taken_at DESC
    `);

    const grouped = new Map();
    for (const r of rows) {
      const list = grouped.get(r.learner_id) || { learnerId: r.learner_id, learnerName: r.learner_name, attempts: [] };
      list.attempts.push(r);
      grouped.set(r.learner_id, list);
    }

    const summary = Array.from(grouped.values()).map((entry) => ({
      learnerId: entry.learnerId,
      learnerName: entry.learnerName,
      lastTakenAt: entry.attempts[0]?.taken_at,
      ...computeReadiness(entry.attempts),
    }));

    res.json({ success: true, data: summary });
  })
);

// Individual learner mock test history + readiness
router.get(
  '/learners/:learnerId',
  asyncHandler(async (req, res) => {
    if (!canAccessLearner(req.user, req.params.learnerId)) {
      throw new AppError('Not authorized to view this learner mock tests.', 403, 'FORBIDDEN_LEARNER_ACCESS');
    }
    const { rows } = await pool.query(
      `SELECT * FROM fleet.mock_tests WHERE learner_id = $1 ORDER BY taken_at DESC`,
      [req.params.learnerId]
    );
    res.json({
      success: true,
      data: {
        learnerId: req.params.learnerId,
        readiness: computeReadiness(rows),
        attempts: rows,
      },
    });
  })
);

export default router;
