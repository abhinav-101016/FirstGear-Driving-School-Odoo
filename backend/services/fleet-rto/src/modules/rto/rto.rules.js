import { EXPIRY_THRESHOLDS, MOCK_TEST_RULES, RTO_RULES } from '../../config/constants.js';
import { AppError } from '../../utils/AppError.js';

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

export function addMonths(dateStr, months) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, d));
  // Clamp month overflow (e.g., Aug 31 + 6m => Feb 28)
  if (target.getUTCDate() !== d) {
    target.setUTCDate(0);
  }
  return target.toISOString().slice(0, 10);
}

export function daysBetween(fromDateStr, toDateStr) {
  const [fy, fm, fd] = fromDateStr.split('-').map(Number);
  const [ty, tm, td] = toDateStr.split('-').map(Number);
  const diffMs = Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd);
  return Math.round(diffMs / 86400000);
}

/**
 * Derive earliest eligible driving test date (LL + 30 days) and LL expiry (LL + 6 months).
 */
export function computeLLDates(llIssuedDate) {
  if (!llIssuedDate) {
    return { earliestTestDate: null, llExpiryDate: null };
  }
  return {
    earliestTestDate: addDays(llIssuedDate, RTO_RULES.MIN_WAIT_DAYS_AFTER_LL),
    llExpiryDate: addMonths(llIssuedDate, RTO_RULES.LL_VALIDITY_MONTHS),
  };
}

/**
 * Enforce Indian RTO rules before booking a driving test date.
 */
export function validateTestDateAgainstLL(llIssuedDate, testDate) {
  if (!llIssuedDate) {
    throw new AppError(
      'Cannot book driving test before Learner Licence (LL) issue date is recorded.',
      400,
      'LL_DATE_REQUIRED'
    );
  }
  const { earliestTestDate, llExpiryDate } = computeLLDates(llIssuedDate);

  if (testDate < earliestTestDate) {
    const waitDaysLeft = daysBetween(testDate, earliestTestDate);
    throw new AppError(
      `RTO requires a minimum 30-day wait after LL issue (${llIssuedDate}). Earliest eligible test date is ${earliestTestDate} (${waitDaysLeft} day(s) too early).`,
      400,
      'RTO_30_DAY_WAIT_VIOLATION',
      { llIssuedDate, earliestTestDate, requestedTestDate: testDate }
    );
  }

  if (testDate > llExpiryDate) {
    throw new AppError(
      `Learner Licence expires on ${llExpiryDate}. Requested test date ${testDate} is after LL expiry.`,
      400,
      'LL_EXPIRED_BEFORE_TEST',
      { llIssuedDate, llExpiryDate, requestedTestDate: testDate }
    );
  }

  return { earliestTestDate, llExpiryDate };
}

/**
 * Enrich an RTO application row with live countdowns & expiry alert flags.
 */
export function enrichRtoApplication(row, today = todayInIst()) {
  let daysSinceLL = null;
  let daysUntilEligibleForTest = null;
  let daysUntilLLExpiry = null;
  let llExpiryAlert = 'NONE';
  let eligibleForTest = false;

  if (row.ll_issued_date) {
    daysSinceLL = daysBetween(row.ll_issued_date, today);
    const earliest = row.earliest_test_date || addDays(row.ll_issued_date, RTO_RULES.MIN_WAIT_DAYS_AFTER_LL);
    const expiry = row.ll_expiry_date || addMonths(row.ll_issued_date, RTO_RULES.LL_VALIDITY_MONTHS);

    daysUntilEligibleForTest = Math.max(0, daysBetween(today, earliest));
    daysUntilLLExpiry = daysBetween(today, expiry);
    eligibleForTest = today >= earliest && today <= expiry && !['TEST_PASSED', 'DL_ISSUED'].includes(row.stage);

    if (['TEST_PASSED', 'DL_ISSUED'].includes(row.stage)) {
      llExpiryAlert = 'COMPLETED';
    } else if (daysUntilLLExpiry < 0) {
      llExpiryAlert = 'EXPIRED';
    } else if (daysUntilLLExpiry <= RTO_RULES.EXPIRY_ALERT_DAYS) {
      llExpiryAlert = 'EXPIRING_SOON';
    } else {
      llExpiryAlert = 'OK';
    }
  }

  return {
    ...row,
    daysSinceLL,
    daysUntilEligibleForTest,
    daysUntilLLExpiry,
    llExpiryAlert,
    eligibleForTest,
  };
}

