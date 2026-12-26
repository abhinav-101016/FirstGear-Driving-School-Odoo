/* ==========================================================================
   FirstGear Driving School — Seeded Domain Data (matches full 6-module spec)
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

export const ROLES = [
  {
    id: 'ADMIN',
    label: 'Admin',
    createdBy: 'System Seed',
    allowed: 'Manage all staff, seed FIELD_STAFF & OFFICE_STAFF, view audits, payments, profits, sales, dues & fleet.',
    restricted: 'None',
  },
  {
    id: 'FIELD_STAFF',
    label: 'Field Staff',
    createdBy: 'Admin',
    allowed: 'Test candidate instructors, mark PASS / FAIL, trigger login credential generation on PASS.',
    restricted: 'No access to billing, profits, or learner enrollment.',
  },
  {
    id: 'OFFICE_STAFF',
    label: 'Office Staff',
    createdBy: 'Admin',
    allowed: 'Log enquiries, convert trials, create SELF or PARENT+CHILD accounts, verify docs, record offline fees, track RTO.',
    restricted: 'Cannot view profit analytics or seed staff.',
  },
  {
    id: 'INSTRUCTOR',
    label: 'Instructor',
    createdBy: 'Field Staff (on PASS)',
    allowed: 'First-login password change & profile completion, view daily shifts, log post-lesson skills, report breakdowns.',
    restricted: 'Sees only assigned learners and vehicles.',
  },
  {
    id: 'PARENT',
    label: 'Parent',
    createdBy: 'Office Staff / Self-Signup',
    allowed: 'Owns 100% of child billing & payments; views child schedule, progress & RTO test status.',
    restricted: 'Cannot edit instructor logs or scheduling rules.',
  },
  {
    id: 'CHILD',
    label: 'Learner (Child)',
    createdBy: 'Parent / Office Staff',
    allowed: 'Read-only access to own schedule, lesson countdown, progress & mock tests.',
    restricted: '403 Forbidden on all /payments/* and /billing/* routes.',
  },
  {
    id: 'SELF',
    label: 'Learner (Self)',
    createdBy: 'Self-Signup / Office Staff',
    allowed: 'Full self-profile, scheduling, extra lesson booking, progress, mock tests & own payments.',
    restricted: 'Cannot access other learners’ records.',
  },
];

export const VEHICLES = [
  { id: 'CAR-07', label: 'Car 7 (MH-12-FG-0707)', type: 'Car', status: 'BREAKDOWN_ALERT', breakdowns: 3, insuranceDue: '42 days', fuelMtd: '₹9,450' },
  { id: 'CAR-04', label: 'Car 4 (MH-12-FG-0404)', type: 'Car', status: 'ACTIVE', breakdowns: 0, insuranceDue: '118 days', fuelMtd: '₹6,820' },
  { id: 'CAR-02', label: 'Car 2 (MH-12-FG-0202)', type: 'Car', status: 'SERVICE_DUE', breakdowns: 1, insuranceDue: '74 days', fuelMtd: '₹7,190' },
  { id: 'CAR-09', label: 'Car 9 (MH-12-FG-0909)', type: 'Car', status: 'STANDBY', breakdowns: 0, insuranceDue: '210 days', fuelMtd: '₹3,200' },
  { id: 'SCR-03', label: 'Scooter 3 (MH-12-FG-3003)', type: 'Scooter', status: 'INSURANCE_SOON', breakdowns: 0, insuranceDue: '6 days', fuelMtd: '₹1,420' },
];

export const AUDIT_EVENTS = [
  { id: 'ev1', event: 'vehicle.breakdown', actor: 'INSTRUCTOR (R. Kulkarni)', detail: 'Car 7 flagged → Car 9 single-day substitute dispatched', time: '06:18 AM' },
  { id: 'ev2', event: 'payment.recorded', actor: 'OFFICE_STAFF (S. Deshpande)', detail: 'FG/2026-27/000142 · ₹5,250 UPI (50% join)', time: '09:12 AM' },
  { id: 'ev3', event: 'slot.cancelled', actor: 'SELF (A. Patil)', detail: 'Free reschedule (≥3h notice) · Quota unchanged', time: '10:04 AM' },
  { id: 'ev4', event: 'instructor.passed', actor: 'FIELD_STAFF (M. Joshi)', detail: 'Candidate N. Sawant passed → Temp login queued', time: '11:45 AM' },
  { id: 'ev5', event: 'staff.created', actor: 'ADMIN', detail: 'Seeded OFFICE_STAFF account · JWT role assigned', time: 'Yesterday' },
];

export const SAMPLE_LEADS = [
  { id: 'LD-401', name: 'Priya Nair', source: 'WhatsApp', vehicle: 'Scooter', status: 'TRIAL_COMPLETED' },
  { id: 'LD-402', name: 'Rohan Joshi', source: 'Phone', vehicle: 'Car', status: 'NEW' },
  { id: 'LD-403', name: 'Kabir Kulkarni (18)', source: 'Walk-in', vehicle: 'Car + Licence', status: 'DOCS_PENDING' },
];

export const CANDIDATE_INSTRUCTORS = [
  { id: 'CND-101', name: 'Nikhil Sawant', vehicleType: 'CAR', experience: '5 yrs', status: 'PENDING' },
  { id: 'CND-102', name: 'Pooja Shinde', vehicleType: 'CAR & SCOOTER', experience: '4 yrs', status: 'PENDING' },
  { id: 'CND-103', name: 'Amit Gokhale', vehicleType: 'SCOOTER', experience: '3 yrs', status: 'PENDING' },
];

export const INSTRUCTOR_TODAY_SCHEDULE = [
  { id: 'SL-01', time: '06:15 AM', learner: 'Aarav Deshmukh', lesson: 'Lesson 14 / 20', pickup: 'Kothrud', status: 'COMPLETED' },
  { id: 'SL-02', time: '07:00 AM', learner: 'Kabir Kulkarni', lesson: 'Lesson 12 / 20', pickup: 'FC Road', status: 'SCHEDULED' },
  { id: 'SL-03', time: '08:00 AM', learner: 'Ananya Patil', lesson: 'Lesson 12 / 20', pickup: 'Shivajinagar', status: 'SCHEDULED' },
  { id: 'SL-04', time: '09:00 AM', learner: 'Devika Rao', lesson: 'Refresher (60 min)', pickup: 'Aundh', status: 'SCHEDULED' },
];

export const LEARNER_UPCOMING_SLOTS = [
  { id: 'LS-12', date: 'Tomorrow', time: '07:00 AM', instructor: 'Rajesh Kulkarni', vehicle: 'Car 4', pickup: 'Home pick-up', type: 'COURSE' },
  { id: 'LS-13', date: 'Mon, 28 Dec', time: '07:00 AM', instructor: 'Rajesh Kulkarni', vehicle: 'Car 4', pickup: 'Home pick-up', type: 'COURSE' },
  { id: 'LS-14', date: 'Tue, 29 Dec', time: '07:00 AM', instructor: 'Rajesh Kulkarni', vehicle: 'Car 4', pickup: 'Home pick-up', type: 'COURSE' },
];

export const LL_MOCK_QUESTIONS = [
  {
    id: 'q1',
    question: 'What is the minimum wait period after receiving a Learner’s Licence (LL) before taking the RTO driving test?',
    options: ['7 days', '15 days', '30 days', '90 days'],
    answerIndex: 2,
    explanation: 'You must hold a valid Learner’s Licence for at least 30 days before the permanent driving test.',
  },
  {
    id: 'q2',
    question: 'How long does an Indian Learner’s Licence remain valid from the date of issue?',
    options: ['3 months', '6 months', '1 year', '5 years'],
    answerIndex: 1,
    explanation: 'A Learner’s Licence expires after 6 months; FirstGear sends automated expiry alerts.',
  },
  {
    id: 'q3',
    question: 'On a steep uphill start in a manual car, what prevents the car from rolling backward?',
    options: ['Honking twice', 'Clutch biting point + handbrake/footbrake release', 'Shifting to 3rd gear', 'Turning headlights on'],
    answerIndex: 1,
    explanation: 'Holding the biting point while smoothly releasing the brake prevents rollback.',
  },
  {
    id: 'q4',
    question: 'When approaching a pedestrian zebra crossing with people waiting, what must you do?',
    options: ['Accelerate past quickly', 'Stop and give way to pedestrians', 'Flash beams and keep moving', 'Overtake from the left'],
    answerIndex: 1,
    explanation: 'Pedestrians always have right of way at a zebra crossing.',
  },
  {
    id: 'q5',
    question: 'Under FirstGear’s 3-hour rule, cancelling less than how many hours before a lesson still deducts 1 lesson?',
    options: ['30 minutes', '1 hour', '3 hours', '24 hours'],
    answerIndex: 2,
    explanation: 'Cancelling ≥3 hours ahead frees the slot with no deduction; <3 hours marks LATE_CANCEL.',
  },
];

export const ADMIN_METRICS = {
  daily: {
    revenue: '₹28,400',
    pendingDues: '₹1,14,500',
    conversion: '38%',
    passRate: '86%',
    topCourse: 'Car + Licence (₹10,500)',
    fleetCost: '₹4,120 fuel & upkeep',
  },
  weekly: {
    revenue: '₹1,92,800',
    pendingDues: '₹1,14,500',
    conversion: '41%',
    passRate: '88%',
    topCourse: 'Car + Licence (₹10,500)',
    fleetCost: '₹26,900 fuel & service',
  },
  monthly: {
    revenue: '₹8,46,200',
    pendingDues: '₹1,14,500',
    conversion: '44%',
    passRate: '89%',
    topCourse: 'Car + Licence (47% share)',
    fleetCost: '₹1,08,400 (Car 7 highest)',
  },
};

export const EXTRA_INSTRUCTORS = [
  { id: 'INS-01', name: 'Rajesh Kulkarni', note: 'Primary · Free', shift: 'Morning', vehicle: 'Car 4' },
  { id: 'INS-02', name: 'Meera Joshi (Woman Instructor)', note: 'Available', shift: 'Morning / Evening', vehicle: 'Car 9' },
  { id: 'INS-03', name: 'Sanjay Bhosale', note: 'Available', shift: 'Evening', vehicle: 'Car 2' },
];

export const CHAT_QUICK_REPLIES = [
  {
    prompt: '3-hour cancel rule',
    reply: 'Cancel or reschedule free at least 3 hours before start time. Cancelling under 3 hours marks LATE_CANCEL and deducts 1 lesson.',
  },
  {
    prompt: 'Woman instructor',
    reply: 'Request a woman instructor directly when booking a course or extra lesson across morning & evening shifts (6 AM–8 PM).',
  },
  {
    prompt: 'Split payment & GST',
    reply: 'Pay via Cash, Card, or UPI (e.g., 50% on joining, 50% pre-test). Car + Licence clearly separates GST school service fees (₹9,000) from pass-through government RTO fees (₹1,500).',
  },
  {
    prompt: 'Car 7 broke down',
    reply: 'Report a breakdown to emit VEHICLE_BREAKDOWN — only today’s slot flips to NEEDS_SUBSTITUTE so the remaining 19–29 days stay untouched.',
  },
];
