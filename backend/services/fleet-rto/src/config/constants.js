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

export const VEHICLE_STATUS = Object.freeze({
  AVAILABLE: 'AVAILABLE',
  MAINTENANCE: 'MAINTENANCE',
  BREAKDOWN: 'BREAKDOWN',
  RETIRED: 'RETIRED',
});

export const LOG_TYPES = Object.freeze([
  'FUEL',
  'SERVICE',
  'REPAIR',
  'BREAKDOWN',
  'INSURANCE',
  'FINE',
  'INSPECTION',
]);

export const STANDARD_SKILLS = Object.freeze([
  'steering',
  'clutch_brake',
  'gear_shifting',
  'reverse_parking',
  'hill_start',
  'lane_discipline',
  'traffic_awareness',
  'signalling',
  'night_driving',
  'road_signs',
]);

export const RTO_STAGES = Object.freeze([
  'DOCS_COLLECTED',
  'LL_APPLIED',
  'LL_ISSUED',
  'WAITING_30_DAYS',
  'TEST_BOOKED',
  'TEST_PASSED',
  'TEST_FAILED',
  'DL_ISSUED',
]);

export const RTO_RULES = Object.freeze({
  MIN_WAIT_DAYS_AFTER_LL: 30,
  LL_VALIDITY_MONTHS: 6,
  EXPIRY_ALERT_DAYS: 2,
  DEFAULT_FAIL_EXTRA_LESSONS: 3,
});

export const MOCK_TEST_RULES = Object.freeze({
  PASS_PERCENT: 60,
  READY_SCORE_PERCENT: 75,
  ALMOST_READY_SCORE_PERCENT: 60,
  MIN_ATTEMPTS_FOR_READY: 2,
});

export const EXPIRY_THRESHOLDS = Object.freeze({
  DOCUMENT_ALERT_DAYS: 30,
  SERVICE_ALERT_DAYS: 15,
  SERVICE_ALERT_KM: 500,
  REPEAT_BREAKDOWN_COUNT: 2,
});

export const DOMAIN_EVENTS = Object.freeze({
  VEHICLE_BREAKDOWN: 'fleet.vehicle.breakdown',
  VEHICLE_LOG_ADDED: 'fleet.vehicle.log_added',
  FINE_ATTRIBUTED: 'fleet.fine.attributed',
  PROGRESS_LOGGED: 'fleet.progress.logged',
  MOCK_TEST_SUBMITTED: 'fleet.mock_test.submitted',
  RTO_STAGE_UPDATED: 'fleet.rto.stage_updated',
  RTO_TEST_PASSED: 'fleet.rto.test_passed',
  RTO_TEST_FAILED: 'fleet.rto.test_failed',
});
