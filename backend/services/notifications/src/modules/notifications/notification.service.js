import { env } from '../../config/env.js';
import { pool, withTransaction } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import {
  DEFAULT_TEMPLATES,
  isChannelAllowed,
  mapDomainEventToNotifications,
  renderTemplate,
} from '../templates/template.engine.js';
import { deliveryWorker } from '../../workers/deliveryWorker.js';

async function fetchTemplate(templateCode, client) {
  if (!templateCode) return null;
  const { rows } = await client.query(
    `SELECT * FROM notifications.notification_templates WHERE template_code = $1 AND is_active = TRUE`,
    [templateCode]
  );
  if (rows[0]) return rows[0];
  // Graceful fallback to built-in DEFAULT_TEMPLATES if DB table is not seeded yet
  const fallback = DEFAULT_TEMPLATES.find((t) => t.templateCode === templateCode);
  return fallback
    ? { subject: fallback.subject, body_template: fallback.bodyTemplate }
    : null;
}

async function fetchPreferences(recipientId, client) {
  if (!recipientId) return null;
  const { rows } = await client.query(
    `SELECT * FROM notifications.notification_preferences WHERE recipient_id = $1`,
    [recipientId]
  );
  return rows[0] || null;
}

/**
 * Enqueue a single notification (honors DB templates, user channel preferences, and idempotency_key).
 */
export async function sendNotification(input, clientOverride = null) {
  const execute = async (client) => {
    const prefs = await fetchPreferences(input.recipientId, client);
    if (!isChannelAllowed(input.channel, prefs)) {
      return { skipped: true, reason: `Recipient opted out of ${input.channel}` };
    }

    let subject = input.subject || null;
    let body = input.body || '';
    if (input.templateCode) {
      const tpl = await fetchTemplate(input.templateCode, client);
      if (tpl) {
        subject = subject || renderTemplate(tpl.subject, input.variables || {});
        body = body || renderTemplate(tpl.body_template, input.variables || {});
      }
    }
    if (!body) {
      throw new AppError('Notification body is required (or provide a valid templateCode).', 400, 'EMPTY_BODY');
    }

    const { rows } = await client.query(
      `
      INSERT INTO notifications.notifications (
        event_id, idempotency_key, channel, priority, recipient_id, recipient_role,
        recipient_contact, template_code, subject, body, payload, max_attempts
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12)
      ON CONFLICT (idempotency_key) DO NOTHING
      RETURNING *
      `,
      [
        input.eventId || null,
        input.idempotencyKey || null,
        input.channel,
        input.priority || 'NORMAL',
        input.recipientId || null,
        input.recipientRole || null,
        input.recipientContact,
        input.templateCode || null,
        subject,
        body,
        JSON.stringify(input.payload || {}),
        input.maxAttempts || env.defaultMaxAttempts,
      ]
    );

    if (!rows[0]) {
      return { duplicate: true, idempotencyKey: input.idempotencyKey };
    }

    return { skipped: false, duplicate: false, notification: rows[0] };
  };

  const result = clientOverride ? await execute(clientOverride) : await withTransaction(execute);

  // Best-effort instant delivery attempt for IN_APP or immediate sends when requested
  if (result.notification && input.deliverNow) {
    await deliveryWorker.processDueBatch(10);
    const { rows } = await pool.query(`SELECT * FROM notifications.notifications WHERE id = $1`, [
      result.notification.id,
    ]);
    if (rows[0]) result.notification = rows[0];
  }

  return result;
}

/**
 * Idempotent domain event ingestion: renders templates & queues reminders.
 */
