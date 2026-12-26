import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../../config/constants.js';
import { pool, withTransaction } from '../../config/db.js';
import { eventBus } from '../../events/eventBus.js';
import { authenticate, authorizeRoles, canAccessLearner } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { insertOutboxEvent } from '../fleet/fleet.repository.js';

const router = Router();
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const createReviewSchema = z.object({
  learnerId: z.string().min(2).max(100).optional(),
  applicationId: z.string().uuid().optional(),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(''),
});

// PUBLIC endpoint for Landing Page verified rating widget (no auth required)
router.get(
  '/summary',
  asyncHandler(async (_req, res) => {
    const [aggRes, recentRes] = await Promise.all([
      pool.query(`
        SELECT
          COALESCE(ROUND(AVG(rating)::numeric, 1), 0)::float AS average_rating,
          COUNT(*)::int AS total_count
        FROM fleet.reviews
      `),
      pool.query(`
        SELECT id, learner_name, course_type, rating, comment, created_at
        FROM fleet.reviews
        ORDER BY created_at DESC
        LIMIT 6
      `),
    ]);

    res.json({
      success: true,
      data: {
        averageRating: aggRes.rows[0]?.average_rating || 0,
        totalCount: aggRes.rows[0]?.total_count || 0,
        recentReviews: recentRes.rows.map((r) => ({
          id: r.id,
          learnerName: r.learner_name,
          courseType: r.course_type,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.created_at,
        })),
      },
    });
  })
);

// Authenticated endpoints below
router.use(authenticate);

// Check already-submitted reviews for the authorized learner
router.get(
  '/mine',
  asyncHandler(async (req, res) => {
    const targetLearnerId = req.query.learnerId || req.user.linkedLearnerId || req.user.userId;
    if (!canAccessLearner(req.user, targetLearnerId)) {
      throw new AppError('Not authorized to view reviews for this learner.', 403, 'FORBIDDEN_LEARNER_ACCESS');
    }
    const { rows } = await pool.query(
      `SELECT * FROM fleet.reviews WHERE learner_id = $1 ORDER BY created_at DESC`,
      [targetLearnerId]
    );
    res.json({ success: true, data: rows });
  })
);

// Submit a 1-5 star review after passing the driving test (SELF / PARENT / CHILD)
router.post(
  '/',
  authorizeRoles(
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD,
    ROLES.PARENT,
    ROLES.ADMIN,
    ROLES.OFFICE_STAFF
  ),
  validate(createReviewSchema),
  asyncHandler(async (req, res) => {
    const targetLearnerId = req.body.learnerId || req.user.linkedLearnerId || req.user.userId;
    if (!canAccessLearner(req.user, targetLearnerId)) {
      throw new AppError('Not authorized to submit a review for this learner.', 403, 'FORBIDDEN_LEARNER_ACCESS');
    }

    const { rows: appRows } = req.body.applicationId
      ? await pool.query(`SELECT * FROM fleet.rto_applications WHERE id = $1`, [req.body.applicationId])
      : await pool.query(
          `SELECT * FROM fleet.rto_applications WHERE learner_id = $1 ORDER BY updated_at DESC LIMIT 1`,
          [targetLearnerId]
        );

    const app = appRows[0];
    if (!app || app.learner_id !== targetLearnerId) {
      throw new AppError('No passed RTO application found for this learner.', 404, 'RTO_APP_NOT_FOUND');
    }
    const passed = ['TEST_PASSED', 'DL_ISSUED'].includes(app.stage) || app.test_result === 'PASS';
    if (!passed) {
      throw new AppError(
        'Reviews can only be submitted after passing the driving test.',
        400,
        'TEST_NOT_PASSED'
      );
    }

    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `
        INSERT INTO fleet.reviews (
          application_id, learner_id, learner_name, course_type,
          rating, comment, submitted_by_user_id, submitted_by_role
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        ON CONFLICT (learner_id, course_type) DO UPDATE SET
          rating = EXCLUDED.rating,
          comment = EXCLUDED.comment,
          submitted_by_user_id = EXCLUDED.submitted_by_user_id,
          submitted_by_role = EXCLUDED.submitted_by_role,
          updated_at = NOW()
        RETURNING *
        `,
        [
          app.id,
          app.learner_id,
          app.learner_name,
          app.course_type,
          req.body.rating,
          req.body.comment || '',
          req.user.userId,
          req.user.rawRole || req.user.role,
        ]
      );
      const review = rows[0];
      const eventId = await insertOutboxEvent(
        {
          eventType: 'fleet.review.submitted',
          aggregateType: 'review',
          aggregateId: review.id,
          payload: {
            reviewId: review.id,
            learnerId: review.learner_id,
            courseType: review.course_type,
            rating: review.rating,
          },
        },
        client
      );
      return { review, eventId };
    });

    await eventBus.publish(
      'fleet.review.submitted',
      {
        reviewId: result.review.id,
        learnerId: result.review.learner_id,
        courseType: result.review.course_type,
        rating: result.review.rating,
      },
      { eventId: result.eventId }
    );

    res.status(201).json({ success: true, data: result.review });
  })
);

export default router;
