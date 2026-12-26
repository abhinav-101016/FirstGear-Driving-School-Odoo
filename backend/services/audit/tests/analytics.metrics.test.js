import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDashboardSummary,
  dashboardToCsv,
  dashboardToPdfBuffer,
  resolveDateWindow,
} from '../src/modules/analytics/analytics.metrics.js';
import {
  buildNotificationsForEvent,
  computeRetryDelaySeconds,
} from '../src/modules/notifications/notifications.templates.js';

test('resolveDateWindow computes daily, weekly, and monthly IST windows', () => {
  const daily = resolveDateWindow('daily', '2026-12-26');
  assert.equal(daily.startDate, '2026-12-26');
  assert.equal(daily.endDate, '2026-12-26');

  const weekly = resolveDateWindow('weekly', '2026-12-26');
  assert.equal(weekly.startDate, '2026-12-20');
  assert.equal(weekly.days, 7);

  const monthly = resolveDateWindow('monthly', '2026-12-26');
  assert.equal(monthly.days, 30);
});

test('buildDashboardSummary computes profit, conversion %, pass rate %, latest dues & repeat breakdowns', () => {
  const summary = buildDashboardSummary({
    window: { range: 'weekly', days: 7, startDate: '2026-12-20', endDate: '2026-12-26' },
    dailyRows: [
      {
        metric_date: '2026-12-25',
        total_enquiries: 10,
        converted_enrollments: 6,
        revenue_two_wheeler_inr: 3500,
        revenue_car_learner_inr: 7500,
        revenue_car_plus_licence_inr: 10500,
        revenue_refresher_inr: 700,
        revenue_extra_lessons_inr: 900,
        total_revenue_inr: 23100,
        total_govt_fees_inr: 1200,
        pending_dues_inr: 40000,
        total_vehicle_cost_inr: 5100,
        lessons_completed: 20,
        lessons_late_cancelled: 1,
        breakdowns_count: 1,
        rto_tests_taken: 4,
        rto_tests_passed_first_try: 3,
      },
      {
        metric_date: '2026-12-26',
        total_enquiries: 10,
        converted_enrollments: 4,
        revenue_two_wheeler_inr: 0,
        revenue_car_learner_inr: 0,
        revenue_car_plus_licence_inr: 10500,
        revenue_refresher_inr: 0,
        revenue_extra_lessons_inr: 450,
        total_revenue_inr: 10950,
        total_govt_fees_inr: 1200,
        pending_dues_inr: 35000, // Latest snapshot
        total_vehicle_cost_inr: 2950,
        lessons_completed: 18,
        lessons_late_cancelled: 2,
        breakdowns_count: 1,
        rto_tests_taken: 4,
        rto_tests_passed_first_try: 3,
      },
    ],
    vehicleRows: [
      { vehicle_id: 'CAR-07', vehicle_label: 'Car 7', fuel_cost_inr: 2000, maintenance_cost_inr: 3000, fine_cost_inr: 500, total_cost_inr: 5500, breakdown_count: 2 },
      { vehicle_id: 'CAR-02', vehicle_label: 'Car 2', fuel_cost_inr: 2550, maintenance_cost_inr: 0, fine_cost_inr: 0, total_cost_inr: 2550, breakdown_count: 0 },
    ],
  });

  assert.equal(summary.kpis.totalRevenueInr, 34050);
  assert.equal(summary.kpis.totalVehicleCostInr, 8050);
  assert.equal(summary.kpis.netProfitInr, 26000);
  assert.equal(summary.kpis.pendingDuesInr, 35000); // Snapshot, NOT summed
  assert.equal(summary.kpis.conversionRatePercent, 50); // 10 / 20
  assert.equal(summary.kpis.firstTryPassRatePercent, 75); // 6 / 8
  assert.equal(summary.repeatBreakdownVehicles.length, 1);
  assert.equal(summary.repeatBreakdownVehicles[0].vehicleId, 'CAR-07');
});

test('dashboardToCsv and dashboardToPdfBuffer produce valid downloadable formats', () => {
  const summary = buildDashboardSummary({
    window: { range: 'daily', days: 1, startDate: '2026-12-26', endDate: '2026-12-26' },
    dailyRows: [
      {
        metric_date: '2026-12-26',
        total_enquiries: 5,
        converted_enrollments: 4,
        revenue_two_wheeler_inr: 3500,
        revenue_car_learner_inr: 0,
        revenue_car_plus_licence_inr: 10500,
        revenue_refresher_inr: 0,
        revenue_extra_lessons_inr: 450,
        total_revenue_inr: 14450,
        total_govt_fees_inr: 1200,
        pending_dues_inr: 20000,
        total_vehicle_cost_inr: 3000,
        lessons_completed: 22,
        lessons_late_cancelled: 1,
        breakdowns_count: 0,
        rto_tests_taken: 2,
        rto_tests_passed_first_try: 2,
      },
    ],
    vehicleRows: [],
  });

  const csv = dashboardToCsv(summary);
  assert.ok(csv.includes('Total Revenue (INR),14450'));
  assert.ok(csv.includes('CAR_PLUS_LICENCE,10500'));

  const pdf = dashboardToPdfBuffer(summary);
  assert.ok(Buffer.isBuffer(pdf));
  assert.equal(pdf.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  assert.ok(pdf.toString('utf8').includes('%%EOF'));
});

test('buildNotificationsForEvent maps domain events to notification templates', () => {
  const passNotifs = buildNotificationsForEvent({
    eventType: 'fleet.rto.test_passed',
    payload: { learnerId: 'LRN-1001', nextCourseOffered: 'REFRESHER' },
  });
  assert.equal(passNotifs.length, 1);
  assert.equal(passNotifs[0].templateCode, 'RTO_PASS_REVIEW_UPSELL');

  const instNotifs = buildNotificationsForEvent({
    eventType: 'instructor.passed',
    payload: { instructorId: 'INST-11', instructorName: 'Rohan', phone: '9822000011' },
  });
  assert.equal(instNotifs.length, 1);
  assert.equal(instNotifs[0].channel, 'SMS');
});

test('computeRetryDelaySeconds grows exponentially and caps at 3600s', () => {
  assert.equal(computeRetryDelaySeconds(1), 60);
  assert.equal(computeRetryDelaySeconds(2), 120);
  assert.equal(computeRetryDelaySeconds(10), 3600);
});
