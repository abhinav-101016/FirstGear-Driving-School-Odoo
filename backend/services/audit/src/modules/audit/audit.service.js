import { pool, withTransaction } from '../../config/db.js';
import { env } from '../../config/env.js';
import { todayInIst } from '../analytics/analytics.metrics.js';
import { buildNotificationsForEvent } from '../notifications/notifications.templates.js';

/**
 * Helper to ensure a row exists in audit.daily_metrics for metricDate.
 */
async function ensureDailyMetricRow(client, metricDate) {
  await client.query(
    `INSERT INTO audit.daily_metrics (metric_date) VALUES ($1) ON CONFLICT (metric_date) DO NOTHING`,
    [metricDate]
  );
}

/**
 * Apply event projection to audit.daily_metrics & audit.vehicle_metric_rollups.
 */
async function projectEventToMetrics(client, event, metricDate) {
  const { eventType, payload = {} } = event;
  await ensureDailyMetricRow(client, metricDate);

  switch (eventType) {
    case 'onboarding.lead.created':
      await client.query(
        `UPDATE audit.daily_metrics SET total_enquiries = total_enquiries + 1 WHERE metric_date = $1`,
        [metricDate]
      );
      break;

    case 'onboarding.lead.converted':
    case 'scheduling.enrollment.created':
      await client.query(
        `UPDATE audit.daily_metrics SET converted_enrollments = converted_enrollments + 1 WHERE metric_date = $1`,
        [metricDate]
      );
      break;

    case 'scheduling.slot.completed':
      await client.query(
        `UPDATE audit.daily_metrics SET lessons_completed = lessons_completed + 1 WHERE metric_date = $1`,
        [metricDate]
      );
      break;

    case 'scheduling.slot.cancelled':
      if (payload.isLateCancel) {
        await client.query(
          `UPDATE audit.daily_metrics SET lessons_late_cancelled = lessons_late_cancelled + 1 WHERE metric_date = $1`,
          [metricDate]
        );
      }
      break;

    case 'billing.payment.recorded':
    case 'PAYMENT_RECORDED': {
      const amount = Number(
        payload.schoolFeeInr ?? payload.amountInr ?? (payload.amountPaise ? payload.amountPaise / 100 : 0)
      );
      const govtFee = Number(payload.govtFeeInr ?? 0);
      const courseMap = {
        TWO_WHEELER: 'revenue_two_wheeler_inr',
        CAR_LEARNER: 'revenue_car_learner_inr',
        CAR_PLUS_LICENCE: 'revenue_car_plus_licence_inr',
        REFRESHER: 'revenue_refresher_inr',
        EXTRA: 'revenue_extra_lessons_inr',
        EXTRA_LESSONS: 'revenue_extra_lessons_inr',
      };
      const col = courseMap[payload.courseType || payload.feeType];
      if (col) {
        await client.query(
          `
          UPDATE audit.daily_metrics
          SET ${col} = ${col} + $2,
              total_revenue_inr = total_revenue_inr + $2,
              total_govt_fees_inr = total_govt_fees_inr + $3,
              net_profit_inr = (total_revenue_inr + $2) - total_vehicle_cost_inr,
              pending_dues_inr = COALESCE($4, pending_dues_inr)
          WHERE metric_date = $1
          `,
          [metricDate, amount, govtFee, payload.pendingDuesSnapshotInr ?? null]
        );
      } else {
        await client.query(
          `
          UPDATE audit.daily_metrics
          SET total_revenue_inr = total_revenue_inr + $2,
              total_govt_fees_inr = total_govt_fees_inr + $3,
              net_profit_inr = (total_revenue_inr + $2) - total_vehicle_cost_inr
          WHERE metric_date = $1
          `,
          [metricDate, amount, govtFee]
        );
      }
      break;
    }

    case 'fleet.vehicle.log_added': {
      const cost = Number(payload.costInr || 0);
      const logType = payload.logType;
      const fuel = logType === 'FUEL' ? cost : 0;
      const maint = ['SERVICE', 'REPAIR', 'BREAKDOWN', 'INSURANCE'].includes(logType) ? cost : 0;
      const fine = logType === 'FINE' ? cost : 0;

      await client.query(
        `
        UPDATE audit.daily_metrics
        SET total_vehicle_cost_inr = total_vehicle_cost_inr + $2,
            net_profit_inr = total_revenue_inr - (total_vehicle_cost_inr + $2)
        WHERE metric_date = $1
        `,
        [metricDate, cost]
      );

      if (payload.vehicleId) {
        await client.query(
          `
          INSERT INTO audit.vehicle_metric_rollups (
            metric_date, vehicle_id, vehicle_label, fuel_cost_inr, maintenance_cost_inr, fine_cost_inr, total_cost_inr
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT (metric_date, vehicle_id) DO UPDATE SET
            fuel_cost_inr = audit.vehicle_metric_rollups.fuel_cost_inr + EXCLUDED.fuel_cost_inr,
            maintenance_cost_inr = audit.vehicle_metric_rollups.maintenance_cost_inr + EXCLUDED.maintenance_cost_inr,
            fine_cost_inr = audit.vehicle_metric_rollups.fine_cost_inr + EXCLUDED.fine_cost_inr,
            total_cost_inr = audit.vehicle_metric_rollups.total_cost_inr + EXCLUDED.total_cost_inr
          `,
          [metricDate, payload.vehicleId, payload.vehicleLabel || payload.vehicleId, fuel, maint, fine, cost]
        );
      }
      break;
    }

    case 'fleet.vehicle.breakdown':
      await client.query(
        `UPDATE audit.daily_metrics SET breakdowns_count = breakdowns_count + 1 WHERE metric_date = $1`,
        [metricDate]
      );
      if (payload.vehicleId) {
        await client.query(
          `
          INSERT INTO audit.vehicle_metric_rollups (metric_date, vehicle_id, vehicle_label, breakdown_count)
          VALUES ($1,$2,$3,1)
          ON CONFLICT (metric_date, vehicle_id) DO UPDATE SET
            breakdown_count = audit.vehicle_metric_rollups.breakdown_count + 1,
            vehicle_label = COALESCE(EXCLUDED.vehicle_label, audit.vehicle_metric_rollups.vehicle_label)
          `,
          [metricDate, payload.vehicleId, payload.label || payload.vehicleId]
        );
      }
      break;

    case 'rto.test_passed':
    case 'fleet.rto.test_passed': {
      const isFirstTry = Number(payload.attemptNumber || 1) === 1;
      await client.query(
        `
        UPDATE audit.daily_metrics
        SET rto_tests_taken = rto_tests_taken + 1,
            rto_tests_passed_first_try = rto_tests_passed_first_try + $2
        WHERE metric_date = $1
        `,
        [metricDate, isFirstTry ? 1 : 0]
      );
      break;
    }

    case 'rto.test_failed':
    case 'fleet.rto.test_failed':
      await client.query(
        `UPDATE audit.daily_metrics SET rto_tests_taken = rto_tests_taken + 1 WHERE metric_date = $1`,
        [metricDate]
      );
      break;

    case 'LOGIN_FAILED':
    case 'ACCOUNT_LOCKED':
    case 'auth.login.failed':
    case 'auth.account.locked':
      await client.query(
        `UPDATE audit.daily_metrics SET no_of_failed_logins = no_of_failed_logins + 1 WHERE metric_date = $1`,
        [metricDate]
      );
      break;

    default:
      break;
  }
}

