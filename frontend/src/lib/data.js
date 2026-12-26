/* ==========================================================================
   FirstGear Driving School — Static Catalog Definitions Only
   ALL mock/demo records have been deleted. Runtime data loads exclusively
   from PostgreSQL via the API Gateway (:8080).
   ========================================================================== */

export const COURSES = [
  {
    code: 'CAR_LEARNER',
    name: 'Car Learner',
    totalInr: 7500,
    schoolFeeInr: 7500,
    rtoFeeInr: 0,
    lessons: 20,
    durationMin: 45,
    inclusions: 'Dual-control car, home pick-up, theory classes & 4 simulator sessions.',
  },
  {
    code: 'CAR_PLUS_LICENCE',
    name: 'Car + Licence',
    totalInr: 10500,
    schoolFeeInr: 9000,
    rtoFeeInr: 1500,
    lessons: 20,
    durationMin: 45,
    inclusions: 'Everything in Car Learner + licence form assistance, RTO test booking & school car on test day.',
  },
  {
    code: 'TWO_WHEELER',
    name: 'Two-Wheeler',
    totalInr: 3500,
    schoolFeeInr: 3500,
    rtoFeeInr: 0,
    lessons: 10,
    durationMin: 30,
    inclusions: '10 × 30-min scooter lessons plus road signs class.',
  },
  {
    code: 'REFRESHER',
    name: 'Refresher',
    totalInr: 700,
    schoolFeeInr: 700,
    rtoFeeInr: 0,
    lessons: 1,
    durationMin: 60,
    inclusions: '1-hour lessons for existing licence holders.',
  },
  {
    code: 'TRIAL',
    name: 'Trial Lesson First',
    totalInr: 450,
    schoolFeeInr: 450,
    rtoFeeInr: 0,
    lessons: 1,
    durationMin: 45,
    inclusions: 'Nervous-beginner trial ride; converts to full course with zero re-entry.',
  },
  {
    code: 'EXTRA_LESSON',
    name: 'Extra Lesson',
    totalInr: 450,
    schoolFeeInr: 450,
    rtoFeeInr: 0,
    lessons: 1,
    durationMin: 45,
    inclusions: 'Flat-rate lesson booked outside course quota; primary instructor floated first.',
  },
];

// The 4 profile groups used across FirstGear
export const ROLES = [
  {
    id: 'ADMIN',
    label: '1. Admin',
    createdBy: 'Bootstrap Seed',
    allowed: 'Full access: analytics, immutable audit logs, create Vehicle & Instructor Staff, payroll, fleet & billing.',
    restricted: 'None',
  },
  {
    id: 'INSTRUCTOR',
    label: '2. Instructor',
    createdBy: 'Instructor & Profiles Staff',
    allowed: 'Assigned daily schedule, post-lesson skill logging, breakdown reporting & MTD payout.',
    restricted: 'Sees only assigned learners and vehicles.',
  },
  {
    id: 'USER_PARENT',
    label: '3. User — Parent (Paying)',
    createdBy: 'Self-Signup / Staff',
    allowed: 'Child analytics & skill progress, schedule, RTO status, and 100% of child billing & payments.',
    restricted: 'Cannot modify instructor logs.',
  },
  {
    id: 'USER_CHILD',
    label: '3. User — Learner (Child)',
    createdBy: 'Parent / Staff',
    allowed: 'Access to instructors, schedule, countdown, skill progress, mock tests & RTO dates.',
    restricted: '403 Forbidden on all billing & payment routes.',
  },
  {
    id: 'USER_SELF',
    label: '3. User — Learner (Self-Paying)',
    createdBy: 'Self-Signup / Staff',
    allowed: 'ALL learner features including instructors, scheduling, progress, mock tests, RTO & own payments.',
    restricted: 'Cannot access other users’ records.',
  },
  {
    id: 'FLEET_STAFF',
    label: '4a. Staff — Vehicle Manager',
    createdBy: 'Admin',
    allowed: 'Manage vehicles, fuel/service logs, breakdowns, insurance/PUC alerts & traffic fine tracing.',
    restricted: 'No profit analytics, no staff creation, no billing.',
  },
  {
    id: 'OFFICE_STAFF',
    label: '4b. Staff — Instructor & Profiles Manager',
    createdBy: 'Admin',
    allowed: 'Manage instructor profiles & evaluations, enquiries, registrations, RTO & offline fees.',
    restricted: 'No profit analytics or staff creation.',
  },
];

// All runtime operational datasets intentionally empty — loaded live from PostgreSQL
export const VEHICLES = [];
export const LL_MOCK_QUESTIONS = [];
export const EXTRA_INSTRUCTORS = [];
export const SAMPLE_LEADS = [];
export const CANDIDATE_INSTRUCTORS = [];
export const INSTRUCTOR_TODAY_SCHEDULE = [];
export const LEARNER_UPCOMING_SLOTS = [];
export const AUDIT_EVENTS = [];
export const ADMIN_METRICS = {
  daily: { revenue: 0, schoolFees: 0, rtoFees: 0, vehicleCost: 0, dues: 0, conversion: '0%', passRate: '0%' },
  weekly: { revenue: 0, schoolFees: 0, rtoFees: 0, vehicleCost: 0, dues: 0, conversion: '0%', passRate: '0%' },
  monthly: { revenue: 0, schoolFees: 0, rtoFees: 0, vehicleCost: 0, dues: 0, conversion: '0%', passRate: '0%' },
};

export const CHAT_QUICK_REPLIES = [
  'Book a course',
  'Track RTO dates',
  'View GST fees',
  'Report a breakdown',
];
