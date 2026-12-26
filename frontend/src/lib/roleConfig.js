/* ==========================================================================
   FirstGear Driving School — Single Source of Truth RBAC Visibility Config
   Strictly isolates navigation, QuickActions, FABs, workspace tabs, and modals
   per authenticated role. Zero cross-role tabs or 403 preview cards.
   ========================================================================== */

export const ROLE_CONFIG = {
  ADMIN: {
    id: 'ADMIN',
    label: 'Admin',
    workspaceTitle: 'Admin Executive Workspace',
    workspaceSubtitle: 'Analytics, immutable audit logs, staff seeding, instructor payroll & fleet status.',
    demoUser: {
      id: 'USR-ADM-001',
      name: 'Vikram Deshmukh',
      email: 'admin@firstgear.in',
      role: 'ADMIN',
      token: 'demo-jwt-admin',
      profileComplete: true,
    },
    navLinks: [
      { label: 'Analytics', tab: 'analytics' },
      { label: 'Audit Logs', tab: 'audits' },
      { label: 'Staff', tab: 'staff' },
      { label: 'Payroll', tab: 'payroll' },
      { label: 'Fleet', tab: 'fleet' },
    ],
    urgentLinks: { breakdown: true, reschedule: false, support: true },
    showBreakdownFab: true,
    allowedModals: ['breakdown', 'fleet', 'chat'],
    quickActions: [
      { id: 'adm-analytics', icon: 'barChart', title: 'Executive Analytics', meta: 'Daily / weekly / monthly + CSV', tab: 'analytics' },
      { id: 'adm-audits', icon: 'fileText', title: 'Immutable Audit Logs', meta: 'All domain events trail', tab: 'audits' },
      { id: 'adm-staff', icon: 'userPlus', title: 'Seed Staff Accounts', meta: 'FIELD_STAFF & OFFICE_STAFF', tab: 'staff' },
      { id: 'adm-breakdown', icon: 'alertTriangle', title: 'Fleet & Breakdowns', meta: '12 cars · 6 scooters status', modal: { type: 'breakdown', initialTab: 'fleet' }, urgent: true },
    ],
    workspaceTabs: [
      { id: 'analytics', label: 'Analytics' },
      { id: 'audits', label: 'Audit Logs' },
      { id: 'staff', label: 'Staff Management' },
      { id: 'payroll', label: 'Instructor Payroll' },
      { id: 'fleet', label: 'Fleet Overview' },
    ],
  },

  FIELD_STAFF: {
    id: 'FIELD_STAFF',
    label: 'Field Staff',
    workspaceTitle: 'Instructor Evaluation Desk',
    workspaceSubtitle: 'Practical skill testing queue and automated onboarding credential triggers.',
    demoUser: {
      id: 'USR-FLD-004',
      name: 'Manish Joshi',
      email: 'field@firstgear.in',
      role: 'FIELD_STAFF',
      token: 'demo-jwt-field',
      profileComplete: true,
    },
    navLinks: [
      { label: 'Candidate Queue', tab: 'queue' },
      { label: 'Skill Evaluation', tab: 'evaluate' },
    ],
    urgentLinks: { breakdown: false, reschedule: false, support: true },
    showBreakdownFab: false,
    allowedModals: ['chat'],
    quickActions: [
      { id: 'fld-queue', icon: 'users', title: 'Pending Candidates', meta: '3 instructors awaiting test', tab: 'queue' },
      { id: 'fld-eval', icon: 'clipboardCheck', title: 'Evaluate Candidate', meta: 'Mark PASS / FAIL on road test', tab: 'evaluate' },
    ],
    workspaceTabs: [
      { id: 'queue', label: 'Candidate Queue' },
      { id: 'evaluate', label: 'Skill Evaluation' },
    ],
  },

  OFFICE_STAFF: {
    id: 'OFFICE_STAFF',
    label: 'Office Staff',
    workspaceTitle: 'Front Office & CRM Workspace',
    workspaceSubtitle: 'Omnichannel enquiries, dual-track registrations, GST billing & RTO paperwork.',
    demoUser: {
      id: 'USR-OFF-009',
      name: 'Sneha Deshpande',
      email: 'office@firstgear.in',
      role: 'OFFICE_STAFF',
      token: 'demo-jwt-office',
      profileComplete: true,
    },
    navLinks: [
      { label: 'Enquiries', tab: 'enquiries' },
      { label: 'Registration', tab: 'register' },
      { label: 'Billing & GST', tab: 'billing' },
      { label: 'RTO Dates', tab: 'rto' },
      { label: 'Fleet', modal: { type: 'breakdown', initialTab: 'fleet' } },
    ],
    urgentLinks: { breakdown: true, reschedule: true, support: true },
    showBreakdownFab: true,
    allowedModals: ['booking', 'gst', 'rto', 'breakdown', 'fleet', 'chat'],
    quickActions: [
      { id: 'off-crm', icon: 'users', title: 'Enquiry CRM', meta: 'Phone / Walk-in / WhatsApp', tab: 'enquiries' },
      { id: 'off-reg', icon: 'userPlus', title: 'Dual-Track Registration', meta: 'SELF or PARENT + CHILD', modal: { type: 'booking', mode: 'register' } },
      { id: 'off-gst', icon: 'fileText', title: 'Billing & Offline Fees', meta: 'GST split, Cash / Card / UPI', tab: 'billing' },
      { id: 'off-breakdown', icon: 'alertTriangle', title: 'Report a breakdown', meta: 'Swap standby vehicle & notify', modal: { type: 'breakdown', initialTab: 'breakdown' }, urgent: true },
    ],
    workspaceTabs: [
      { id: 'enquiries', label: 'Enquiry CRM' },
      { id: 'register', label: 'Registration' },
      { id: 'billing', label: 'Billing & GST' },
      { id: 'rto', label: 'RTO Dates' },
    ],
  },

  INSTRUCTOR: {
    id: 'INSTRUCTOR',
    label: 'Instructor',
    workspaceTitle: 'Instructor Daily Workspace',
    workspaceSubtitle: 'Assigned schedule, post-lesson skill notes, breakdown reporting & MTD payout.',
    demoUser: {
      id: 'USR-INS-001',
      name: 'Rajesh Kulkarni',
      email: 'rajesh@firstgear.in',
      role: 'INSTRUCTOR',
      token: 'demo-jwt-instructor',
      profileComplete: false,
      assignedVehicle: 'Car 4 (MH-12-FG-0404)',
    },
    navLinks: [
      { label: 'Today’s Schedule', tab: 'schedule' },
      { label: 'Skill Logger', tab: 'skills' },
      { label: 'Hours & Payout', tab: 'payout' },
    ],
    urgentLinks: { breakdown: true, reschedule: false, support: true },
    showBreakdownFab: true,
    allowedModals: ['breakdown', 'chat'],
    quickActions: [
      { id: 'ins-sched', icon: 'calendar', title: 'Today’s Assigned Slots', meta: 'Car 4 · 6:00 AM–1:00 PM', tab: 'schedule' },
      { id: 'ins-skills', icon: 'clipboardCheck', title: 'Log Lesson Skills', meta: 'Steering, parking & hill start', tab: 'skills' },
      { id: 'ins-payout', icon: 'wallet', title: 'MTD Hours & Payout', meta: '94.5 hrs verified this month', tab: 'payout' },
      { id: 'ins-breakdown', icon: 'alertTriangle', title: 'Report Breakdown', meta: 'Trigger single-day car swap', modal: { type: 'breakdown', initialTab: 'breakdown' }, urgent: true },
    ],
    workspaceTabs: [
      { id: 'schedule', label: 'Today’s Schedule' },
      { id: 'skills', label: 'Skill Logger' },
      { id: 'payout', label: 'MTD Hours & Payout' },
    ],
  },

  PARENT: {
    id: 'PARENT',
    label: 'Parent',
    workspaceTitle: 'Parent Monitoring & Billing',
    workspaceSubtitle: 'Track Kabir Kulkarni’s lessons, shared skill notes, RTO dates & GST billing.',
    demoUser: {
      id: 'USR-PAR-012',
      name: 'Suresh Kulkarni',
      email: 'suresh.k@example.com',
      role: 'PARENT',
      token: 'demo-jwt-parent',
      profileComplete: true,
      linkedChildName: 'Kabir Kulkarni',
    },
    navLinks: [
      { label: 'Child Schedule', tab: 'schedule' },
      { label: 'Skill Progress', tab: 'progress' },
      { label: 'Extra Lesson', modal: { type: 'booking', mode: 'extraLesson' } },
      { label: 'Billing & GST', tab: 'billing' },
      { label: 'RTO Dates', tab: 'rto' },
    ],
    urgentLinks: { breakdown: false, reschedule: true, support: true },
    showBreakdownFab: false,
    allowedModals: ['booking', 'gst', 'rto', 'chat'],
    quickActions: [
      { id: 'par-sched', icon: 'calendar', title: 'Schedule & 3-Hr Rule', meta: 'Lesson 12 / 20 · 8 remaining', tab: 'schedule' },
      { id: 'par-extra', icon: 'calendarPlus', title: 'Book Extra Lesson', meta: '₹450 · Primary instructor first', modal: { type: 'booking', mode: 'extraLesson' } },
      { id: 'par-bill', icon: 'fileText', title: 'GST Invoice & Dues', meta: 'Balance ₹5,250 before test', tab: 'billing' },
      { id: 'par-rto', icon: 'shieldCheck', title: 'RTO Licence Dates', meta: '30-day wait & 6-month expiry', tab: 'rto' },
    ],
    workspaceTabs: [
      { id: 'schedule', label: 'Schedule & Countdown' },
      { id: 'progress', label: 'Shared Skill Progress' },
      { id: 'billing', label: 'GST Invoice & Dues' },
      { id: 'rto', label: 'RTO Dates' },
    ],
  },

  CHILD: {
    id: 'CHILD',
    label: 'Learner (Child)',
    workspaceTitle: 'My Driving Lessons',
    workspaceSubtitle: 'Read-only timetable, lesson countdown, shared progress & LL practice tests.',
    demoUser: {
      id: 'USR-CHD-012',
      name: 'Kabir Kulkarni',
      email: 'kabir.k@example.com',
      role: 'CHILD',
      token: 'demo-jwt-child',
      profileComplete: true,
    },
    navLinks: [
      { label: 'My Schedule', tab: 'schedule' },
      { label: 'Progress', tab: 'progress' },
      { label: 'LL Mock Test', tab: 'mockTest' },
      { label: 'RTO Dates', tab: 'rto' },
    ],
    urgentLinks: { breakdown: false, reschedule: false, support: true },
    showBreakdownFab: false,
    // STRICTLY NO billing / gst / booking payment modals for CHILD
    allowedModals: ['rto', 'chat'],
    quickActions: [
      { id: 'chd-sched', icon: 'calendar', title: 'Upcoming Schedule', meta: 'Read-only · Lesson 12 / 20', tab: 'schedule' },
      { id: 'chd-prog', icon: 'clipboardCheck', title: 'Shared Skill Progress', meta: 'Steering, parking & hill start', tab: 'progress' },
      { id: 'chd-mock', icon: 'shieldCheck', title: 'LL Mock Test', meta: '5-question road-sign quiz', tab: 'mockTest' },
      { id: 'chd-rto', icon: 'clock', title: 'RTO Dates', meta: 'Read-only LL & test dates', tab: 'rto' },
    ],
    workspaceTabs: [
      { id: 'schedule', label: 'My Schedule' },
      { id: 'progress', label: 'Skill Progress' },
      { id: 'mockTest', label: 'LL Mock Test' },
      { id: 'rto', label: 'RTO Dates' },
    ],
  },

  SELF: {
    id: 'SELF',
    label: 'Learner (Self)',
    workspaceTitle: 'My Learner Workspace',
    workspaceSubtitle: 'Schedule, extra lessons, shared progress, LL mock tests, RTO dates & GST billing.',
    demoUser: {
      id: 'USR-SLF-028',
      name: 'Ananya Patil',
      email: 'ananya@example.com',
      role: 'SELF',
      token: 'demo-jwt-self',
      profileComplete: true,
    },
    navLinks: [
      { label: 'Schedule', tab: 'schedule' },
      { label: 'Extra Lesson', modal: { type: 'booking', mode: 'extraLesson' } },
      { label: 'Progress', tab: 'progress' },
      { label: 'LL Mock Test', tab: 'mockTest' },
      { label: 'RTO Dates', tab: 'rto' },
      { label: 'Billing & GST', tab: 'billing' },
    ],
    urgentLinks: { breakdown: false, reschedule: true, support: true },
    showBreakdownFab: false,
    allowedModals: ['booking', 'gst', 'rto', 'chat'],
    quickActions: [
      { id: 'slf-sched', icon: 'calendar', title: 'Schedule & 3-Hr Rule', meta: 'Lesson 12 / 20 · 8 remaining', tab: 'schedule' },
      { id: 'slf-extra', icon: 'calendarPlus', title: 'Book Extra Lesson', meta: '₹450 · Primary instructor first', modal: { type: 'booking', mode: 'extraLesson' } },
      { id: 'slf-mock', icon: 'shieldCheck', title: 'LL Mock Test', meta: '5-question readiness quiz', tab: 'mockTest' },
      { id: 'slf-bill', icon: 'fileText', title: 'GST Invoice & Dues', meta: 'Own split payments & receipts', tab: 'billing' },
    ],
    workspaceTabs: [
      { id: 'schedule', label: 'Schedule & Countdown' },
      { id: 'progress', label: 'Skill Progress' },
      { id: 'mockTest', label: 'LL Mock Test' },
      { id: 'rto', label: 'RTO Dates' },
      { id: 'billing', label: 'GST Invoice & Dues' },
    ],
  },
};

export function getRoleConfig(role) {
  return role && ROLE_CONFIG[role] ? ROLE_CONFIG[role] : null;
}

export function isModalAllowedForRole(modalType, role) {
  if (!role) return true; // Public landing page keeps showcase modals available
  if (modalType === 'login') return true;
  const cfg = getRoleConfig(role);
  if (!cfg) return false;
  return cfg.allowedModals.includes(modalType);
}
