export const OPERATING_HOURS = Object.freeze({
  OPEN_TIME: '06:00',
  CLOSE_TIME: '20:00',
  OPEN_MINUTE: 6 * 60, // 360 (6:00 AM)
  CLOSE_MINUTE: 20 * 60, // 1200 (8:00 PM)
});

export const CANCELLATION_RULE = Object.freeze({
  FREE_CANCEL_HOURS: 3,
  FREE_CANCEL_MINUTES: 180,
});

export const LESSON_DURATION_MINUTES = Object.freeze({
  CAR: 45,
  SCOOTER: 30,
  REFRESHER: 60,
  TRIAL_CAR: 45,
  TRIAL_SCOOTER: 30,
});

export const COURSE_CATALOG = Object.freeze({
  TWO_WHEELER: {
    courseType: 'TWO_WHEELER',
    label: 'Two-Wheeler',
    vehicleType: 'SCOOTER',
    defaultLessons: 10,
    durationMinutes: 30,
    theorySessions: 1,
    simulatorSessions: 0,
    priceInr: 3500,
  },
  CAR_LEARNER: {
    courseType: 'CAR_LEARNER',
    label: 'Car Learner',
    vehicleType: 'CAR',
    defaultLessons: 20,
    durationMinutes: 45,
    theorySessions: 2,
    simulatorSessions: 4,
    priceInr: 7500,
  },
  CAR_PLUS_LICENCE: {
    courseType: 'CAR_PLUS_LICENCE',
    label: 'Car + Licence',
    vehicleType: 'CAR',
    defaultLessons: 20,
    durationMinutes: 45,
    theorySessions: 2,
    simulatorSessions: 4,
    priceInr: 10500,
  },
  REFRESHER: {
    courseType: 'REFRESHER',
    label: 'Refresher',
    vehicleType: 'CAR',
    defaultLessons: 1,
    durationMinutes: 60,
    theorySessions: 0,
    simulatorSessions: 0,
    priceInr: 700,
  },
});

export const SHIFT_WINDOWS = Object.freeze({
  MORNING: { start: '06:00', end: '13:00' },
  EVENING: { start: '13:00', end: '20:00' },
  FULL: { start: '06:00', end: '20:00' },
});

export const EXTRA_LESSON_RATE_INR = 450;

export const SLOT_TYPES = Object.freeze({
  COURSE: 'COURSE',
  EXTRA: 'EXTRA',
  TRIAL: 'TRIAL',
  REFRESHER: 'REFRESHER',
});

export const SLOT_STATUS = Object.freeze({
  SCHEDULED: 'SCHEDULED',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
  LATE_CANCEL: 'LATE_CANCEL',
  NEEDS_SUBSTITUTE: 'NEEDS_SUBSTITUTE',
  RESCHEDULED: 'RESCHEDULED',
  NO_SHOW: 'NO_SHOW',
});

export const ACTIVE_SLOT_STATUSES = Object.freeze([
  SLOT_STATUS.SCHEDULED,
  SLOT_STATUS.NEEDS_SUBSTITUTE,
]);

export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  OFFICE_STAFF: 'OFFICE_STAFF',
  FLEET_STAFF: 'FLEET_STAFF',
  FIELD_STAFF: 'FIELD_STAFF',
  INSTRUCTOR: 'INSTRUCTOR',
  PARENT: 'PARENT',
  LEARNER_CHILD: 'LEARNER_CHILD',
  LEARNER_SELF: 'LEARNER_SELF',
});

export const DOMAIN_EVENTS = Object.freeze({
  ENROLLMENT_CREATED: 'scheduling.enrollment.created',
  SLOT_BOOKED: 'scheduling.slot.booked',
  SLOT_COMPLETED: 'scheduling.slot.completed',
  SLOT_CANCELLED: 'scheduling.slot.cancelled',
  SLOT_RESCHEDULED: 'scheduling.slot.rescheduled',
  SLOT_REASSIGNED: 'scheduling.slot.reassigned',
  SLOT_NEEDS_SUBSTITUTE: 'scheduling.slot.needs_substitute',
  VEHICLE_BREAKDOWN: 'fleet.vehicle.breakdown',
  INSTRUCTOR_LEAVE: 'onboarding.instructor.leave',
  INSTRUCTOR_PROFILE_UPDATED: 'onboarding.instructor.profile_updated',
});
