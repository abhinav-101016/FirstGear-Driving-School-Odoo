export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  FIELD_STAFF: 'FIELD_STAFF',
  OFFICE_STAFF: 'OFFICE_STAFF',
  INSTRUCTOR: 'INSTRUCTOR',
  PARENT: 'PARENT',
  CHILD: 'CHILD',
  SELF: 'SELF',
});

export const LEAD_SOURCES = Object.freeze(['PHONE', 'WALK_IN', 'WHATSAPP', 'WEBSITE', 'REFERRAL']);

export const LEAD_STATUSES = Object.freeze([
  'NEW',
  'CONTACTED',
  'TRIAL_SCHEDULED',
  'TRIAL_COMPLETED',
  'CONVERTED',
  'LOST',
]);

export const TRIAL_STATUSES = Object.freeze([
  'NOT_REQUESTED',
  'SCHEDULED',
  'COMPLETED',
  'NO_SHOW',
  'CANCELLED',
]);

export const VEHICLE_TYPES = Object.freeze(['CAR', 'SCOOTER', 'BOTH']);

export const COURSES = Object.freeze({
  TWO_WHEELER: {
    code: 'TWO_WHEELER',
    name: 'Two-Wheeler',
    feeInr: 3500,
    lessons: 10,
    durationMin: 30,
    vehicleType: 'SCOOTER',
  },
  CAR_LEARNER: {
    code: 'CAR_LEARNER',
    name: 'Car Learner',
    feeInr: 7500,
    lessons: 20,
    durationMin: 45,
    vehicleType: 'CAR',
  },
  CAR_PLUS_LICENCE: {
    code: 'CAR_PLUS_LICENCE',
    name: 'Car + Licence',
    feeInr: 10500,
    lessons: 20,
    durationMin: 45,
    vehicleType: 'CAR',
  },
  REFRESHER: {
    code: 'REFRESHER',
    name: 'Refresher',
    feeInr: 700,
    lessons: 1,
    durationMin: 60,
    vehicleType: 'CAR',
  },
});

export const COURSE_CODES = Object.freeze(Object.keys(COURSES));

export const REGISTRATION_TRACKS = Object.freeze(['SELF', 'PARENT_CHILD']);

export const SHIFTS = Object.freeze(['MORNING', 'EVENING', 'BOTH']);

export const GENDERS = Object.freeze(['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']);

export const DOC_TYPES = Object.freeze([
  'ID_PROOF',
  'ADDRESS_PROOF',
  'PHOTO',
  'LEARNERS_LICENCE',
  'DRIVING_LICENCE',
  'ENROLLMENT_E_SIGN',
]);

export const PAYMENT_MODES = Object.freeze(['CASH', 'CARD', 'UPI']);

export const EVENTS = Object.freeze({
  INSTRUCTOR_PASSED: 'instructor.passed',
  INSTRUCTOR_FAILED: 'instructor.failed',
  INSTRUCTOR_PROFILE_COMPLETED: 'instructor.profile_completed',
  LEAD_CREATED: 'lead.created',
  LEAD_CONVERTED: 'lead.converted',
  LEARNER_REGISTERED_SELF: 'learner.registered_self',
  LEARNER_REGISTERED_PARENT_CHILD: 'learner.registered_parent_child',
  DOCUMENT_UPLOADED: 'document.uploaded',
  ENROLLMENT_ESIGNED: 'enrollment.esigned',
});

export const EXTRA_LESSON_FEE_INR = 450;
