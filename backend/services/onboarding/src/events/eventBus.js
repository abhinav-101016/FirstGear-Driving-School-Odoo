import crypto from 'node:crypto';
import { query } from '../config/db.js';
import { publishToRedis } from '../config/redis.js';

/**
 * Records a domain event inside the transactional outbox table.
 * Must be called inside the same DB transaction as the state change so events
 * are never lost even when Redis or downstream microservices are down.
 */
export async function enqueueOutboxEvent(client, { eventType, aggregateType, aggregateId, payload }) {
  const enrichedPayload = {
    eventId: crypto.randomUUID(),
    eventType,
    source: 'onboarding-service',
    occurredAt: new Date().toISOString(),
    data: payload,
  };

  const result = await client.query(
    `INSERT INTO outbox_events (event_type, aggregate_type, aggregate_id, payload, status)
     VALUES ($1, $2, $3, $4::jsonb, 'PENDING')
     RETURNING id, event_type, aggregate_type, aggregate_id, payload, status, created_at`,
    [eventType, aggregateType, aggregateId, JSON.stringify(enrichedPayload)]
  );

  return result.rows[0];
}

/**
 * Best-effort async publish after DB transaction commits.
 * Failures never roll back or break the HTTP response (graceful degradation).
 */
export async function dispatchOutboxEvent(outboxRow) {
  if (!outboxRow) return false;
  try {
    const published = await publishToRedis(outboxRow.event_type, outboxRow.payload);
    if (published) {
      await query(
        `UPDATE outbox_events
         SET status = 'PUBLISHED', published_at = NOW()
         WHERE id = $1`,
        [outboxRow.id]
      );
      return true;
    }
    return false;
  } catch (err) {
    await query(
      `UPDATE outbox_events
       SET retry_count = retry_count + 1, last_error = $2
       WHERE id = $1`,
      [outboxRow.id, err.message]
    ).catch(() => {});
    return false;
  }
}

export async function flushPendingOutbox(limit = 25) {
  try {
    const { rows } = await query(
      `SELECT id, event_type, payload
       FROM outbox_events
       WHERE status = 'PENDING'
       ORDER BY created_at ASC
       LIMIT $1`,
      [limit]
    );
    let publishedCount = 0;
    for (const row of rows) {
      if (await dispatchOutboxEvent(row)) publishedCount += 1;
    }
    return { scanned: rows.length, published: publishedCount };
  } catch {
    return { scanned: 0, published: 0 };
  }
}
