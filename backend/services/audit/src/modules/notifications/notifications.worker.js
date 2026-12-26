import { env } from '../../config/env.js';
import { pool } from '../../config/db.js';
import { logger } from '../../utils/logger.js';
import { computeRetryDelaySeconds } from './notifications.templates.js';

export { computeRetryDelaySeconds };

/**
 * Pluggable delivery adapter (logs in development; swap with Twilio/SES/WhatsApp Cloud API in prod).
 */
async function deliverNotification(row) {
  logger.info('Delivering notification (adapter)', {
    id: row.id,
    channel: row.channel,
    recipient: row.recipient_contact,
    template: row.template_code,
  });
  // Simulate delivery failure only when explicitly tagged for retry testing
  if (row.payload?.simulateFailure && row.attempts < 2) {
    throw new Error('Simulated transient provider timeout');
  }
  return { providerMessageId: `mock-${row.channel.toLowerCase()}-${Date.now()}` };
}

class NotificationWorker {
  constructor() {
    this.timer = null;
    this.isProcessing = false;
  }

  start() {
    if (!env.notificationWorkerEnabled || this.timer) return;
    this.timer = setInterval(() => {
      this.processDueBatch().catch((err) => {
        logger.warn('Notification worker tick error', { error: err.message });
      });
    }, env.notificationPollIntervalMs);
    this.timer.unref?.();
    logger.info('Async notification worker started.', { pollMs: env.notificationPollIntervalMs });
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processDueBatch(limit = 20) {
    if (this.isProcessing) return 0;
    this.isProcessing = true;
    let processed = 0;

    try {
      const { rows } = await pool.query(
        `
        SELECT * FROM audit.notification_queue
        WHERE status IN ('PENDING', 'RETRYING')
          AND next_retry_at <= NOW()
          AND attempts < max_attempts
        ORDER BY next_retry_at ASC
        LIMIT $1
        `,
        [limit]
      );

      for (const row of rows) {
        processed += 1;
        const nextAttempt = row.attempts + 1;
        try {
          await deliverNotification(row);
          await pool.query(
            `
            UPDATE audit.notification_queue
            SET status = 'SENT',
                attempts = $2,
                sent_at = NOW(),
                last_error = NULL
            WHERE id = $1
            `,
            [row.id, nextAttempt]
          );
        } catch (err) {
          const exhausted = nextAttempt >= row.max_attempts;
          const delaySec = computeRetryDelaySeconds(nextAttempt);
          await pool.query(
            `
            UPDATE audit.notification_queue
            SET status = $2,
                attempts = $3,
                last_error = $4,
                next_retry_at = NOW() + ($5 || ' seconds')::interval
            WHERE id = $1
            `,
            [row.id, exhausted ? 'FAILED' : 'RETRYING', nextAttempt, err.message, delaySec]
          );
        }
      }
      return processed;
    } finally {
      this.isProcessing = false;
    }
  }
}

export const notificationWorker = new NotificationWorker();
