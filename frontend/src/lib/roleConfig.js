/* ==========================================================================
   FirstGear Driving School — RBAC Role Config (4 Profile Groups Only)
     1. Admin (ADMIN)
     2. Instructor (INSTRUCTOR)
     3. User:
          - Parent / Paying (PARENT): child analytics + payments + monitoring
          - Child / Dependent (CHILD): instructors + all learner features (NO payments)
          - Self-Paying (SELF): ALL learner features + own payments
     4. Staff Members (2 types):
          - Vehicle / Fleet Staff (FLEET_STAFF)
          - Instructor & Profiles Staff (OFFICE_STAFF)
   Zero demo users, zero hardcoded JWTs.
   ========================================================================== */

export const PROFILE_GROUPS = [
  { group: '1. Admin', roles: ['ADMIN'] },
  { group: '2. Instructor', roles: ['INSTRUCTOR'] },
  { group: '3. User', roles: ['PARENT', 'CHILD', 'SELF'] },
  { group: '4. Staff Members', roles: ['FLEET_STAFF', 'OFFICE_STAFF'] },
];

export const ROLE_CONFIG = {
  ADMIN: {
    id: 'ADMIN',
    group: 'Admin',
    label: 'Admin',
    workspaceTitle: 'Operations Console',
    workspaceSubtitle: 'FirstGear Driving School · Pune',
    navLinks: [
      { label: 'Overview', tab: 'analytics' },
      { label: 'Sales & Dues', tab: 'billing' },
      { label: 'Staff & Users', tab: 'staff' },
      { label: 'Payroll', tab: 'payroll' },
      { label: 'Fleet', tab: 'fleet' },
      { label: 'Audit Log', tab: 'audits' },
    ],
    urgentLinks: { breakdown: true, reschedule: false, support: true },
    showBreakdownFab: true,
    allowedModals: ['breakdown', 'fleet', 'chat'],
    quickActions: [],
    workspaceTabs: [
      { id: 'analytics', label: 'Overview' },
      { id: 'billing', label: 'Sales & Dues' },
      { id: 'staff', label: 'Staff & Users' },
      { id: 'payroll', label: 'Payroll' },
      { id: 'fleet', label: 'Fleet' },
      { id: 'audits', label: 'Audit Log' },
    ],
  },

  INSTRUCTOR: {
    id: 'INSTRUCTOR',
    group: 'Instructor',
    label: 'Instructor',
    workspaceTitle: 'Instructor Console',
    workspaceSubtitle: 'Daily lessons, skill logging, breakdowns, payouts & profile.',
    navLinks: [
      { label: 'My Schedule', tab: 'schedule' },
      { label: 'Skill Logger', tab: 'skills' },
      { label: 'Breakdowns', tab: 'breakdown' },
      { label: 'Payouts', tab: 'payout' },
      { label: 'Profile', tab: 'profile' },
    ],
    urgentLinks: { breakdown: true, reschedule: false, support: true },
    showBreakdownFab: true,
    allowedModals: ['breakdown', 'chat'],
    quickActions: [],
    workspaceTabs: [
      { id: 'schedule', label: 'My Schedule' },
      { id: 'skills', label: 'Skill Logger' },
      { id: 'breakdown', label: 'Breakdowns' },
      { id: 'payout', label: 'Payouts' },
      { id: 'profile', label: 'Profile & Password' },
    ],
  },

  PARENT: {
    id: 'PARENT',
    group: 'User',
    label: 'User — Parent (Paying)',
    workspaceTitle: 'Parent Analytics & Billing',
    workspaceSubtitle: 'Child’s analytics, skill progress, schedule, RTO status & 100% billing/payments.',
    navLinks: [
      { label: 'Child Analytics', tab: 'progress' },
      { label: 'Child Schedule', tab: 'schedule' },
      { label: 'Billing & Pay', tab: 'billing' },
      { label: 'RTO Dates', tab: 'rto' },
    ],
    urgentLinks: { breakdown: false, reschedule: true, support: true },
    showBreakdownFab: false,
    allowedModals: ['booking', 'gst', 'rto', 'chat'],
    quickActions: [
      { id: 'par-prog', icon: 'barChart', title: 'Child Analytics & Progress', meta: 'Skills, attendance & readiness', tab: 'progress' },
      { id: 'par-sched', icon: 'calendar', title: 'Child Schedule', meta: 'Assigned instructor & slots', tab: 'schedule' },
      { id: 'par-bill', icon: 'fileText', title: 'Payments & GST Billing', meta: 'Pay full or split fees', tab: 'billing' },
      { id: 'par-rto', icon: 'shieldCheck', title: 'RTO Status', meta: 'LL & test dates', tab: 'rto' },
    ],
    workspaceTabs: [
      { id: 'progress', label: 'Child Analytics & Progress' },
      { id: 'schedule', label: 'Child Schedule' },
      { id: 'billing', label: 'Billing & Payments' },
      { id: 'rto', label: 'RTO Status' },
    ],
  },

  CHILD: {
    id: 'CHILD',
    group: 'User',
    label: 'User — Learner (Child)',
    workspaceTitle: 'My Driving Lessons',
    workspaceSubtitle: 'Access to instructors, schedule, skill progress, LL mock tests & RTO dates (no payments).',
    navLinks: [
      { label: 'Instructors', tab: 'instructors' },
      { label: 'My Schedule', tab: 'schedule' },
      { label: 'Progress', tab: 'progress' },
      { label: 'LL Mock Test', tab: 'mockTest' },
      { label: 'RTO Dates', tab: 'rto' },
    ],
    urgentLinks: { breakdown: false, reschedule: false, support: true },
    showBreakdownFab: false,
    // STRICTLY NO billing or payment modals for CHILD
    allowedModals: ['rto', 'chat'],
    quickActions: [
      { id: 'chd-inst', icon: 'users', title: 'My Instructors', meta: 'View available instructors', tab: 'instructors' },
      { id: 'chd-sched', icon: 'calendar', title: 'My Schedule', meta: 'Upcoming driving slots', tab: 'schedule' },
      { id: 'chd-prog', icon: 'clipboardCheck', title: 'Skill Progress', meta: 'Instructor ratings & notes', tab: 'progress' },
      { id: 'chd-mock', icon: 'shieldCheck', title: 'LL Mock Test', meta: 'Practice road-sign quiz', tab: 'mockTest' },
    ],
    workspaceTabs: [
      { id: 'instructors', label: 'Instructors' },
      { id: 'schedule', label: 'My Schedule' },
      { id: 'progress', label: 'Skill Progress' },
      { id: 'mockTest', label: 'LL Mock Test' },
      { id: 'rto', label: 'RTO Dates' },
    ],
  },

  SELF: {
    id: 'SELF',
    group: 'User',
    label: 'User — Learner (Self-Paying)',
    workspaceTitle: 'My Complete Learner Workspace',
    workspaceSubtitle: 'Full access: instructors, scheduling, progress, mock tests, RTO dates & own payments.',
    navLinks: [
      { label: 'Instructors', tab: 'instructors' },
      { label: 'Schedule', tab: 'schedule' },
      { label: 'Progress', tab: 'progress' },
      { label: 'LL Mock Test', tab: 'mockTest' },
      { label: 'RTO Dates', tab: 'rto' },
      { label: 'Billing & Pay', tab: 'billing' },
    ],
    urgentLinks: { breakdown: false, reschedule: true, support: true },
    showBreakdownFab: false,
    allowedModals: ['booking', 'gst', 'rto', 'chat'],
    quickActions: [
      { id: 'slf-inst', icon: 'users', title: 'Instructors', meta: 'Browse & book extra lessons', tab: 'instructors' },
      { id: 'slf-sched', icon: 'calendar', title: 'My Schedule', meta: 'Manage & cancel lessons', tab: 'schedule' },
      { id: 'slf-mock', icon: 'shieldCheck', title: 'LL Mock Test', meta: 'Practice & readiness', tab: 'mockTest' },
      { id: 'slf-bill', icon: 'fileText', title: 'Billing & Payments', meta: 'Own invoices & GST receipts', tab: 'billing' },
    ],
    workspaceTabs: [
      { id: 'instructors', label: 'Instructors' },
      { id: 'schedule', label: 'My Schedule' },
      { id: 'progress', label: 'Skill Progress' },
      { id: 'mockTest', label: 'LL Mock Test' },
      { id: 'rto', label: 'RTO Dates' },
      { id: 'billing', label: 'Billing & Payments' },
    ],
  },

  FLEET_STAFF: {
    id: 'FLEET_STAFF',
    group: 'Staff',
    label: 'Vehicle Manager',
    workspaceTitle: 'Fleet Operations Console',
    workspaceSubtitle: 'Vehicles, papers, service/fuel logs, breakdowns & traffic fines.',
    navLinks: [
      { label: 'Vehicles', tab: 'fleet' },
      { label: 'Fuel & Service', tab: 'logs' },
      { label: 'Alerts', tab: 'alerts' },
      { label: 'Breakdowns', tab: 'dispatch' },
      { label: 'Fine Trace', tab: 'fines' },
    ],
    urgentLinks: { breakdown: true, reschedule: false, support: true },
    showBreakdownFab: true,
    allowedModals: ['breakdown', 'fleet', 'chat'],
    quickActions: [],
    workspaceTabs: [
      { id: 'fleet', label: 'Vehicles' },
      { id: 'logs', label: 'Fuel & Service' },
      { id: 'alerts', label: 'Alerts' },
      { id: 'dispatch', label: 'Breakdowns' },
      { id: 'fines', label: 'Fine Trace' },
    ],
  },

  OFFICE_STAFF: {
    id: 'OFFICE_STAFF',
    group: 'Staff',
    label: 'Instructor & Profiles',
    workspaceTitle: 'Instructor & Profiles Console',
    workspaceSubtitle: 'Enquiries, learners, instructor evaluations, shifts, RTO & offline fees.',
    navLinks: [
      { label: 'Enquiries', tab: 'enquiries' },
      { label: 'Learners', tab: 'learners' },
      { label: 'Instructors', tab: 'instructors' },
      { label: 'Evaluations', tab: 'evaluate' },
      { label: 'RTO Pipeline', tab: 'rto' },
      { label: 'Fees & Dues', tab: 'billing' },
    ],
    urgentLinks: { breakdown: false, reschedule: true, support: true },
    showBreakdownFab: false,
    allowedModals: ['booking', 'gst', 'rto', 'chat'],
    quickActions: [],
    workspaceTabs: [
      { id: 'enquiries', label: 'Enquiries' },
      { id: 'learners', label: 'Learners' },
      { id: 'instructors', label: 'Instructors' },
      { id: 'evaluate', label: 'Evaluations' },
      { id: 'rto', label: 'RTO Pipeline' },
      { id: 'billing', label: 'Fees & Dues' },
    ],
  },
};

export function getRoleConfig(role) {
  if (!role) return null;
  if (role === 'FIELD_STAFF') return ROLE_CONFIG.OFFICE_STAFF; // Legacy token alias
  return ROLE_CONFIG[role] || null;
}

export function isModalAllowedForRole(modalType, role) {
  if (!role) return true;
  if (modalType === 'login' || modalType === 'signup') return true;
  const cfg = getRoleConfig(role);
  if (!cfg) return false;
  return cfg.allowedModals.includes(modalType);
}
