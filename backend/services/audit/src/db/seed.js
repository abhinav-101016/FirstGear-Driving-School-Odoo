import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool, withTransaction } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { addDays, todayInIst } from '../modules/analytics/analytics.metrics.js';

const __filename = fileURLToPath(import.meta.url);

export async function runSeed() {
  const today = todayInIst();

  await withTransaction(async (client) => {
    const { rows: existingMetrics } = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM audit.daily_metrics'
    );
    if (existingMetrics[0].cnt === 0) {
      // Seed 30 days of realistic FirstGear Pune operational metrics (~120 learners/month)
      for (let i = 29; i >= 0; i -= 1) {
        const d = addDays(today, -i);
        const enquiries = 5 + (i % 4); // ~180 enquiries/mo
        const conversions = 3 + (i % 3); // ~120 enrollments/mo
        const rev2w = (i % 2 === 0 ? 1 : 2) * 3500;
        const revCar = 7500;
        const revCarLic = (i % 2 === 0 ? 2 : 1) * 10500;
        const revRef = (i % 3 === 0 ? 2 : 1) * 700;
        const revExtra = (i % 2 === 0 ? 2 : 3) * 450;
        const totalRev = rev2w + revCar + revCarLic + revRef + revExtra;
        const govtFees = (i % 2 === 0 ? 2 : 1) * 1200;
        const vehCost = 3800 + (i % 5) * 750;
        const netProfit = totalRev - vehCost;
        const breakdowns = i === 3 || i === 12 || i === 24 ? 1 : 0;
        const testsTaken = i % 2 === 0 ? 4 : 3;
        const passedFirst = i % 2 === 0 ? 3 : 2;
        const pendingDues = 48500 - (29 - i) * 450;

        await client.query(
          `
          INSERT INTO audit.daily_metrics (
            metric_date, total_enquiries, converted_enrollments,
            revenue_two_wheeler_inr, revenue_car_learner_inr, revenue_car_plus_licence_inr,
            revenue_refresher_inr, revenue_extra_lessons_inr,
            total_revenue_inr, total_govt_fees_inr, pending_dues_inr,
            total_vehicle_cost_inr, net_profit_inr,
            lessons_completed, lessons_late_cancelled, breakdowns_count,
            rto_tests_taken, rto_tests_passed_first_try
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
          ON CONFLICT (metric_date) DO NOTHING
          `,
          [
            d, enquiries, conversions,
            rev2w, revCar, revCarLic, revRef, revExtra,
            totalRev, govtFees, Math.max(15000, pendingDues),
            vehCost, netProfit,
            24 + (i % 6), i % 4 === 0 ? 2 : 1, breakdowns,
            testsTaken, passedFirst,
          ]
        );
      }

      // Seed per-vehicle running cost rollups (CAR-07 repeat-breakdown highlight!)
      const vehicleRollups = [
        { date: addDays(today, -2), id: 'CAR-07', label: 'Car 7 (Swift Dual-Control)', fuel: 3400, maint: 4200, fine: 1000, brk: 2 },
        { date: addDays(today, -12), id: 'CAR-07', label: 'Car 7 (Swift Dual-Control)', fuel: 3200, maint: 2400, fine: 0, brk: 1 },
        { date: addDays(today, -3), id: 'CAR-02', label: 'Car 2 (Alto Dual-Control)', fuel: 2940, maint: 0, fine: 0, brk: 0 },
        { date: addDays(today, -5), id: 'CAR-03', label: 'Car 3 (Swift Dual-Control)', fuel: 3100, maint: 4200, fine: 0, brk: 0 },
        { date: addDays(today, -1), id: 'CAR-12', label: 'Car 12 (i20 Auto)', fuel: 2800, maint: 6500, fine: 0, brk: 2 },
        { date: addDays(today, -4), id: 'SCT-01', label: 'Scooter 1 (Activa 6G)', fuel: 480, maint: 350, fine: 0, brk: 0 },
      ];
      for (const v of vehicleRollups) {
        await client.query(
          `
          INSERT INTO audit.vehicle_metric_rollups (
            metric_date, vehicle_id, vehicle_label, fuel_cost_inr, maintenance_cost_inr, fine_cost_inr, total_cost_inr, breakdown_count
          )
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (metric_date, vehicle_id) DO NOTHING
          `,
          [v.date, v.id, v.label, v.fuel, v.maint, v.fine, v.fuel + v.maint + v.fine, v.brk]
        );
      }
    }

    // Seed sample immutable audit log records
    const sampleAudits = [
      {
        eventId: 'seed-evt-001',
        type: 'staff.created',
        source: 'auth-service',
        aggType: 'user',
        aggId: 'OFF-01',
        actorId: 'ADM-01',
        actorRole: 'ADMIN',
        payload: { role: 'OFFICE_STAFF', name: 'Office Desk' },
      },
      {
        eventId: 'seed-evt-002',
        type: 'instructor.passed',
        source: 'onboarding-service',
        aggType: 'instructor',
        aggId: 'INST-02',
        actorId: 'FLD-01',
        actorRole: 'FIELD_STAFF',
        payload: { instructorName: 'Sneha Deshmukh', score: 92 },
      },
      {
        eventId: 'seed-evt-003',
        type: 'billing.payment.recorded',
        source: 'billing-service',
        aggType: 'payment',
        aggId: 'PAY-1001',
        actorId: 'OFF-01',
        actorRole: 'OFFICE_STAFF',
        payload: { learnerId: 'LRN-1001', courseType: 'CAR_PLUS_LICENCE', schoolFeeInr: 5250, govtFeeInr: 1200, method: 'UPI' },
      },
      {
        eventId: 'seed-evt-004',
        type: 'fleet.vehicle.breakdown',
        source: 'fleet-service',
        aggType: 'vehicle',
        aggId: 'CAR-07',
        actorId: 'INST-01',
        actorRole: 'INSTRUCTOR',
        payload: { vehicleId: 'CAR-07', reason: "Won't start at learner gate", breakdownCount: 3 },
      },
    ];

    for (const a of sampleAudits) {
      await client.query(
        `
        INSERT INTO audit.audit_logs (
          event_id, event_type, source_service, aggregate_type, aggregate_id, actor_id, actor_role, payload
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)
        ON CONFLICT (event_id) DO NOTHING
        `,
        [a.eventId, a.type, a.source, a.aggType, a.aggId, a.actorId, a.actorRole, JSON.stringify(a.payload)]
      );
      await client.query(
        `INSERT INTO audit.processed_events (event_id, event_type) VALUES ($1,$2) ON CONFLICT (event_id) DO NOTHING`,
        [a.eventId, a.type]
      );
    }

    // Seed notification queue samples
    const { rows: nCount } = await client.query('SELECT COUNT(*)::int AS cnt FROM audit.notification_queue');
    if (nCount[0].cnt === 0) {
      await client.query(`
        INSERT INTO audit.notification_queue (channel, recipient_id, recipient_contact, template_code, subject, body, status, attempts, sent_at)
        VALUES
          ('WHATSAPP', 'LRN-1001', '+919822099001', 'DAY_BEFORE_REMINDER', 'Lesson tomorrow at 6:15 AM', 'Reminder: Car lesson tomorrow 06:15 AM with Rajesh Kulkarni (Car 7).', 'SENT', 1, NOW() - INTERVAL '2 hours'),
          ('SMS', 'INST-02', '+919822010002', 'INSTRUCTOR_CREDENTIALS', 'Welcome to FirstGear', 'Congrats Sneha Deshmukh! Login ID INST-02 is active.', 'SENT', 1, NOW() - INTERVAL '1 day'),
          ('WHATSAPP', 'LRN-1002', '+919822099002', 'RTO_LL_EXPIRY_ALERT', 'LL expiring soon', 'Your Learner Licence expires in 20 days. Please schedule your RTO driving test.', 'PENDING', 0, NULL)
      `);
    }

    logger.info('Seeded 30 days of executive analytics, vehicle rollups, immutable audit logs & notifications.');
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
      logger.error('Audit seed failed', { error: err.message });
      await pool.end();
      process.exit(1);
    });
}
