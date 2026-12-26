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
      { id: 'notifications', label: 'Alerts & Queue' },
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
    label: 'Parent (Paying)',
    workspaceTitle: 'Parent Console',
    workspaceSubtitle: 'Child analytics, schedule, RTO status, documents & payments.',
    navLinks: [
      { label: 'Progress', tab: 'progress' },
      { label: 'Schedule', tab: 'schedule' },
      { label: 'Instructors', tab: 'instructors' },
      { label: 'Mock Tests', tab: 'mockTest' },
      { label: 'RTO Dates', tab: 'rto' },
      { label: 'Documents', tab: 'documents' },
      { label: 'Billing & Pay', tab: 'billing' },
      { label: 'Inbox', tab: 'inbox' },
      { label: 'Account', tab: 'account' },
    ],
    urgentLinks: { breakdown: false, reschedule: true, support: true },
    showBreakdownFab: false,
    allowedModals: ['booking', 'gst', 'rto', 'chat'],
    quickActions: [],
    workspaceTabs: [
      { id: 'progress', label: 'Child Analytics' },
      { id: 'schedule', label: 'Child Schedule' },
      { id: 'instructors', label: 'Instructors' },
      { id: 'mockTest', label: 'Mock Tests' },
      { id: 'rto', label: 'RTO Status' },
      { id: 'documents', label: 'Documents' },
      { id: 'billing', label: 'Billing & Pay' },
      { id: 'inbox', label: 'Inbox' },
      { id: 'account', label: 'Account' },
    ],
  },

  CHILD: {
    id: 'CHILD',
    group: 'User',
    label: 'Learner (Child)',
    workspaceTitle: 'Learner Console',
    workspaceSubtitle: 'Schedule, instructors, progress, mock tests & RTO dates.',
    navLinks: [
      { label: 'Schedule', tab: 'schedule' },
      { label: 'Instructors', tab: 'instructors' },
      { label: 'Progress', tab: 'progress' },
      { label: 'LL Mock Test', tab: 'mockTest' },
      { label: 'RTO Dates', tab: 'rto' },
      { label: 'Documents', tab: 'documents' },
      { label: 'Inbox', tab: 'inbox' },
      { label: 'Account', tab: 'account' },
    ],
    urgentLinks: { breakdown: false, reschedule: false, support: true },
    showBreakdownFab: false,
    // STRICTLY NO billing or payment modals for CHILD
    allowedModals: ['rto', 'chat'],
    quickActions: [],
    workspaceTabs: [
      { id: 'schedule', label: 'My Schedule' },
      { id: 'instructors', label: 'Instructors' },
      { id: 'progress', label: 'Skill Progress' },
      { id: 'mockTest', label: 'LL Mock Test' },
      { id: 'rto', label: 'RTO Dates' },
      { id: 'documents', label: 'Documents' },
      { id: 'inbox', label: 'Inbox' },
      { id: 'account', label: 'Account' },
    ],
  },

  SELF: {
    id: 'SELF',
    group: 'User',
    label: 'Learner (Self-Paying)',
    workspaceTitle: 'Learner Console',
    workspaceSubtitle: 'Course booking, schedule, progress, mock tests, RTO & own payments.',
    navLinks: [
      { label: 'Schedule', tab: 'schedule' },
      { label: 'Instructors', tab: 'instructors' },
      { label: 'Progress', tab: 'progress' },
      { label: 'LL Mock Test', tab: 'mockTest' },
      { label: 'RTO Dates', tab: 'rto' },
      { label: 'Documents', tab: 'documents' },
      { label: 'Billing & Pay', tab: 'billing' },
      { label: 'Inbox', tab: 'inbox' },
      { label: 'Account', tab: 'account' },
    ],
    urgentLinks: { breakdown: false, reschedule: true, support: true },
    showBreakdownFab: false,
    allowedModals: ['booking', 'gst', 'rto', 'chat'],
    quickActions: [],
    workspaceTabs: [
      { id: 'schedule', label: 'My Schedule' },
      { id: 'instructors', label: 'Instructors' },
      { id: 'progress', label: 'Skill Progress' },
      { id: 'mockTest', label: 'LL Mock Test' },
      { id: 'rto', label: 'RTO Dates' },
      { id: 'documents', label: 'Documents' },
      { id: 'billing', label: 'Billing & Pay' },
      { id: 'inbox', label: 'Inbox' },
      { id: 'account', label: 'Account' },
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
      { id: 'notifications', label: 'Alerts & Queue' },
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