export async function ingestDomainEvent(event) {
  const eventId = event.eventId || `${event.eventType}-${Date.now()}`;
  const { jobs, reminders } = mapDomainEventToNotifications(event);

  return withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `INSERT INTO notifications.processed_events (event_id, event_type) VALUES ($1,$2) ON CONFLICT (event_id) DO NOTHING`,
      [eventId, event.eventType]
    );
    if (rowCount === 0) {
      return { duplicate: true, eventId, queued: 0, remindersScheduled: 0 };
    }

    let queued = 0;
    for (let i = 0; i < jobs.length; i += 1) {
      const job = jobs[i];
      const res = await sendNotification(
        {
          ...job,
          eventId,
          idempotencyKey: `${eventId}-job-${i}`,
          payload: event.payload || {},
        },
        client
      );
      if (res.notification) queued += 1;
    }

    let remindersScheduled = 0;
    for (const r of reminders) {
      await client.query(
        `
        INSERT INTO notifications.scheduled_reminders (
          reminder_type, reference_id, recipient_id, recipient_contact,
          channel, template_code, subject, body, payload, send_at
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)
        `,
        [
          r.reminderType,
          r.referenceId || null,
          r.recipientId || null,
          r.recipientContact,
          r.channel,
          r.templateCode || null,
          r.subject || null,
          r.body,
          JSON.stringify(r.payload || {}),
          r.sendAt,
        ]
      );
      remindersScheduled += 1;
    }

    return { duplicate: false, eventId, queued, remindersScheduled };
  });
}

export async function listNotifications(filters = {}) {
  const params = [];
  const where = [];
  if (filters.channel) {
    params.push(filters.channel);
    where.push(`channel = $${params.length}`);
  }
  if (filters.status) {
    params.push(filters.status);
    where.push(`status = $${params.length}`);
  }
  if (filters.recipientId) {
    params.push(filters.recipientId);
    where.push(`recipient_id = $${params.length}`);
  }
  if (filters.templateCode) {
    params.push(filters.templateCode);
    where.push(`template_code = $${params.length}`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  params.push(Math.min(200, Math.max(1, Number(filters.limit || 50))));
  const { rows } = await pool.query(
    `SELECT * FROM notifications.notifications ${whereSql} ORDER BY created_at DESC LIMIT $${params.length}`,
    params
  );
  return rows;
}

export async function getUserInbox(userId) {
  const { rows } = await pool.query(
    `
    SELECT * FROM notifications.notifications
    WHERE recipient_id = $1 AND channel = 'IN_APP'
    ORDER BY created_at DESC
    LIMIT 50
    `,
    [userId]
  );
  const unreadCount = rows.filter((r) => r.status !== 'READ').length;
  return { unreadCount, items: rows };
}

export async function markAsRead(notificationId, user) {
  const { rows } = await pool.query(
    `
    UPDATE notifications.notifications
    SET status = 'READ', read_at = NOW()
    WHERE id = $1 AND (recipient_id = $2 OR $3 = 'ADMIN')
    RETURNING *
    `,
    [notificationId, user.userId, user.role]
  );
  if (!rows[0]) throw new AppError('Notification not found or unauthorized.', 404, 'NOTIFICATION_NOT_FOUND');
  return rows[0];
}

export async function retryNotification(notificationId) {
  const { rows } = await pool.query(
    `
    UPDATE notifications.notifications
    SET status = 'RETRYING',
        next_retry_at = NOW(),
        attempts = CASE WHEN status = 'DEAD_LETTER' THEN 0 ELSE attempts END,
        last_error = NULL
    WHERE id = $1 AND status IN ('PENDING', 'RETRYING', 'FAILED', 'DEAD_LETTER')
    RETURNING *
    `,
    [notificationId]
  );
  if (!rows[0]) throw new AppError('Notification not found or already sent.', 404, 'NOTIFICATION_NOT_FOUND');
  await deliveryWorker.processDueBatch(10);
  const { rows: refreshed } = await pool.query(`SELECT * FROM notifications.notifications WHERE id = $1`, [notificationId]);
  return refreshed[0];
}

export async function getNotificationStats() {
  const [byStatus, byChannel] = await Promise.all([
    pool.query(`SELECT status, COUNT(*)::int AS count FROM notifications.notifications GROUP BY status`),
    pool.query(`SELECT channel, COUNT(*)::int AS count FROM notifications.notifications GROUP BY channel`),
  ]);
  const statusMap = Object.fromEntries(byStatus.rows.map((r) => [r.status, r.count]));
  const channelMap = Object.fromEntries(byChannel.rows.map((r) => [r.channel, r.count]));
  const total = Object.values(statusMap).reduce((a, b) => a + b, 0);
  return {
    total,
    byStatus: statusMap,
    byChannel: channelMap,
  };
}
