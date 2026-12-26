import { CANCELLATION_RULE, LESSON_DURATION_MINUTES, OPERATING_HOURS, SLOT_TYPES } from '../../config/constants.js';
import { AppError } from '../../utils/AppError.js';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Convert 'HH:MM' or 'HH:MM:SS' to total minutes since midnight.
 */
export function parseTimeToMinutes(timeStr) {
  if (typeof timeStr !== 'string') {
    throw new AppError(`Invalid time value: ${timeStr}`, 400, 'INVALID_TIME');
  }
  const match = timeStr.trim().match(TIME_RE);
  if (!match) {
    throw new AppError(`Time must be in HH:MM format (got "${timeStr}")`, 400, 'INVALID_TIME');
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours * 60 + minutes;
}

/**
 * Convert minutes since midnight to 'HH:MM'.
 */
export function minutesToTime(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Normalize 'HH:MM:SS' or 'HH:MM' to 'HH:MM'.
 */
export function normalizeTime(timeStr) {
  return minutesToTime(parseTimeToMinutes(timeStr));
}

/**
 * Resolve lesson duration based on vehicle type & slot type.
 */
export function getLessonDurationMinutes(vehicleType, slotType = SLOT_TYPES.COURSE) {
  if (slotType === SLOT_TYPES.REFRESHER) {
    return LESSON_DURATION_MINUTES.REFRESHER;
  }
  if (vehicleType === 'SCOOTER') {
    return LESSON_DURATION_MINUTES.SCOOTER;
  }
  return LESSON_DURATION_MINUTES.CAR;
}

/**
 * Validate slot fits inside 06:00 - 20:00 operating hours.
 */
export function assertWithinOperatingHours(startTime, durationMinutes) {
  const startMinute = parseTimeToMinutes(startTime);
  const endMinute = startMinute + durationMinutes;

  if (startMinute < OPERATING_HOURS.OPEN_MINUTE || endMinute > OPERATING_HOURS.CLOSE_MINUTE) {
    throw new AppError(
      `Lesson slot (${minutesToTime(startMinute)}-${minutesToTime(endMinute)}) must be within operating hours ${OPERATING_HOURS.OPEN_TIME}-${OPERATING_HOURS.CLOSE_TIME}`,
      400,
      'OUTSIDE_OPERATING_HOURS'
    );
  }

  return {
    startTime: minutesToTime(startMinute),
    endTime: minutesToTime(endMinute),
    startMinute,
    endMinute,
  };
}

/**
 * Validate that a slot falls completely inside an instructor's shift window.
 */
export function isWithinShift(startMinute, endMinute, shiftStartMinute, shiftEndMinute) {
  return startMinute >= shiftStartMinute && endMinute <= shiftEndMinute;
}

/**
 * Validate 'YYYY-MM-DD' date string.
 */
export function assertValidDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) {
    throw new AppError(`Date must be in YYYY-MM-DD format (got "${dateStr}")`, 400, 'INVALID_DATE');
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new AppError(`Invalid calendar date: ${dateStr}`, 400, 'INVALID_DATE');
  }
  return dateStr;
}

/**
 * Add days to a 'YYYY-MM-DD' date string without local timezone drift.
 */
export function addDays(dateStr, daysToAdd) {
  assertValidDate(dateStr);
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + daysToAdd));
  return dt.toISOString().slice(0, 10);
}

/**
 * Generate an array of consecutive 'YYYY-MM-DD' dates starting at startDate,
 * optionally skipping specific UTC weekdays (0=Sun ... 6=Sat).
 */
export function generateLessonDates(startDate, count, excludeWeekdays = []) {
  assertValidDate(startDate);
  const excluded = new Set(excludeWeekdays);
  if (excluded.size >= 7) {
    throw new AppError('Cannot exclude all 7 days of the week', 400, 'INVALID_WEEKDAYS');
  }
  const dates = [];
  let cursor = startDate;
  while (dates.length < count) {
    const [y, m, d] = cursor.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (!excluded.has(weekday)) {
      dates.push(cursor);
    }
    cursor = addDays(cursor, 1);
  }
  return dates;
}

/**
 * Build exact Date object for a slot scheduled in IST (+05:30).
 */
export function slotDateTimeToDate(slotDate, startTime, tzOffset = '+05:30') {
  assertValidDate(slotDate);
  const normalized = normalizeTime(startTime);
  return new Date(`${slotDate}T${normalized}:00${tzOffset}`);
}

/**
 * Evaluate the 3-hour cancellation rule.
 * - < 3 hours before start => LATE_CANCEL (deducts 1 lesson if COURSE slot)
 * - >= 3 hours before start => CANCELLED (free, no deduction)
 */
export function evaluateCancellationRule(slotDate, startTime, now = new Date(), tzOffset = '+05:30') {
  const slotStart = slotDateTimeToDate(slotDate, startTime, tzOffset);
  const diffMs = slotStart.getTime() - now.getTime();
  const minutesUntilStart = diffMs / 60000;
  const isLateCancel = minutesUntilStart < CANCELLATION_RULE.FREE_CANCEL_MINUTES;

  return {
    slotStartIso: slotStart.toISOString(),
    minutesUntilStart: Math.round(minutesUntilStart),
    hoursUntilStart: Number((minutesUntilStart / 60).toFixed(2)),
    isLateCancel,
    thresholdHours: CANCELLATION_RULE.FREE_CANCEL_HOURS,
  };
}

/**
 * Check if two [start, end) minute intervals overlap.
 */
export function rangesOverlap(startA, endA, startB, endB) {
  return startA < endB && startB < endA;
}

/**
 * Return today's date in Asia/Kolkata (YYYY-MM-DD).
 */
export function todayInIst(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}
