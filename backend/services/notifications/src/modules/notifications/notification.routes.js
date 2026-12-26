import { Router } from 'express';
import { z } from 'zod';
import { CHANNELS, PRIORITIES, ROLES } from '../../config/constants.js';
import { pool } from '../../config/db.js';
import { authenticate, authorizeRoles } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { deliveryWorker } from '../../workers/deliveryWorker.js';
import { reminderWorker } from '../../workers/reminderWorker.js';
import * as service from './notification.service.js';

const router = Router();
router.use(authenticate);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const sendSchema = z.object({
  channel: z.enum(CHANNELS),
  priority: z.enum(PRIORITIES).default('NORMAL'),
  recipientId: z.string().max(100).optional(),
  recipientRole: z.string().max(50).optional(),
  recipientContact: z.string().min(2).max(160),
  templateCode: z.string().max(80).optional(),
  variables: z.record(z.any()).optional(),
  subject: z.string().max(200).optional(),
  body: z.string().max(2000).optional(),
  payload: z.record(z.any()).default({}),
  idempotencyKey: z.string().max(160).optional(),
  maxAttempts: z.coerce.number().int().min(1).max(10).optional(),
  deliverNow: z.boolean().default(false),
});

const ingestSchema = z.object({
  eventId: z.string().min(1).max(160).optional(),
  eventType: z.string().min(2).max(120),
  payload: z.record(z.any()).default({}),
});

const templateSchema = z.object({
  templateCode: z.string().min(2).max(80),
  channel: z.enum(CHANNELS),
  subject: z.string().max(200).nullable().optional(),
  bodyTemplate: z.string().min(2).max(2000),
  variables: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
});

const preferencesSchema = z.object({
  contactPhone: z.string().max(30).nullable().optional(),
  contactEmail: z.string().email().nullable().optional(),
  smsOptIn: z.boolean().default(true),
  emailOptIn: z.boolean().default(true),
  whatsappOptIn: z.boolean().default(true),
  inAppOptIn: z.boolean().default(true),
  quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
  quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
});

const reminderSchema = z.object({
  reminderType: z.string().min(2).max(80),
  referenceId: z.string().max(120).optional(),
  recipientId: z.string().max(100).optional(),
  recipientContact: z.string().min(2).max(160),
  channel: z.enum(CHANNELS),
  templateCode: z.string().max(80).optional(),
  subject: z.string().max(200).optional(),
  body: z.string().min(2).max(2000),
  payload: z.record(z.any()).default({}),
  sendAt: z.string().datetime({ offset: true }),
});

// Send & event ingestion
router.post(
  '/send',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.SYSTEM),
  validate(sendSchema),
  asyncHandler(async (req, res) => {
    const data = await service.sendNotification(req.body);
    res.status(data.skipped || data.duplicate ? 200 : 201).json({ success: true, data });
  })
);

router.post(
  '/events/ingest',
  authorizeRoles(ROLES.ADMIN, ROLES.SYSTEM),
  validate(ingestSchema),
  asyncHandler(async (req, res) => {
    const data = await service.ingestDomainEvent(req.body);
    res.status(data.duplicate ? 200 : 201).json({ success: true, data });
  })
);

// Queue & analytics
router.get(
  '/stats',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (_req, res) => {
    const data = await service.getNotificationStats();
    res.json({ success: true, data });
  })
);

router.post(
  '/process-now',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (_req, res) => {
    const [remindersDispatched, notificationsProcessed] = await Promise.all([
      reminderWorker.dispatchDueReminders(25),
      deliveryWorker.processDueBatch(25),
    ]);
    res.json({ success: true, data: { remindersDispatched, notificationsProcessed } });
  })
);

// User's own in-app inbox (any authenticated role!)
router.get(
  '/inbox',
  asyncHandler(async (req, res) => {
    const data = await service.getUserInbox(req.user.userId);
    res.json({ success: true, data });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const data = await service.markAsRead(req.params.id, req.user);
    res.json({ success: true, data });
  })
);

// Templates management (Admin/Office read, Admin write)
router.get(
  '/templates',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(`SELECT * FROM notifications.notification_templates ORDER BY template_code ASC`);
    res.json({ success: true, data: rows });
  })
);

router.post(
  '/templates',
  authorizeRoles(ROLES.ADMIN),
  validate(templateSchema),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `
      INSERT INTO notifications.notification_templates (template_code, channel, subject, body_template, variables, is_active)
      VALUES ($1,$2,$3,$4,$5::text[],$6)
      ON CONFLICT (template_code) DO UPDATE SET
        channel = EXCLUDED.channel,
        subject = EXCLUDED.subject,
        body_template = EXCLUDED.body_template,
        variables = EXCLUDED.variables,
        is_active = EXCLUDED.is_active
      RETURNING *
      `,
      [
        req.body.templateCode,
        req.body.channel,
        req.body.subject || null,
        req.body.bodyTemplate,
        req.body.variables,
        req.body.isActive,
      ]
    );
    res.json({ success: true, data: rows[0] });
  })
);