/**
 * Suggest upsell course when a learner passes their driving test.
 */
export function suggestNextCourse(courseType) {
  if (courseType === 'TWO_WHEELER') return 'CAR_LEARNER';
  if (courseType === 'CAR_LEARNER') return 'CAR_PLUS_LICENCE';
  return 'REFRESHER';
}

/**
 * Compute document/service/repeat-breakdown alert flags for a vehicle.
 */
export function computeVehicleAlerts(vehicle, today = todayInIst()) {
  const alerts = [];

  const checkDoc = (field, label) => {
    const expiry = vehicle[field];
    if (!expiry) return;
    const daysLeft = daysBetween(today, expiry);
    if (daysLeft < 0) {
      alerts.push({ code: `${label}_EXPIRED`, severity: 'HIGH', message: `${label} expired on ${expiry}`, daysLeft });
    } else if (daysLeft <= EXPIRY_THRESHOLDS.DOCUMENT_ALERT_DAYS) {
      alerts.push({ code: `${label}_EXPIRING_SOON`, severity: 'MEDIUM', message: `${label} expires in ${daysLeft} day(s) (${expiry})`, daysLeft });
    }
  };

  checkDoc('insurance_expiry_date', 'INSURANCE');
  checkDoc('puc_expiry_date', 'PUC');
  checkDoc('fitness_expiry_date', 'FITNESS');

  if (vehicle.next_service_due_date) {
    const daysLeft = daysBetween(today, vehicle.next_service_due_date);
    if (daysLeft < 0) {
      alerts.push({ code: 'SERVICE_OVERDUE', severity: 'HIGH', message: `Service overdue since ${vehicle.next_service_due_date}`, daysLeft });
    } else if (daysLeft <= EXPIRY_THRESHOLDS.SERVICE_ALERT_DAYS) {
      alerts.push({ code: 'SERVICE_DUE_SOON', severity: 'MEDIUM', message: `Service due in ${daysLeft} day(s)`, daysLeft });
    }
  }

  if (vehicle.next_service_due_km && vehicle.odometer_km >= vehicle.next_service_due_km - EXPIRY_THRESHOLDS.SERVICE_ALERT_KM) {
    const kmLeft = vehicle.next_service_due_km - vehicle.odometer_km;
    alerts.push({
      code: kmLeft <= 0 ? 'SERVICE_KM_OVERDUE' : 'SERVICE_KM_DUE_SOON',
      severity: kmLeft <= 0 ? 'HIGH' : 'MEDIUM',
      message: kmLeft <= 0 ? `Service overdue by ${Math.abs(kmLeft)} km` : `Service due in ${kmLeft} km`,
    });
  }

  if (vehicle.breakdown_count >= EXPIRY_THRESHOLDS.REPEAT_BREAKDOWN_COUNT) {
    alerts.push({
      code: 'REPEAT_BREAKDOWN',
      severity: 'HIGH',
      message: `Repeat breakdowns: ${vehicle.breakdown_count} recorded`,
    });
  }

  return alerts;
}

/**
 * Determine LL exam readiness from mock test attempt history.
 */
export function computeReadiness(attempts = []) {
  if (!attempts.length) {
    return { status: 'NOT_READY', bestScore: 0, averageScore: 0, attemptsCount: 0, passedCount: 0 };
  }
  const scores = attempts.map((a) => Number(a.score_percent));
  const bestScore = Math.max(...scores);
  const averageScore = Number((scores.reduce((sum, s) => sum + s, 0) / scores.length).toFixed(1));
  const passedCount = attempts.filter((a) => a.passed).length;

  let status = 'NOT_READY';
  if (
    passedCount >= MOCK_TEST_RULES.MIN_ATTEMPTS_FOR_READY &&
    averageScore >= MOCK_TEST_RULES.READY_SCORE_PERCENT
  ) {
    status = 'READY';
  } else if (bestScore >= MOCK_TEST_RULES.ALMOST_READY_SCORE_PERCENT) {
    status = 'ALMOST_READY';
  }

  return {
    status,
    bestScore,
    averageScore,
    attemptsCount: attempts.length,
    passedCount,
  };
}
