import { env } from '../config/env.js';
import { pool, withTransaction } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { getProviderForChannel } from '../providers/index.js';
import { computeBackoffSeconds } from '../modules/templates/template.engine.js';

class DeliveryWorker {
  constructor() {
    this.timer = null;
    this.running = false;
  }

  start() {
    if (!env.deliveryWorkerEnabled || this.timer) return;
    this.timer = setInterval(() => {
      this.processDueBatch().catch((err) => {
        logger.warn('Delivery worker tick error', { error: err.message });
      });
    }, env.deliveryPollIntervalMs);
    this.timer.unref?.();
    logger.info('Notification delivery worker started.', { pollMs: env.deliveryPollIntervalMs });
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /**
   * Claim due notifications safely with FOR UPDATE SKIP LOCKED (multi-instance safe).
   */
  async processDueBatch(limit = 20) {
    if (this.running) return 0;
    this.running = true;
    let processed = 0;

    try {
      const claimed = await withTransaction(async (client) => {
        const { rows } = await client.query(
          `
          WITH due AS (
            SELECT id FROM notifications.notifications
            WHERE status IN ('PENDING', 'RETRYING')
              AND next_retry_at <= NOW()
              AND attempts < max_attempts
            ORDER BY CASE priority WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END, next_retry_at ASC
            LIMIT $1
            FOR UPDATE SKIP LOCKED
          )
          UPDATE notifications.notifications n
          SET status = 'PROCESSING'
          FROM due
          WHERE n.id = due.id
          RETURNING n.*
          `,
          [limit]
        );
        return rows;
      });

      for (const notif of claimed) {
        processed += 1;
        const provider = getProviderForChannel(notif.channel);
        const attemptNumber = notif.attempts + 1;
        const started = Date.now();

        try {
          const result = await provider.send(notif);
          const latencyMs = Date.now() - started;

          await withTransaction(async (client) => {
            await client.query(
              `
              UPDATE notifications.notifications
              SET status = 'SENT',
                  attempts = $2,
                  provider_name = $3,
                  provider_message_id = $4,
                  sent_at = NOW(),
                  last_error = NULL
              WHERE id = $1
              `,
              [notif.id, attemptNumber, provider.name, result.providerMessageId]
            );
            await client.query(
              `
              INSERT INTO notifications.delivery_attempts (
                notification_id, attempt_number, channel, provider_name, status, provider_response, latency_ms
              )
              VALUES ($1,$2,$3,$4,'SUCCESS',$5::jsonb,$6)
              `,
              [notif.id, attemptNumber, notif.channel, provider.name, JSON.stringify(result.raw || {}), latencyMs]
            );
          });
        } catch (err) {
          const latencyMs = Date.now() - started;
          const exhausted = attemptNumber >= notif.max_attempts;
          const nextStatus = exhausted ? 'DEAD_LETTER' : 'RETRYING';
          const delaySec = computeBackoffSeconds(attemptNumber);

          await withTransaction(async (client) => {
            await client.query(
              `
              UPDATE notifications.notifications
              SET status = $2,
                  attempts = $3,
                  provider_name = $4,
                  last_error = $5,
                  next_retry_at = NOW() + ($6 || ' seconds')::interval
              WHERE id = $1
              `,
              [notif.id, nextStatus, attemptNumber, provider.name, err.message, delaySec]
            );
            await client.query(
              `
              INSERT INTO notifications.delivery_attempts (
                notification_id, attempt_number, channel, provider_name, status, error_message, latency_ms
              )
              VALUES ($1,$2,$3,$4,'FAILURE',$5,$6)
              `,
              [notif.id, attemptNumber, notif.channel, provider.name, err.message, latencyMs]
            );
          });
        }
      }

      return processed;
    } finally {
      this.running = false;
    }
  }
}

export const deliveryWorker = new DeliveryWorker();
