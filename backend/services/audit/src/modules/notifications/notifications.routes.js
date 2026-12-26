import { Router } from 'express';
import { z } from 'zod';
import { NOTIFICATION_CHANNELS, ROLES } from '../../config/constants.js';
import { env } from '../../config/env.js';
import { pool } from '../../config/db.js';
import { authenticate, authorizeRoles } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { notificationWorker } from './notifications.worker.js';

const router = Router();
router.use(authenticate);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const enqueueSchema = z.object({
  channel: z.enum(NOTIFICATION_CHANNELS),
  recipientId: z.string().optional(),
  recipientContact: z.string().min(2).max(160),
  templateCode: z.string().min(2).max(80),
  subject: z.string().max(200).optional(),
  body: z.string().min(2).max(2000),
  payload: z.record(z.any()).default({}),
});

router.get(
  '/',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (req, res) => {
    const params = [];
    const where = [];
    if (req.query.status) {
      params.push(req.query.status);
      where.push(`status = $${params.length}`);
    }
    if (req.query.channel) {
      params.push(req.query.channel);
      where.push(`channel = $${params.length}`);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    params.push(Math.min(200, Number(req.query.limit || 50)));
    const { rows } = await pool.query(
      `SELECT * FROM audit.notification_queue ${whereSql} ORDER BY created_at DESC LIMIT $${params.length}`,
      params
    );
    res.json({ success: true, data: rows, count: rows.length });
  })
);

router.get(
  '/summary',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT status, channel, COUNT(*)::int AS count
      FROM audit.notification_queue
      GROUP BY status, channel
      ORDER BY status, channel
    `);
    res.json({ success: true, data: rows });
  })
);

router.post(
  '/enqueue',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.SYSTEM),
  validate(enqueueSchema),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `
      INSERT INTO audit.notification_queue (
        channel, recipient_id, recipient_contact, template_code, subject, body, payload, max_attempts
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8)
      RETURNING *
      `,
      [
        req.body.channel,
        req.body.recipientId || null,
        req.body.recipientContact,
        req.body.templateCode,
        req.body.subject || null,
        req.body.body,
        JSON.stringify(req.body.payload),
        env.notificationMaxAttempts,
      ]
    );
    res.status(201).json({ success: true, data: rows[0] });
  })
);

router.post(
  '/:id/retry',
  authorizeRoles(ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `
      UPDATE audit.notification_queue
      SET status = 'RETRYING', next_retry_at = NOW(), last_error = NULL
      WHERE id = $1 AND status IN ('FAILED', 'RETRYING', 'PENDING')
      RETURNING *
      `,
      [req.params.id]
    );
    if (!rows[0]) {
      throw new AppError('Notification not found or already sent.', 404, 'NOTIFICATION_NOT_FOUND');
    }
    const processed = await notificationWorker.processDueBatch(10);
    res.json({ success: true, data: rows[0], processedBatchCount: processed });
  })
);

export default router;
