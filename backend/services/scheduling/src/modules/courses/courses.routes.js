import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../../config/constants.js';
import { pool, withTransaction } from '../../config/db.js';
import { authenticate, authorizeRoles, canAccessLearner } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { verifyPaidInvoice } from '../../utils/billingClient.js';

const router = Router();
router.use(authenticate);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const DEFAULT_DAY_TEMPLATES = {
  CAR_LEARNER: [
    { dayNumber: 1, title: 'Cockpit, Seat & Mirrors Setup', focusSkills: 'Seating posture, mirrors, controls', sessionType: 'THEORY', durationMinutes: 45, description: 'Cabin familiarization, dashboard warnings, handbrake, clutch/brake/accelerator feel.' },
    { dayNumber: 2, title: 'Simulator: Controls & Ignition', focusSkills: 'Pedal timing, gentle starts', sessionType: 'SIMULATOR', durationMinutes: 45, description: 'Safe start-stop drills and steering wheel hand position on simulator.' },
    { dayNumber: 3, title: 'Half-Clutch & First Gear Balance', focusSkills: 'Biting point, smooth crawl', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Open ground launch, stopping without stalling, gentle braking.' },
    { dayNumber: 4, title: 'Straight-Line Steering & Lane Keep', focusSkills: 'Lane positioning, braking distance', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Keeping steady speed in 1st & 2nd gear with safe stopping markers.' },
    { dayNumber: 5, title: 'Gear Shifting (1st → 3rd)', focusSkills: 'Up-shifting, down-shifting', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Smooth gear transitions and rev matching on quiet residential roads.' },
    { dayNumber: 6, title: 'Simulator: Signals & Junctions', focusSkills: 'Right of way, zebra crossings', sessionType: 'SIMULATOR', durationMinutes: 45, description: 'Urban intersections, blind spots, and emergency hazard braking.' },
    { dayNumber: 7, title: 'Left & Right Turns with Mirrors', focusSkills: 'MSM routine, indicators', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Mirror-Signal-Manoeuvre drills at T-junctions and corner curbs.' },
    { dayNumber: 8, title: 'Road Signs & Traffic Rules', focusSkills: 'Mandatory signs, speed limits', sessionType: 'THEORY', durationMinutes: 45, description: 'Complete Pune RTO road sign review and LL mock test readiness.' },
    { dayNumber: 9, title: 'Roundabouts & U-Turns', focusSkills: 'Wide turns, yielding', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Three-point turns, U-turns, and safe entry/exit around roundabouts.' },
    { dayNumber: 10, title: 'Reverse Straight & Corner Backing', focusSkills: 'Rear visibility, slow clutch', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Reversing straight in a lane using side mirrors and controlled speed.' },
    { dayNumber: 11, title: 'Parallel Parking Fundamentals', focusSkills: 'Reference points, steering lock', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Step-by-step parallel parking drills between cones.' },
    { dayNumber: 12, title: 'Hill Start & Slope Control', focusSkills: 'Handbrake launch, zero rollback', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Holding on an incline and launching smoothly without rolling back.' },
    { dayNumber: 13, title: 'Simulator: Night & Rain Driving', focusSkills: 'Headlights, wipers, skids', sessionType: 'SIMULATOR', durationMinutes: 45, description: 'Low-visibility anticipation and wet-road stopping distances.' },
    { dayNumber: 14, title: 'Moderate City Traffic', focusSkills: 'Following gap, lane discipline', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Bumper-to-bumper crawl, signal starts, and pedestrian scanning.' },
    { dayNumber: 15, title: 'Overtaking & Speed Control', focusSkills: 'Blind-spot check, safe spacing', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Judging gaps accurately and returning cleanly to lane.' },
    { dayNumber: 16, title: 'Bay / Perpendicular Parking', focusSkills: 'Angle judgement, centering', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Forward and reverse parking inside marked mall/office bays.' },
    { dayNumber: 17, title: 'Peak-Hour Mixed Traffic', focusSkills: 'Two-wheelers, auto awareness', sessionType: 'PRACTICAL', durationMinutes: 45, description: 'Navigating real Pune traffic with calm anticipation.' },
    { dayNumber: 18, title: 'Simulator: Highway & Emergency', focusSkills: 'Defensive driving, horn use', sessionType: 'SIMULATOR', durationMinutes: 45, description: 'High-speed lane changes, merging, and sudden obstacle drills.' },
    { dayNumber: 19, title: 'Full Practice Assessment Drive', focusSkills: 'End-to-end readiness check', sessionType: 'MOCK_TEST', durationMinutes: 45, description: 'Scored mock driving test covering parking, slope, and city loops.' },
    { dayNumber: 20, title: 'Confidence Loop & Feedback Review', focusSkills: 'Weak-spot polish, graduation', sessionType: 'RTO_PREP', durationMinutes: 45, description: 'Revisit weakest skill areas and finalize instructor readiness report.' },
  ],
  TWO_WHEELER: [
    { dayNumber: 1, title: 'Helmet, Balance & Controls', focusSkills: 'Mirrors, brakes, stand', sessionType: 'PRACTICAL', durationMinutes: 30, description: 'Mounting, centre stand, throttle feel, and gentle front/rear braking.' },
    { dayNumber: 2, title: 'Road Signs & Safety Basics', focusSkills: 'Mandatory signs, indicators', sessionType: 'THEORY', durationMinutes: 30, description: 'Essential two-wheeler traffic laws, helmet safety, and blind spots.' },
    { dayNumber: 3, title: 'Slow-Speed Balance & Stops', focusSkills: 'Linear control, smooth halt', sessionType: 'PRACTICAL', durationMinutes: 30, description: 'Walking-pace balance drills and clean foot-down stopping.' },
    { dayNumber: 4, title: 'Wide Turns & Indicator Use', focusSkills: 'Corner vision, braking pre-turn', sessionType: 'PRACTICAL', durationMinutes: 30, description: 'Left and right loops using MSM routine and steady throttle.' },
    { dayNumber: 5, title: 'Figure-8 & Slalom Cones', focusSkills: 'Counter-balance, tight steering', sessionType: 'PRACTICAL', durationMinutes: 30, description: 'Classic RTO figure-8 track practice without touching feet down.' },
    { dayNumber: 6, title: 'Speed Breakers & Potholes', focusSkills: 'Suspension balance, deceleration', sessionType: 'PRACTICAL', durationMinutes: 30, description: 'Slowing before humps and keeping handlebar straight over bumps.' },
    { dayNumber: 7, title: 'Quiet Neighbourhood Loop', focusSkills: 'Junctions, parked cars', sessionType: 'PRACTICAL', durationMinutes: 30, description: 'Real street riding with pedestrians, autos, and residential turns.' },
    { dayNumber: 8, title: 'Moderate Traffic & Lane Space', focusSkills: 'Safe cushion, horn discipline', sessionType: 'PRACTICAL', durationMinutes: 30, description: 'Holding safe left-lane buffer and checking mirrors before shifts.' },
    { dayNumber: 9, title: 'Mock RTO Figure-8 & Signals', focusSkills: 'Zero foot-down, test prep', sessionType: 'MOCK_TEST', durationMinutes: 30, description: 'Simulated two-wheeler licensing track test under time.' },
    { dayNumber: 10, title: 'Solo Ride Readiness Review', focusSkills: 'Confidence & weak spots', sessionType: 'RTO_PREP', durationMinutes: 30, description: 'Final polish run and readiness sign-off for RTO test.' },
  ],
};

function buildTemplateDays(courseType, requestedDays) {
  const base =
    courseType === 'TWO_WHEELER'
      ? DEFAULT_DAY_TEMPLATES.TWO_WHEELER
      : DEFAULT_DAY_TEMPLATES.CAR_LEARNER;
  const duration = courseType === 'TWO_WHEELER' ? 30 : courseType === 'REFRESHER' ? 60 : 45;
  const target = Math.min(30, Math.max(1, Number(requestedDays || base.length)));

  const days = [];
  for (let i = 1; i <= target; i += 1) {
    if (i <= base.length) {
      days.push({
        ...base[i - 1],
        dayNumber: i,
        durationMinutes: duration,
      });
    } else if (i === target && courseType === 'CAR_PLUS_LICENCE') {
      days.push({
        dayNumber: i,
        title: 'RTO Test-Day Track & Form Walkthrough',
        focusSkills: 'Test-day car feel, documents, slope',
        sessionType: 'RTO_PREP',
        durationMinutes: duration,
        description: 'Final rehearsal in the exact car assigned for RTO driving test day.',
      });
    } else {
      days.push({
        dayNumber: i,
        title: `Day ${i}: Extended Practice & Mastery`,
        focusSkills: 'Mixed traffic, parking, slope polish',
        sessionType: i % 5 === 0 ? 'MOCK_TEST' : 'PRACTICAL',
        durationMinutes: duration,
        description: 'Targeted practice on learner weak spots and independent city judgement.',
      });
    }
  }
  return days;
}

const dayItemSchema = z.object({
  dayNumber: z.coerce.number().int().min(1).max(30),
  title: z.string().trim().min(2).max(160),
  focusSkills: z.string().trim().max(240).optional().default(''),
  description: z.string().trim().max(600).optional().default(''),
  sessionType: z.enum(['PRACTICAL', 'SIMULATOR', 'THEORY', 'MOCK_TEST', 'RTO_PREP']).default('PRACTICAL'),
  durationMinutes: z.coerce.number().int().refine((v) => [30, 45, 60].includes(v), {
    message: 'Duration must be 30, 45, or 60 minutes',
  }),
});

const createCourseSchema = z.object({
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().max(800).optional().default(''),
  courseType: z.enum(['TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER']),
  vehicleType: z.enum(['CAR', 'SCOOTER']),
  totalDays: z.coerce.number().int().min(1).max(30),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).default('DRAFT'),
  days: z.array(dayItemSchema).min(1).max(30),
});

const updateCourseSchema = z.object({
  title: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(800).optional(),
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  totalDays: z.coerce.number().int().min(1).max(30).optional(),
  days: z.array(dayItemSchema).min(1).max(30).optional(),
});

const enrollInCourseSchema = z.object({
  learnerId: z.string().trim().min(2).max(100),
  learnerName: z.string().trim().min(2).max(150),
  instructorId: z.string().trim().max(100).optional(),
  paymentInvoiceId: z.string().uuid('Invalid payment invoice ID').optional(),
});

const dayActionSchema = z.object({
  action: z.enum(['COMPLETE', 'UNLOCK', 'LOCK']),
  instructorNotes: z.string().trim().max(600).optional(),
});

// 1. Get ready-made syllabus template (for one-click Course Builder fill)
router.get(
  '/templates/:courseType',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  (req, res) => {
    const courseType = req.params.courseType;
    if (!['TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER'].includes(courseType)) {
      throw new AppError('Invalid course type.', 400, 'INVALID_COURSE_TYPE');
    }
    const defaultDays = courseType === 'TWO_WHEELER' ? 10 : courseType === 'REFRESHER' ? 1 : 20;
    const days = buildTemplateDays(courseType, req.query.days || defaultDays);
    res.json({ success: true, data: { courseType, totalDays: days.length, days } });
  }
);

// 2. Get authorized learner's active course enrollments with day-by-day lock/unlock state
router.get(
  '/enrollments/me',
  asyncHandler(async (req, res) => {
    const targetLearnerId = req.query.learnerId || req.user.linkedLearnerId || req.user.userId;
    if (!canAccessLearner(req.user, targetLearnerId)) {
      throw new AppError('Not authorized to view courses for this learner.', 403, 'FORBIDDEN_LEARNER_ACCESS');
    }

    const { rows: enrollments } = await pool.query(
      `
      SELECT ce.*, cp.title AS course_title, cp.description AS course_description,
             cp.course_type, cp.vehicle_type, cp.total_days, cp.instructor_name AS creator_name
      FROM scheduling.course_enrollments ce
      JOIN scheduling.course_plans cp ON cp.id = ce.course_plan_id
      WHERE ce.learner_id = $1
      ORDER BY ce.started_at DESC
      `,
      [targetLearnerId]
    );

    const data = await Promise.all(
      enrollments.map(async (enr) => {
        const { rows: days } = await pool.query(
          `
          SELECT d.day_number, d.title, d.focus_skills, d.description, d.session_type, d.duration_minutes,
                 p.status, p.instructor_notes, p.unlocked_at, p.completed_at, p.completed_by
          FROM scheduling.course_plan_days d
          LEFT JOIN scheduling.learner_day_progress p
            ON p.course_enrollment_id = $1 AND p.day_number = d.day_number
          WHERE d.course_plan_id = $2
          ORDER BY d.day_number ASC
          `,
          [enr.id, enr.course_plan_id]
        );
        const completedCount = days.filter((d) => d.status === 'COMPLETED').length;
        const unlockedCount = days.filter((d) => d.status === 'UNLOCKED').length;
        const currentDay =
          days.find((d) => d.status === 'UNLOCKED') ||
          days.find((d) => d.status === 'LOCKED') ||
          days[days.length - 1] ||
          null;
        return {
          ...enr,
          completedCount,
          unlockedCount,
          totalDays: days.length || enr.total_days,
          progressPct: days.length ? Math.round((completedCount / days.length) * 100) : 0,
          currentDayNumber: currentDay?.day_number || null,
          days,
        };
      })
    );

    res.json({ success: true, data, count: data.length });
  })
);

// 3. List course plans (learners see PUBLISHED only; instructors see own + published; staff/admin see all)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const params = [];
    const where = [];

    const role = req.user.role;
    if (role === ROLES.LEARNER_SELF || role === ROLES.LEARNER_CHILD || role === ROLES.PARENT) {
      where.push(`cp.status = 'PUBLISHED'`);
    } else if (role === ROLES.INSTRUCTOR) {
      params.push(req.user.instructorId || req.user.userId);
      where.push(`(cp.instructor_id = $${params.length} OR cp.status = 'PUBLISHED')`);
    }

    if (req.query.status) {
      params.push(req.query.status);
      where.push(`cp.status = $${params.length}`);
    }
    if (req.query.courseType) {
      params.push(req.query.courseType);
      where.push(`cp.course_type = $${params.length}`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const { rows } = await pool.query(
      `
      SELECT cp.*,
             COALESCE((SELECT COUNT(*)::int FROM scheduling.course_plan_days d WHERE d.course_plan_id = cp.id), 0) AS day_count,
             COALESCE((SELECT COUNT(*)::int FROM scheduling.course_enrollments e WHERE e.course_plan_id = cp.id), 0) AS enrolled_count
      FROM scheduling.course_plans cp
      ${whereSql}
      ORDER BY cp.updated_at DESC
      `,
      params
    );
    res.json({ success: true, data: rows, count: rows.length });
  })
);

// 4. Get single course plan with full day-by-day syllabus
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(`SELECT * FROM scheduling.course_plans WHERE id = $1`, [req.params.id]);
    const plan = rows[0];
    if (!plan) throw new AppError('Course plan not found.', 404, 'COURSE_NOT_FOUND');

    const role = req.user.role;
    if (
      (role === ROLES.LEARNER_SELF || role === ROLES.LEARNER_CHILD || role === ROLES.PARENT) &&
      plan.status !== 'PUBLISHED'
    ) {
      throw new AppError('This course plan is not published yet.', 403, 'FORBIDDEN');
    }

    const { rows: days } = await pool.query(
      `SELECT * FROM scheduling.course_plan_days WHERE course_plan_id = $1 ORDER BY day_number ASC`,
      [plan.id]
    );
    res.json({ success: true, data: { ...plan, days } });
  })
);

// 5. Create course plan + day-by-day syllabus
router.post(
  '/',
  authorizeRoles(ROLES.INSTRUCTOR, ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate(createCourseSchema),
  asyncHandler(async (req, res) => {
    const uniqueDays = new Set(req.body.days.map((d) => d.dayNumber));
    if (uniqueDays.size !== req.body.days.length) {
      throw new AppError('Duplicate day numbers are not allowed.', 400, 'DUPLICATE_DAY_NUMBER');
    }

    const created = await withTransaction(async (client) => {
      const instructorId = req.user.instructorId || req.user.userId;
      const { rows } = await client.query(
        `
        INSERT INTO scheduling.course_plans (
          instructor_id, instructor_name, title, description, course_type, vehicle_type, total_days, status
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
        RETURNING *
        `,
        [
          instructorId,
          req.user.name || 'Instructor',
          req.body.title,
          req.body.description || null,
          req.body.courseType,
          req.body.vehicleType,
          req.body.days.length,
          req.body.status,
        ]
      );
      const plan = rows[0];

      const sorted = [...req.body.days].sort((a, b) => a.dayNumber - b.dayNumber);
      for (const d of sorted) {
        await client.query(
          `
          INSERT INTO scheduling.course_plan_days (
            course_plan_id, day_number, title, focus_skills, description, session_type, duration_minutes
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7)
          `,
          [plan.id, d.dayNumber, d.title, d.focusSkills || null, d.description || null, d.sessionType, d.durationMinutes]
        );
      }

      const { rows: days } = await client.query(
        `SELECT * FROM scheduling.course_plan_days WHERE course_plan_id = $1 ORDER BY day_number ASC`,
        [plan.id]
      );
      return { ...plan, days };
    });

    res.status(201).json({ success: true, data: created });
  })
);

// 6. Update course plan (metadata, publish/archive, or syllabus days)
router.patch(
  '/:id',
  authorizeRoles(ROLES.INSTRUCTOR, ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate(updateCourseSchema),
  asyncHandler(async (req, res) => {
    const updated = await withTransaction(async (client) => {
      const { rows: existingRows } = await client.query(
        `SELECT * FROM scheduling.course_plans WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const existing = existingRows[0];
      if (!existing) throw new AppError('Course plan not found.', 404, 'COURSE_NOT_FOUND');

      const nextTotalDays = req.body.days ? req.body.days.length : req.body.totalDays || existing.total_days;
      const { rows } = await client.query(
        `
        UPDATE scheduling.course_plans
        SET title = COALESCE($2, title),
            description = COALESCE($3, description),
            status = COALESCE($4, status),
            total_days = $5
        WHERE id = $1
        RETURNING *
        `,
        [
          req.params.id,
          req.body.title ?? null,
          req.body.description ?? null,
          req.body.status ?? null,
          nextTotalDays,
        ]
      );
      const plan = rows[0];

      if (req.body.days) {
        const uniqueDays = new Set(req.body.days.map((d) => d.dayNumber));
        if (uniqueDays.size !== req.body.days.length) {
          throw new AppError('Duplicate day numbers are not allowed.', 400, 'DUPLICATE_DAY_NUMBER');
        }
        await client.query(`DELETE FROM scheduling.course_plan_days WHERE course_plan_id = $1`, [plan.id]);
        const sorted = [...req.body.days].sort((a, b) => a.dayNumber - b.dayNumber);
        for (const d of sorted) {
          await client.query(
            `
            INSERT INTO scheduling.course_plan_days (
              course_plan_id, day_number, title, focus_skills, description, session_type, duration_minutes
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7)
            `,
            [plan.id, d.dayNumber, d.title, d.focusSkills || null, d.description || null, d.sessionType, d.durationMinutes]
          );
        }
        // Keep existing learners' progress rows synced with new days (Day 1 unlocked if missing)
        const { rows: enrollments } = await client.query(
          `SELECT id, learner_id FROM scheduling.course_enrollments WHERE course_plan_id = $1`,
          [plan.id]
        );
        for (const enr of enrollments) {
          for (const d of sorted) {
            await client.query(
              `
              INSERT INTO scheduling.learner_day_progress (
                course_enrollment_id, course_plan_id, learner_id, day_number, status, unlocked_at, unlocked_by
              )
              VALUES ($1,$2,$3,$4,$5,$6,$7)
              ON CONFLICT (course_enrollment_id, day_number) DO NOTHING
              `,
              [
                enr.id,
                plan.id,
                enr.learner_id,
                d.dayNumber,
                d.dayNumber === 1 ? 'UNLOCKED' : 'LOCKED',
                d.dayNumber === 1 ? new Date().toISOString() : null,
                d.dayNumber === 1 ? 'SYSTEM' : null,
              ]
            );
          }
        }
      }

      const { rows: days } = await client.query(
        `SELECT * FROM scheduling.course_plan_days WHERE course_plan_id = $1 ORDER BY day_number ASC`,
        [plan.id]
      );
      return { ...plan, days };
    });

    res.json({ success: true, data: updated });
  })
);

// 7. Delete course plan (or fail cleanly if learners are enrolled)
router.delete(
  '/:id',
  authorizeRoles(ROLES.INSTRUCTOR, ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const { rows: enrCount } = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM scheduling.course_enrollments WHERE course_plan_id = $1`,
      [req.params.id]
    );
    if (enrCount[0]?.cnt > 0) {
      await pool.query(`UPDATE scheduling.course_plans SET status = 'ARCHIVED' WHERE id = $1`, [req.params.id]);
      return res.json({ success: true, data: { archived: true, id: req.params.id } });
    }
    await pool.query(`DELETE FROM scheduling.course_plans WHERE id = $1`, [req.params.id]);
    res.json({ success: true, data: { deleted: true, id: req.params.id } });
  })
);

// 8. Enroll a learner in a course plan (Day 1 = UNLOCKED, Days 2..N = LOCKED)
// Strictly blocks CHILD (403) and unlinked PARENT (403)
router.post(
  '/:id/enroll',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR, ROLES.PARENT, ROLES.LEARNER_SELF),
  validate(enrollInCourseSchema),
  asyncHandler(async (req, res) => {
    if (
      (req.user.role === ROLES.PARENT || req.user.role === ROLES.LEARNER_SELF) &&
      !canAccessLearner(req.user, req.body.learnerId)
    ) {
      throw new AppError('Not authorized to enroll this learner.', 403, 'FORBIDDEN_LEARNER_ACCESS');
    }

    const result = await withTransaction(async (client) => {
      const { rows: planRows } = await client.query(
        `SELECT * FROM scheduling.course_plans WHERE id = $1`,
        [req.params.id]
      );
      const plan = planRows[0];
      if (!plan) throw new AppError('Course plan not found.', 404, 'COURSE_NOT_FOUND');
      if (
        (req.user.role === ROLES.PARENT || req.user.role === ROLES.LEARNER_SELF) &&
        plan.status !== 'PUBLISHED'
      ) {
        throw new AppError('Only published courses can be joined.', 400, 'COURSE_NOT_PUBLISHED');
      }

      const { rows: days } = await client.query(
        `SELECT day_number FROM scheduling.course_plan_days WHERE course_plan_id = $1 ORDER BY day_number ASC`,
        [plan.id]
      );
      if (days.length === 0) {
        throw new AppError('This course has no syllabus days configured yet.', 400, 'EMPTY_COURSE');
      }

      const { rows: existing } = await client.query(
        `SELECT * FROM scheduling.course_enrollments WHERE course_plan_id = $1 AND learner_id = $2`,
        [plan.id, req.body.learnerId]
      );
      if (existing[0]) {
        return { enrollment: existing[0], alreadyEnrolled: true };
      }

      const isSelfOrParent =
        req.user.role === ROLES.PARENT || req.user.role === ROLES.LEARNER_SELF;
      let paymentInvoiceId = req.body.paymentInvoiceId || null;
      let paymentStatus = 'WAIVED';

      if (isSelfOrParent || paymentInvoiceId) {
        const verified = await verifyPaidInvoice({
          invoiceId: paymentInvoiceId,
          learnerId: req.body.learnerId,
          courseType: plan.course_type,
          authorization: req.headers.authorization,
        });
        paymentInvoiceId = verified.id;
        paymentStatus = 'PAID';
      }

      const { rows: enrRows } = await client.query(
        `
        INSERT INTO scheduling.course_enrollments (
          course_plan_id, learner_id, learner_name, instructor_id, status, payment_invoice_id, payment_status
        )
        VALUES ($1,$2,$3,$4,'ACTIVE',$5,$6)
        RETURNING *
        `,
        [
          plan.id,
          req.body.learnerId,
          req.body.learnerName,
          req.body.instructorId || plan.instructor_id,
          paymentInvoiceId,
          paymentStatus,
        ]
      );
      const enrollment = enrRows[0];

      // Initialize day-wise locks: Day 1 UNLOCKED, Days 2..N LOCKED
      for (const d of days) {
        const isFirst = d.day_number === days[0].day_number;
        await client.query(
          `
          INSERT INTO scheduling.learner_day_progress (
            course_enrollment_id, course_plan_id, learner_id, day_number, status, unlocked_at, unlocked_by
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7)
          `,
          [
            enrollment.id,
            plan.id,
            req.body.learnerId,
            d.day_number,
            isFirst ? 'UNLOCKED' : 'LOCKED',
            isFirst ? new Date().toISOString() : null,
            isFirst ? 'SYSTEM' : null,
          ]
        );
      }

      return { enrollment, daysInitialized: days.length, alreadyEnrolled: false };
    });

    res.status(result.alreadyEnrolled ? 200 : 201).json({ success: true, data: result });
  })
);

// 9. Instructor/Admin/Staff: list all learners enrolled in a course plan with day-by-day lock states
router.get(
  '/:id/learners',
  authorizeRoles(ROLES.INSTRUCTOR, ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (req, res) => {
    const { rows: enrollments } = await pool.query(
      `SELECT * FROM scheduling.course_enrollments WHERE course_plan_id = $1 ORDER BY started_at DESC`,
      [req.params.id]
    );
    const { rows: planDays } = await pool.query(
      `SELECT day_number, title, focus_skills, session_type, duration_minutes
       FROM scheduling.course_plan_days WHERE course_plan_id = $1 ORDER BY day_number ASC`,
      [req.params.id]
    );

    const data = await Promise.all(
      enrollments.map(async (enr) => {
        const { rows: prog } = await pool.query(
          `SELECT * FROM scheduling.learner_day_progress WHERE course_enrollment_id = $1 ORDER BY day_number ASC`,
          [enr.id]
        );
        const byDay = new Map(prog.map((p) => [p.day_number, p]));
        const days = planDays.map((pd) => {
          const p = byDay.get(pd.day_number);
          return {
            ...pd,
            status: p?.status || 'LOCKED',
            instructor_notes: p?.instructor_notes || '',
            unlocked_at: p?.unlocked_at || null,
            completed_at: p?.completed_at || null,
            completed_by: p?.completed_by || null,
          };
        });
        const completedCount = days.filter((d) => d.status === 'COMPLETED').length;
        return {
          ...enr,
          completedCount,
          totalDays: days.length,
          progressPct: days.length ? Math.round((completedCount / days.length) * 100) : 0,
          days,
        };
      })
    );

    res.json({ success: true, data, count: data.length });
  })
);

// 10. Instructor/Admin/Staff: Complete / Unlock / Lock a specific day for an enrolled learner
// COMPLETE automatically unlocks day_number + 1!
router.patch(
  '/enrollments/:enrollmentId/days/:dayNumber',
  authorizeRoles(ROLES.INSTRUCTOR, ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate(dayActionSchema),
  asyncHandler(async (req, res) => {
    const dayNum = Number(req.params.dayNumber);
    if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 30) {
      throw new AppError('Invalid day number.', 400, 'INVALID_DAY_NUMBER');
    }

    const result = await withTransaction(async (client) => {
      const { rows: enrRows } = await client.query(
        `SELECT * FROM scheduling.course_enrollments WHERE id = $1 FOR UPDATE`,
        [req.params.enrollmentId]
      );
      const enr = enrRows[0];
      if (!enr) throw new AppError('Course enrollment not found.', 404, 'ENROLLMENT_NOT_FOUND');

      const { rows: curRows } = await client.query(
        `
        SELECT * FROM scheduling.learner_day_progress
        WHERE course_enrollment_id = $1 AND day_number = $2
        FOR UPDATE
        `,
        [enr.id, dayNum]
      );
      if (!curRows[0]) {
        throw new AppError(`Day ${dayNum} not found for this enrollment.`, 404, 'DAY_NOT_FOUND');
      }

      const actorLabel = req.user.name || req.user.userId;
      let autoUnlockedDay = null;

      if (req.body.action === 'COMPLETE') {
        await client.query(
          `
          UPDATE scheduling.learner_day_progress
          SET status = 'COMPLETED',
              instructor_notes = COALESCE($3, instructor_notes),
              completed_at = NOW(),
              completed_by = $4,
              unlocked_at = COALESCE(unlocked_at, NOW())
          WHERE course_enrollment_id = $1 AND day_number = $2
          `,
          [enr.id, dayNum, req.body.instructorNotes ?? null, actorLabel]
        );

        // Automatically unlock the next day if it is currently LOCKED
        const { rows: nextRows } = await client.query(
          `
          UPDATE scheduling.learner_day_progress
          SET status = 'UNLOCKED',
              unlocked_at = NOW(),
              unlocked_by = $3
          WHERE course_enrollment_id = $1 AND day_number = $2 AND status = 'LOCKED'
          RETURNING day_number
          `,
          [enr.id, dayNum + 1, actorLabel]
        );
        if (nextRows[0]) autoUnlockedDay = nextRows[0].day_number;

        // Check if entire course is now completed
        const { rows: pending } = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM scheduling.learner_day_progress WHERE course_enrollment_id = $1 AND status <> 'COMPLETED'`,
          [enr.id]
        );
        if (pending[0]?.cnt === 0) {
          await client.query(
            `UPDATE scheduling.course_enrollments SET status = 'COMPLETED', completed_at = NOW() WHERE id = $1`,
            [enr.id]
          );
        }
      } else if (req.body.action === 'UNLOCK') {
        await client.query(
          `
          UPDATE scheduling.learner_day_progress
          SET status = 'UNLOCKED',
              instructor_notes = COALESCE($3, instructor_notes),
              unlocked_at = NOW(),
              unlocked_by = $4
          WHERE course_enrollment_id = $1 AND day_number = $2
          `,
          [enr.id, dayNum, req.body.instructorNotes ?? null, actorLabel]
        );
      } else {
        await client.query(
          `
          UPDATE scheduling.learner_day_progress
          SET status = 'LOCKED',
              instructor_notes = COALESCE($3, instructor_notes),
              completed_at = NULL,
              completed_by = NULL
          WHERE course_enrollment_id = $1 AND day_number = $2
          `,
          [enr.id, dayNum, req.body.instructorNotes ?? null]
        );
      }

      const { rows: updatedDay } = await client.query(
        `SELECT * FROM scheduling.learner_day_progress WHERE course_enrollment_id = $1 AND day_number = $2`,
        [enr.id, dayNum]
      );
      return { day: updatedDay[0], autoUnlockedDay };
    });

    res.json({ success: true, data: result });
  })
);

export default router;
