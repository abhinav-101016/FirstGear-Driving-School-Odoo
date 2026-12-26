import { ANALYTICS_RANGES, REPEAT_BREAKDOWN_THRESHOLD } from '../../config/constants.js';

export function todayInIst(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function resolveDateWindow(range = 'monthly', anchorDate = todayInIst()) {
  const days = ANALYTICS_RANGES[range] || ANALYTICS_RANGES.monthly;
  const endDate = anchorDate;
  const startDate = addDays(endDate, -(days - 1));
  return { range, days, startDate, endDate };
}

function pct(num, den) {
  if (!den || den <= 0) return 0;
  return Number(((num / den) * 100).toFixed(1));
}

function num(val) {
  return Number(val || 0);
}

/**
 * Aggregate daily_metrics + vehicle_metric_rollups into the Owner Executive Dashboard KPI object.
 */
export function buildDashboardSummary({ window, dailyRows = [], vehicleRows = [] }) {
  const totals = dailyRows.reduce(
    (acc, r) => {
      acc.totalEnquiries += Number(r.total_enquiries || 0);
      acc.convertedEnrollments += Number(r.converted_enrollments || 0);
      acc.revenueByCourse.TWO_WHEELER += num(r.revenue_two_wheeler_inr);
      acc.revenueByCourse.CAR_LEARNER += num(r.revenue_car_learner_inr);
      acc.revenueByCourse.CAR_PLUS_LICENCE += num(r.revenue_car_plus_licence_inr);
      acc.revenueByCourse.REFRESHER += num(r.revenue_refresher_inr);
      acc.revenueByCourse.EXTRA_LESSONS += num(r.revenue_extra_lessons_inr);
      acc.totalRevenueInr += num(r.total_revenue_inr);
      acc.totalGovtFeesInr += num(r.total_govt_fees_inr);
      acc.totalVehicleCostInr += num(r.total_vehicle_cost_inr);
      acc.lessonsCompleted += Number(r.lessons_completed || 0);
      acc.lessonsLateCancelled += Number(r.lessons_late_cancelled || 0);
      acc.breakdownsCount += Number(r.breakdowns_count || 0);
      acc.rtoTestsTaken += Number(r.rto_tests_taken || 0);
      acc.rtoTestsPassedFirstTry += Number(r.rto_tests_passed_first_try || 0);
      return acc;
    },
    {
      totalEnquiries: 0,
      convertedEnrollments: 0,
      revenueByCourse: {
        TWO_WHEELER: 0,
        CAR_LEARNER: 0,
        CAR_PLUS_LICENCE: 0,
        REFRESHER: 0,
        EXTRA_LESSONS: 0,
      },
      totalRevenueInr: 0,
      totalGovtFeesInr: 0,
      totalVehicleCostInr: 0,
      lessonsCompleted: 0,
      lessonsLateCancelled: 0,
      breakdownsCount: 0,
      rtoTestsTaken: 0,
      rtoTestsPassedFirstTry: 0,
    }
  );

  // Use the latest day's pending dues snapshot rather than summing balances over days
  const latestRow = dailyRows.length ? dailyRows[dailyRows.length - 1] : null;
  const pendingDuesInr = latestRow ? num(latestRow.pending_dues_inr) : 0;
  const netProfitInr = Number((totals.totalRevenueInr - totals.totalVehicleCostInr).toFixed(2));

  const vehicleMap = new Map();
  for (const v of vehicleRows) {
    const existing = vehicleMap.get(v.vehicle_id) || {
      vehicleId: v.vehicle_id,
      vehicleLabel: v.vehicle_label || v.vehicle_id,
      fuelCostInr: 0,
      maintenanceCostInr: 0,
      fineCostInr: 0,
      totalCostInr: 0,
      breakdownCount: 0,
    };
    existing.fuelCostInr += num(v.fuel_cost_inr);
    existing.maintenanceCostInr += num(v.maintenance_cost_inr);
    existing.fineCostInr += num(v.fine_cost_inr);
    existing.totalCostInr += num(v.total_cost_inr);
    existing.breakdownCount += Number(v.breakdown_count || 0);
    vehicleMap.set(v.vehicle_id, existing);
  }

  const vehicleCosts = Array.from(vehicleMap.values()).sort((a, b) => b.totalCostInr - a.totalCostInr);
  const repeatBreakdownVehicles = vehicleCosts
    .filter((v) => v.breakdownCount >= REPEAT_BREAKDOWN_THRESHOLD)
    .sort((a, b) => b.breakdownCount - a.breakdownCount);

  return {
    window,
    kpis: {
      totalRevenueInr: Number(totals.totalRevenueInr.toFixed(2)),
      totalGovtFeesInr: Number(totals.totalGovtFeesInr.toFixed(2)),
      totalVehicleCostInr: Number(totals.totalVehicleCostInr.toFixed(2)),
      netProfitInr,
      profitMarginPercent: pct(netProfitInr, totals.totalRevenueInr),
      pendingDuesInr,
      totalEnquiries: totals.totalEnquiries,
      convertedEnrollments: totals.convertedEnrollments,
      conversionRatePercent: pct(totals.convertedEnrollments, totals.totalEnquiries),
      rtoTestsTaken: totals.rtoTestsTaken,
      rtoTestsPassedFirstTry: totals.rtoTestsPassedFirstTry,
      firstTryPassRatePercent: pct(totals.rtoTestsPassedFirstTry, totals.rtoTestsTaken),
      lessonsCompleted: totals.lessonsCompleted,
      lessonsLateCancelled: totals.lessonsLateCancelled,
      breakdownsCount: totals.breakdownsCount,
    },
    revenueByCourse: totals.revenueByCourse,
    vehicleCosts,
    repeatBreakdownVehicles,
    dailySeries: dailyRows.map((r) => ({
      date: r.metric_date,
      revenueInr: num(r.total_revenue_inr),
      vehicleCostInr: num(r.total_vehicle_cost_inr),
      netProfitInr: Number((num(r.total_revenue_inr) - num(r.total_vehicle_cost_inr)).toFixed(2)),
      enquiries: Number(r.total_enquiries || 0),
      conversions: Number(r.converted_enrollments || 0),
      lessonsCompleted: Number(r.lessons_completed || 0),
    })),
  };
}

function csvEscape(val) {
  const s = String(val ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function dashboardToCsv(dashboard) {
  const lines = [
    ['FirstGear Driving School - Executive Analytics Report'],
    ['Range', dashboard.window.range, 'From', dashboard.window.startDate, 'To', dashboard.window.endDate],
    [],
    ['KPI', 'Value'],
    ['Total Revenue (INR)', dashboard.kpis.totalRevenueInr],
    ['Government RTO Fees (INR)', dashboard.kpis.totalGovtFeesInr],
    ['Total Vehicle Cost (INR)', dashboard.kpis.totalVehicleCostInr],
    ['Net Profit (INR)', dashboard.kpis.netProfitInr],
    ['Profit Margin (%)', dashboard.kpis.profitMarginPercent],
    ['Pending Dues (INR)', dashboard.kpis.pendingDuesInr],
    ['Enquiries', dashboard.kpis.totalEnquiries],
    ['Converted Enrollments', dashboard.kpis.convertedEnrollments],
    ['Conversion Rate (%)', dashboard.kpis.conversionRatePercent],
    ['First-Try Pass Rate (%)', dashboard.kpis.firstTryPassRatePercent],
    ['Lessons Completed', dashboard.kpis.lessonsCompleted],
    ['Breakdowns', dashboard.kpis.breakdownsCount],
    [],
    ['Course Revenue Breakdown', 'INR'],
    ...Object.entries(dashboard.revenueByCourse).map(([course, rev]) => [course, rev]),
    [],
    ['Vehicle', 'Fuel Cost', 'Maintenance Cost', 'Fine Cost', 'Total Cost', 'Breakdowns'],
    ...dashboard.vehicleCosts.map((v) => [
      `${v.vehicleId} - ${v.vehicleLabel}`,
      v.fuelCostInr,
      v.maintenanceCostInr,
      v.fineCostInr,
      v.totalCostInr,
      v.breakdownCount,
    ]),
  ];
  return lines.map((row) => row.map(csvEscape).join(',')).join('\n');
}

function pdfEscape(str) {
  return String(str)
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

/**
 * Zero-dependency minimal valid PDF 1.4 generator for executive reports.
 */
export function dashboardToPdfBuffer(dashboard) {
  const { window: w, kpis, revenueByCourse, repeatBreakdownVehicles } = dashboard;
  const textLines = [
    'FirstGear Driving School - Executive Report (Pune)',
    `Range: ${w.range.toUpperCase()} (${w.startDate} to ${w.endDate})`,
    '----------------------------------------------------------------',
    `Total Revenue (School Fees): INR ${kpis.totalRevenueInr.toFixed(2)}`,
    `Govt / RTO Fees (Pass-through): INR ${kpis.totalGovtFeesInr.toFixed(2)}`,
    `Total Vehicle Running Cost: INR ${kpis.totalVehicleCostInr.toFixed(2)}`,
    `Net Profit: INR ${kpis.netProfitInr.toFixed(2)} (${kpis.profitMarginPercent}%)`,
    `Pending Dues: INR ${kpis.pendingDuesInr.toFixed(2)}`,
    '----------------------------------------------------------------',
    `Enquiries -> Learners: ${kpis.convertedEnrollments} / ${kpis.totalEnquiries} (${kpis.conversionRatePercent}%)`,
    `First-Try RTO Pass Rate: ${kpis.rtoTestsPassedFirstTry} / ${kpis.rtoTestsTaken} (${kpis.firstTryPassRatePercent}%)`,
    `Lessons Completed: ${kpis.lessonsCompleted} | Late Cancels: ${kpis.lessonsLateCancelled}`,
    `Total Breakdowns: ${kpis.breakdownsCount}`,
    '----------------------------------------------------------------',
    'Revenue by Course:',
    `  Two-Wheeler:    INR ${revenueByCourse.TWO_WHEELER.toFixed(2)}`,
    `  Car Learner:    INR ${revenueByCourse.CAR_LEARNER.toFixed(2)}`,
    `  Car + Licence:  INR ${revenueByCourse.CAR_PLUS_LICENCE.toFixed(2)}`,
    `  Refresher:      INR ${revenueByCourse.REFRESHER.toFixed(2)}`,
    `  Extra Lessons:  INR ${revenueByCourse.EXTRA_LESSONS.toFixed(2)}`,
    '----------------------------------------------------------------',
    'Repeat-Breakdown Vehicles:',
    ...(repeatBreakdownVehicles.length
      ? repeatBreakdownVehicles.map(
          (v) => `  ${v.vehicleId} (${v.vehicleLabel}): ${v.breakdownCount} breakdowns, INR ${v.totalCostInr.toFixed(2)}`
        )
      : ['  None flagged in this window']),
  ];

  const streamOps = ['BT', '/F1 11 Tf', '48 760 Td', '16 TL'];
  for (const line of textLines) {
    streamOps.push(`(${pdfEscape(line)}) Tj T*`);
  }
  streamOps.push('ET');
  const stream = streamOps.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, 'utf8');
}