/**
 * Idempotent domain event ingestion:
 *   1. Inserts immutable row into audit.audit_logs
 *   2. Updates analytics projections (daily_metrics & vehicle_metric_rollups)
 *   3. Enqueues templated async notifications into audit.notification_queue
 */
export async function ingestEvent(event) {
  const eventId = event.eventId || `${event.eventType}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const occurredAt = event.occurredAt || new Date().toISOString();
  const metricDate = todayInIst(new Date(occurredAt));

  return withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `INSERT INTO audit.processed_events (event_id, event_type) VALUES ($1, $2) ON CONFLICT (event_id) DO NOTHING`,
      [eventId, event.eventType]
    );
    if (rowCount === 0) {
      return { duplicate: true, eventId };
    }

    const { rows: auditRows } = await client.query(
      `
      INSERT INTO audit.audit_logs (
        event_id, event_type, source_service, aggregate_type, aggregate_id,
        actor_id, actor_role, payload, occurred_at
      )
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
      RETURNING *
      `,
      [
        eventId,
        event.eventType,
        event.source || 'unknown',
        event.aggregateType || null,
        event.aggregateId ? String(event.aggregateId) : null,
        event.actorId || null,
        event.actorRole || null,
        JSON.stringify(event.payload || {}),
        occurredAt,
      ]
    );

    await projectEventToMetrics(client, event, metricDate);

    const notifications = buildNotificationsForEvent(event);
    for (const n of notifications) {
      await client.query(
        `
        INSERT INTO audit.notification_queue (
          event_id, channel, recipient_id, recipient_contact, template_code,
          subject, body, payload, max_attempts
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
        `,
        [
          eventId,
          n.channel,
          n.recipientId,
          n.recipientContact,
          n.templateCode,
          n.subject,
          n.body,
          JSON.stringify(event.payload || {}),
          env.notificationMaxAttempts,
        ]
      );
    }

    return {
      duplicate: false,
      auditLog: auditRows[0],
      notificationsEnqueued: notifications.length,
    };
  });
}

/**
 * Filterable immutable audit log query.
 */
export async function queryAuditLogs(filters = {}) {
  const params = [];
  const where = [];

  if (filters.eventType) {
    params.push(filters.eventType);
    where.push(`event_type = $${params.length}`);
  }
  if (filters.sourceService) {
    params.push(filters.sourceService);
    where.push(`source_service = $${params.length}`);
  }
  if (filters.actorId) {
    params.push(filters.actorId);
    where.push(`actor_id = $${params.length}`);
  }
  if (filters.aggregateId) {
    params.push(filters.aggregateId);
    where.push(`aggregate_id = $${params.length}`);
  }
  if (filters.fromDate) {
    params.push(`${filters.fromDate}T00:00:00+05:30`);
    where.push(`occurred_at >= $${params.length}`);
  }
  if (filters.toDate) {
    params.push(`${filters.toDate}T23:59:59+05:30`);
    where.push(`occurred_at <= $${params.length}`);
  }
  if (filters.search) {
    params.push(`%${filters.search}%`);
    where.push(`(event_type ILIKE $${params.length} OR payload::text ILIKE $${params.length})`);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const limit = Math.min(200, Math.max(1, Number(filters.limit || 50)));
  const offset = Math.max(0, Number(filters.offset || 0));

  params.push(limit, offset);
  const { rows } = await pool.query(
    `
    SELECT * FROM audit.audit_logs
    ${whereSql}
    ORDER BY occurred_at DESC
    LIMIT $${params.length - 1} OFFSET $${params.length}
    `,
    params
  );

  return rows;
}
