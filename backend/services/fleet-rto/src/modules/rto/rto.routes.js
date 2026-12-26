import { Router } from 'express';
import { DOMAIN_EVENTS, ROLES, RTO_RULES } from '../../config/constants.js';
import { pool, withTransaction } from '../../config/db.js';
import { eventBus } from '../../events/eventBus.js';
import { authenticate, authorizeRoles, canAccessLearner } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { insertOutboxEvent } from '../fleet/fleet.repository.js';
import {
  computeLLDates,
  enrichRtoApplication,
  suggestNextCourse,
  todayInIst,
  validateTestDateAgainstLL,
} from './rto.rules.js';
import { createRtoApplicationSchema, updateRtoApplicationSchema } from './rto.validators.js';

const router = Router();
router.use(authenticate);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// List all RTO applications with live 30-day wait & 6-month expiry countdowns
router.get(
  '/applications',
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.OFFICE_STAFF,
    ROLES.INSTRUCTOR,
    ROLES.PARENT,
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD
  ),
  asyncHandler(async (req, res) => {
    const params = [];
    const where = [];

    if (req.user.role === ROLES.PARENT) {
      params.push(req.user.linkedLearnerId);
      where.push(`learner_id = $${params.length}`);
    } else if (req.user.role === ROLES.LEARNER_SELF || req.user.role === ROLES.LEARNER_CHILD) {
      params.push(req.user.linkedLearnerId || req.user.userId);
      where.push(`learner_id = $${params.length}`);
    }
    if (req.query.stage) {
      params.push(req.query.stage);
      where.push(`stage = $${params.length}`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await pool.query(
      `SELECT * FROM fleet.rto_applications ${whereSql} ORDER BY updated_at DESC`,
      params
    );
    const today = todayInIst();
    const data = rows.map((r) => enrichRtoApplication(r, today));
    res.json({ success: true, data, count: data.length });
  })
);

// Expiry & 30-day eligibility alerts for Office Staff / Admin
router.get(
  '/alerts',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT * FROM fleet.rto_applications
      WHERE stage NOT IN ('TEST_PASSED', 'DL_ISSUED')
      ORDER BY ll_expiry_date ASC NULLS LAST
    `);
    const today = todayInIst();
    const enriched = rows.map((r) => enrichRtoApplication(r, today));
    res.json({
      success: true,
      data: {
        checkedDate: today,
        expiringSoonOrExpired: enriched.filter((r) => ['EXPIRING_SOON', 'EXPIRED'].includes(r.llExpiryAlert)),
        readyToBookTest: enriched.filter((r) => r.eligibleForTest && !r.test_date),
      },
    });
  })
);

router.post(
  '/applications',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate(createRtoApplicationSchema),
  asyncHandler(async (req, res) => {
    const llDates = computeLLDates(req.body.llIssuedDate);
    const stage = req.body.llIssuedDate ? 'WAITING_30_DAYS' : req.body.docsVerified ? 'DOCS_COLLECTED' : 'DOCS_COLLECTED';

    const { rows } = await pool.query(
      `
      INSERT INTO fleet.rto_applications (
        learner_id, learner_name, course_type, vehicle_type, stage, docs_verified,
        ll_number, ll_issued_date, earliest_test_date, ll_expiry_date,
        practiced_vehicle_id, test_day_vehicle_id, notes
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12)
      RETURNING *
      `,
      [
        req.body.learnerId,
        req.body.learnerName,
        req.body.courseType,
        req.body.vehicleType,
        stage,
        req.body.docsVerified,
        req.body.llNumber || null,
        req.body.llIssuedDate || null,
        llDates.earliestTestDate,
        llDates.llExpiryDate,
        req.body.practicedVehicleId || null,
        req.body.notes || null,
      ]
    );
    const app = rows[0];
    if (llDates.llExpiryDate) {
      await eventBus.publish(DOMAIN_EVENTS.RTO_STAGE_UPDATED, {
        applicationId: app.id,
        learnerId: app.learner_id,
        learnerName: app.learner_name,
        stage: app.stage,
        llExpiryDate: llDates.llExpiryDate,
      });
    }
    res.status(201).json({ success: true, data: enrichRtoApplication(app) });
  })
);

router.get(
  '/applications/:id',
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(`SELECT * FROM fleet.rto_applications WHERE id = $1`, [req.params.id]);
    if (!rows[0]) throw new AppError('RTO application not found.', 404, 'RTO_APP_NOT_FOUND');
    if (!canAccessLearner(req.user, rows[0].learner_id)) {
      throw new AppError('Not authorized to view this RTO application.', 403, 'FORBIDDEN_LEARNER_ACCESS');
    }
    res.json({ success: true, data: enrichRtoApplication(rows[0]) });
  })
);

/**
 * Update RTO lifecycle stage, LL date, driving test date, test-day vehicle, and pass/fail workflows.
 * Enforces:
 *   - 30-day minimum wait after LL issue before driving test
 *   - 6-month LL expiry check before driving test
 *   - Default test-day vehicle = same car practiced in
 *   - Post-test FAIL -> recommend extra lessons & prompt retest
 *   - Post-test PASS -> flag review_requested & offer next course upsell
 */
router.patch(
  '/applications/:id',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate(updateRtoApplicationSchema),
  asyncHandler(async (req, res) => {
    const result = await withTransaction(async (client) => {
      const { rows: existingRows } = await client.query(
        `SELECT * FROM fleet.rto_applications WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const current = existingRows[0];
      if (!current) throw new AppError('RTO application not found.', 404, 'RTO_APP_NOT_FOUND');

      const nextLlDate = req.body.llIssuedDate !== undefined ? req.body.llIssuedDate : current.ll_issued_date;
      const llDates = computeLLDates(nextLlDate);
      const nextTestDate = req.body.testDate !== undefined ? req.body.testDate : current.test_date;

      // Hard RTO 30-day wait & 6-month expiry enforcement when booking/changing testDate
      if (req.body.testDate) {
        validateTestDateAgainstLL(nextLlDate, req.body.testDate);
      }

      const practicedVehicleId =
        req.body.practicedVehicleId !== undefined ? req.body.practicedVehicleId : current.practiced_vehicle_id;
      const testDayVehicleId =
        req.body.testDayVehicleId !== undefined
          ? req.body.testDayVehicleId
          : current.test_day_vehicle_id || practicedVehicleId;

      let nextStage = req.body.stage || current.stage;
      let testAttemptCount = current.test_attempt_count;
      let reviewRequested = current.review_requested;
      let nextCourseOffered = current.next_course_offered;
      let extraLessonsRecommended = current.extra_lessons_recommended;
      let eventType = DOMAIN_EVENTS.RTO_STAGE_UPDATED;

      if (req.body.llIssuedDate && !req.body.stage && ['DOCS_COLLECTED', 'LL_APPLIED'].includes(current.stage)) {
        nextStage = 'WAITING_30_DAYS';
      }
      if (req.body.testDate && !req.body.stage && req.body.testResult !== 'PASS' && req.body.testResult !== 'FAIL') {
        nextStage = 'TEST_BOOKED';
      }
      if (req.body.testResult === 'FAIL') {
        nextStage = 'TEST_FAILED';
        testAttemptCount += 1;
        extraLessonsRecommended = RTO_RULES.DEFAULT_FAIL_EXTRA_LESSONS;
        eventType = DOMAIN_EVENTS.RTO_TEST_FAILED;
      } else if (req.body.testResult === 'PASS') {
        nextStage = 'TEST_PASSED';
        testAttemptCount += 1;
        reviewRequested = true;
        nextCourseOffered = suggestNextCourse(current.course_type);
        eventType = DOMAIN_EVENTS.RTO_TEST_PASSED;
      }
      if (req.body.dlNumber && req.body.dlIssuedDate && !req.body.stage) {
        nextStage = 'DL_ISSUED';
      }

      const { rows: updatedRows } = await client.query(
        `
        UPDATE fleet.rto_applications
        SET stage = $2,
            docs_verified = COALESCE($3, docs_verified),
            ll_number = $4,
            ll_issued_date = $5,
            earliest_test_date = $6,
            ll_expiry_date = $7,
            test_date = $8,
            test_attempt_count = $9,
            practiced_vehicle_id = $10,
            test_day_vehicle_id = $11,
            test_result = COALESCE($12, test_result),
            fail_reason = $13,
            dl_number = $14,
            dl_issued_date = $15,
            review_requested = $16,
            next_course_offered = $17,
            extra_lessons_recommended = $18,
            notes = $19
        WHERE id = $1
        RETURNING *
        `,
        [
          req.params.id,
          nextStage,
          req.body.docsVerified ?? null,
          req.body.llNumber !== undefined ? req.body.llNumber : current.ll_number,
          nextLlDate,
          llDates.earliestTestDate,
          llDates.llExpiryDate,
          nextTestDate,
          testAttemptCount,
          practicedVehicleId,
          testDayVehicleId,
          req.body.testResult ?? null,
          req.body.failReason !== undefined ? req.body.failReason : current.fail_reason,
          req.body.dlNumber !== undefined ? req.body.dlNumber : current.dl_number,
          req.body.dlIssuedDate !== undefined ? req.body.dlIssuedDate : current.dl_issued_date,
          reviewRequested,
          nextCourseOffered,
          extraLessonsRecommended,
          req.body.notes !== undefined ? req.body.notes : current.notes,
        ]
      );

      const updated = updatedRows[0];
      const payload = {
        applicationId: updated.id,
        learnerId: updated.learner_id,
        learnerName: updated.learner_name,
        parentUserId: req.body.parentUserId || null,
        courseType: updated.course_type,
        stage: updated.stage,
        attemptNumber: updated.test_attempt_count,
        llExpiryDate: req.body.llIssuedDate ? updated.ll_expiry_date : null,
        testDate: updated.test_date,
        testResult: updated.test_result,
        testDayVehicleId: updated.test_day_vehicle_id,
        reviewRequested: updated.review_requested,
        nextCourseOffered: updated.next_course_offered,
        extraLessonsRecommended: updated.extra_lessons_recommended,
      };
      const eventId = await insertOutboxEvent(
        { eventType, aggregateType: 'rto_application', aggregateId: updated.id, payload },
        client
      );
      return { updated, eventId, eventType, payload };
    });

    await eventBus.publish(result.eventType, result.payload, { eventId: result.eventId });
    res.json({ success: true, data: enrichRtoApplication(result.updated) });
  })
);

export default router;
