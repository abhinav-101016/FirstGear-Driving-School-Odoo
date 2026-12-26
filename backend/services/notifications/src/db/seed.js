import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { DEFAULT_TEMPLATES } from '../modules/templates/template.engine.js';

const __filename = fileURLToPath(import.meta.url);

export async function runSeed() {
  await withTransaction(async (client) => {
    for (const t of DEFAULT_TEMPLATES) {
      await client.query(
        `
        INSERT INTO notifications.notification_templates (template_code, channel, subject, body_template, variables, is_active)
        VALUES ($1,$2,$3,$4,$5::text[],TRUE)
        ON CONFLICT (template_code) DO NOTHING
        `,
        [t.templateCode, t.channel, t.subject, t.bodyTemplate, t.variables]
      );
    }

    const { rows: nCount } = await client.query('SELECT COUNT(*)::int AS cnt FROM notifications.notifications');
    if (nCount[0].cnt === 0) {
      await client.query(`
        INSERT INTO notifications.notifications (
          idempotency_key, channel, priority, recipient_id, recipient_role,
          recipient_contact, template_code, subject, body, status, attempts, provider_name, sent_at
        )
        VALUES
          ('seed-n-1', 'WHATSAPP', 'HIGH', 'LRN-1001', 'LEARNER', '+919822099001', 'LESSON_DISRUPTION_ALERT', 'Lesson update', 'FirstGear alert: Car 7 broke down before your 06:15 lesson. Office is assigning a replacement.', 'SENT', 1, 'mock-whatsapp', NOW() - INTERVAL '1 hour'),
          ('seed-n-2', 'SMS', 'NORMAL', 'INST-02', 'INSTRUCTOR', '+919822010002', 'INSTRUCTOR_CREDENTIALS', 'Welcome to FirstGear', 'Congrats Sneha Deshmukh! Your FirstGear login ID is INST-02.', 'SENT', 1, 'mock-sms', NOW() - INTERVAL '1 day'),
          ('seed-n-3', 'IN_APP', 'HIGH', 'ADM-01', 'ADMIN', 'ADM-01', 'VEHICLE_BREAKDOWN_OPS', 'Vehicle Breakdown Alert', 'Vehicle CAR-07 broke down: starter motor relay failed (3rd breakdown this month).', 'SENT', 1, 'postgres-in-app', NOW() - INTERVAL '30 minutes'),
          ('seed-n-4', 'EMAIL', 'NORMAL', 'PAR-01', 'PARENT', 'rohan.mehta@example.com', 'PAYMENT_RECEIPT', 'GST Receipt', 'We received INR 5250 (school fee) + INR 1200 (govt RTO fee) via UPI.', 'RETRYING', 2, 'mock-email', NULL)
      `);
    }

    const { rows: rCount } = await client.query('SELECT COUNT(*)::int AS cnt FROM notifications.scheduled_reminders');
    if (rCount[0].cnt === 0) {
      await client.query(`
        INSERT INTO notifications.scheduled_reminders (
          reminder_type, reference_id, recipient_id, recipient_contact,
          channel, template_code, subject, body, send_at
        )
        VALUES
          ('LESSON_DAY_BEFORE', 'LRN-1002', 'LRN-1002', '+919822099002', 'WHATSAPP', 'DAY_BEFORE_LESSON_REMINDER', 'Tomorrow lesson reminder', 'Reminder: Your Car Learner lesson is tomorrow at 07:00 AM with Sneha Deshmukh.', NOW() + INTERVAL '6 hours'),
          ('RTO_LL_EXPIRY', 'LRN-1002', 'LRN-1002', '+919822099002', 'SMS', NULL, 'LL expiring soon', 'Your Learner Licence expires in 20 days. Call FirstGear office to book your RTO test!', NOW() + INTERVAL '1 day'),
          ('INSURANCE_EXPIRY', 'SCT-02', 'ADM-01', 'ops-desk@firstgear.pune', 'EMAIL', NULL, 'Scooter 2 insurance expiring', 'MH-12-FG-2002 insurance policy expires next week. Please renew immediately.', NOW() + INTERVAL '2 hours')
      `);
    }

    logger.info('Seeded 10 notification templates, 4 notifications & 3 scheduled reminders.');
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  runSeed()
    .then(async () => {
      await pool.end();
      process.exit(0);
    })
    .catch(async (err) => {
      logger.error('Notification seed failed', { error: err.message });
      await pool.end();
      process.exit(1);
    });
}
