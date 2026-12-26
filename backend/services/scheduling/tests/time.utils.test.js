import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  assertWithinOperatingHours,
  evaluateCancellationRule,
  generateLessonDates,
  getLessonDurationMinutes,
  isWithinShift,
  minutesToTime,
  parseTimeToMinutes,
  rangesOverlap,
} from '../src/modules/scheduling/time.utils.js';

test('parseTimeToMinutes and minutesToTime round-trip cleanly', () => {
  assert.equal(parseTimeToMinutes('06:00'), 360);
  assert.equal(parseTimeToMinutes('07:45'), 465);
  assert.equal(parseTimeToMinutes('20:00'), 1200);
  assert.equal(minutesToTime(360), '06:00');
  assert.equal(minutesToTime(1020), '17:00');
});

test('getLessonDurationMinutes returns 45 for car, 30 for scooter, 60 for refresher', () => {
  assert.equal(getLessonDurationMinutes('CAR', 'COURSE'), 45);
  assert.equal(getLessonDurationMinutes('SCOOTER', 'COURSE'), 30);
  assert.equal(getLessonDurationMinutes('CAR', 'EXTRA'), 45);
  assert.equal(getLessonDurationMinutes('SCOOTER', 'EXTRA'), 30);
  assert.equal(getLessonDurationMinutes('CAR', 'REFRESHER'), 60);
});

test('assertWithinOperatingHours accepts 06:00-20:00 and rejects out-of-hours slots', () => {
  const firstCar = assertWithinOperatingHours('06:00', 45);
  assert.equal(firstCar.endTime, '06:45');

  const lastCar = assertWithinOperatingHours('19:15', 45);
  assert.equal(lastCar.endTime, '20:00');

  const lastScooter = assertWithinOperatingHours('19:30', 30);
  assert.equal(lastScooter.endTime, '20:00');

  assert.throws(() => assertWithinOperatingHours('05:45', 45), /operating hours/i);
  assert.throws(() => assertWithinOperatingHours('19:30', 45), /operating hours/i);
  assert.throws(() => assertWithinOperatingHours('19:15', 60), /operating hours/i);
});

test('isWithinShift enforces morning and evening instructor shift windows', () => {
  const morningStart = parseTimeToMinutes('06:00');
  const morningEnd = parseTimeToMinutes('13:00');
  assert.equal(isWithinShift(420, 465, morningStart, morningEnd), true); // 07:00-07:45
  assert.equal(isWithinShift(765, 810, morningStart, morningEnd), false); // 12:45-13:30 crosses shift end
  assert.equal(isWithinShift(780, 825, morningStart, morningEnd), false); // 13:00-13:45
});

test('evaluateCancellationRule enforces exact 3-hour threshold in IST', () => {
  // Slot at 2026-12-26 10:00 IST (+05:30) = 04:30 UTC
  const exactlyThreeHoursBefore = new Date('2026-12-26T01:30:00.000Z');
  const resExact = evaluateCancellationRule('2026-12-26', '10:00', exactlyThreeHoursBefore);
  assert.equal(resExact.isLateCancel, false);
  assert.equal(resExact.minutesUntilStart, 180);

  const oneMinuteLate = new Date('2026-12-26T01:31:00.000Z');
  const resLate = evaluateCancellationRule('2026-12-26', '10:00', oneMinuteLate);
  assert.equal(resLate.isLateCancel, true);
  assert.equal(resLate.minutesUntilStart, 179);

  const fourHoursBefore = new Date('2026-12-26T00:30:00.000Z');
  const resEarly = evaluateCancellationRule('2026-12-26', '10:00', fourHoursBefore);
  assert.equal(resEarly.isLateCancel, false);
  assert.equal(resEarly.minutesUntilStart, 240);
});

test('rangesOverlap detects partial overlap and permits back-to-back slots', () => {
  // 07:00-07:45 (420-465) vs 07:30-08:00 (450-480) => overlaps
  assert.equal(rangesOverlap(420, 465, 450, 480), true);
  // 07:00-07:45 (420-465) vs 07:45-08:30 (465-510) => back-to-back, no overlap
  assert.equal(rangesOverlap(420, 465, 465, 510), false);
});

test('generateLessonDates builds exact count and skips excluded weekdays', () => {
  // 2026-12-26 is Saturday (weekday 6), 2026-12-27 is Sunday (weekday 0)
  const consecutive = generateLessonDates('2026-12-26', 3);
  assert.deepEqual(consecutive, ['2026-12-26', '2026-12-27', '2026-12-28']);

  const skipSunday = generateLessonDates('2026-12-26', 3, [0]);
  assert.deepEqual(skipSunday, ['2026-12-26', '2026-12-28', '2026-12-29']);

  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});
