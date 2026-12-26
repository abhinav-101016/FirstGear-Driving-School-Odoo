import { env } from '../config/env.js';
import { withTransaction } from '../config/db.js';
import { logger } from '../utils/logger.js';

class ReminderWorker {
  constructor() {
    this.timer = null;
    this.running = false;
  }

  start() {
    if (!env.deliveryWorkerEnabled || this.timer) return;
    this.timer = setInterval(() => {
      this.dispatchDueReminders().catch((err) => {
        logger.warn('Reminder worker tick error', { error: err.message });
      });
    }, env.reminderPollIntervalMs);
    this.timer.unref?.();
    logger.info('Scheduled reminder worker started.', { pollMs: env.reminderPollIntervalMs });
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async dispatchDueReminders(limit = 25) {
    if (this.running) return 0;
    this.running = true;
    try {
      return await withTransaction(async (client) => {
        const { rows: due } = await client.query(
          `
          SELECT * FROM notifications.scheduled_reminders
          WHERE status = 'SCHEDULED' AND send_at <= NOW()
          ORDER BY send_at ASC
          LIMIT $1
          FOR UPDATE SKIP LOCKED
          `,
          [limit]
        );

        for (const r of due) {
          await client.query(
            `
            INSERT INTO notifications.notifications (
              idempotency_key, channel, priority, recipient_id, recipient_contact,
              template_code, subject, body, payload, max_attempts
            )
            VALUES ($1,$2,'NORMAL',$3,$4,$5,$6,$7,$8::jsonb,$9)
            ON CONFLICT (idempotency_key) DO NOTHING
            `,
            [
              `reminder-${r.id}`,
              r.channel,
              r.recipient_id,
              r.recipient_contact,
              r.template_code,
              r.subject,
              r.body,
              JSON.stringify(r.payload || {}),
              env.defaultMaxAttempts,
            ]
          );
          await client.query(
            `UPDATE notifications.scheduled_reminders SET status = 'DISPATCHED', dispatched_at = NOW() WHERE id = $1`,
            [r.id]
          );
        }
        return due.length;
      });
    } finally {
      this.running = false;
    }
  }
}

export const reminderWorker = new ReminderWorker();