// Preferences (user owns self or Admin/Office)
router.get(
  '/preferences/:recipientId',
  asyncHandler(async (req, res) => {
    const isStaff = [ROLES.ADMIN, ROLES.OFFICE_STAFF].includes(req.user.role);
    if (!isStaff && req.user.userId !== req.params.recipientId) {
      throw new AppError('Not authorized to view these notification preferences.', 403, 'FORBIDDEN');
    }
    const { rows } = await pool.query(
      `SELECT * FROM notifications.notification_preferences WHERE recipient_id = $1`,
      [req.params.recipientId]
    );
    res.json({ success: true, data: rows[0] || { recipient_id: req.params.recipientId, sms_opt_in: true, email_opt_in: true, whatsapp_opt_in: true, in_app_opt_in: true } });
  })
);

router.put(
  '/preferences/:recipientId',
  validate(preferencesSchema),
  asyncHandler(async (req, res) => {
    const isStaff = [ROLES.ADMIN, ROLES.OFFICE_STAFF].includes(req.user.role);
    if (!isStaff && req.user.userId !== req.params.recipientId) {
      throw new AppError('Not authorized to update these notification preferences.', 403, 'FORBIDDEN');
    }
    const { rows } = await pool.query(
      `
      INSERT INTO notifications.notification_preferences (
        recipient_id, contact_phone, contact_email, sms_opt_in, email_opt_in,
        whatsapp_opt_in, in_app_opt_in, quiet_hours_start, quiet_hours_end
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      ON CONFLICT (recipient_id) DO UPDATE SET
        contact_phone = EXCLUDED.contact_phone,
        contact_email = EXCLUDED.contact_email,
        sms_opt_in = EXCLUDED.sms_opt_in,
        email_opt_in = EXCLUDED.email_opt_in,
        whatsapp_opt_in = EXCLUDED.whatsapp_opt_in,
        in_app_opt_in = EXCLUDED.in_app_opt_in,
        quiet_hours_start = EXCLUDED.quiet_hours_start,
        quiet_hours_end = EXCLUDED.quiet_hours_end
      RETURNING *
      `,
      [
        req.params.recipientId,
        req.body.contactPhone ?? null,
        req.body.contactEmail ?? null,
        req.body.smsOptIn,
        req.body.emailOptIn,
        req.body.whatsappOptIn,
        req.body.inAppOptIn,
        req.body.quietHoursStart ?? null,
        req.body.quietHoursEnd ?? null,
      ]
    );
    res.json({ success: true, data: rows[0] });
  })
);

// Scheduled reminders
router.get(
  '/reminders',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT * FROM notifications.scheduled_reminders ORDER BY send_at ASC LIMIT 100`
    );
    res.json({ success: true, data: rows });
  })
);

router.post(
  '/reminders',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.SYSTEM),
  validate(reminderSchema),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `
      INSERT INTO notifications.scheduled_reminders (
        reminder_type, reference_id, recipient_id, recipient_contact,
        channel, template_code, subject, body, payload, send_at
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
      RETURNING *
      `,
      [
        req.body.reminderType,
        req.body.referenceId || null,
        req.body.recipientId || null,
        req.body.recipientContact,
        req.body.channel,
        req.body.templateCode || null,
        req.body.subject || null,
        req.body.body,
        JSON.stringify(req.body.payload),
        req.body.sendAt,
      ]
    );
    res.status(201).json({ success: true, data: rows[0] });
  })
);

router.patch(
  '/reminders/:id/cancel',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `UPDATE notifications.scheduled_reminders SET status = 'CANCELLED' WHERE id = $1 AND status = 'SCHEDULED' RETURNING *`,
      [req.params.id]
    );
    if (!rows[0]) throw new AppError('Scheduled reminder not found or already dispatched.', 404, 'REMINDER_NOT_FOUND');
    res.json({ success: true, data: rows[0] });
  })
);

// List all notifications & inspect attempts / retry
router.get(
  '/',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (req, res) => {
    const data = await service.listNotifications(req.query);
    res.json({ success: true, data, count: data.length });
  })
);

router.get(
  '/:id/attempts',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT * FROM notifications.delivery_attempts WHERE notification_id = $1 ORDER BY attempt_number ASC`,
      [req.params.id]
    );
    res.json({ success: true, data: rows });
  })
);

router.post(
  '/:id/retry',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  asyncHandler(async (req, res) => {
    const data = await service.retryNotification(req.params.id);
    res.json({ success: true, data });
  })
);

export default router;
