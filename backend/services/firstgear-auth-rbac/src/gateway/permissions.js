'use strict';

const { ROLES } = require('../modules/auth/constants');

/**
 * Explicit, default-deny permission matrix matching Flow A of the FirstGear architecture.
 * ADMIN has full wildcard access; every other role gets only the exact permissions listed.
 */
const PERMISSIONS = Object.freeze({
  STAFF_SEED: 'staff:seed',
  USERS_MANAGE: 'users:manage',
  PARENT_CHILD_LINK: 'links:parent-child:write',

  INSTRUCTOR_EVALUATION_READ: 'onboarding:evaluations:read',
  INSTRUCTOR_EVALUATION_WRITE: 'onboarding:evaluations:write',
  INSTRUCTOR_PROFILE_WRITE: 'onboarding:instructor-profile:write',
  LEARNER_ENROLL: 'onboarding:learners:write',
  DOCUMENTS_WRITE: 'onboarding:documents:write',
  DOCUMENTS_READ: 'onboarding:documents:read',

  SCHEDULE_INSTRUCTOR_READ: 'scheduling:instructor:read',
  SCHEDULE_LEARNER_READ: 'scheduling:learner:read',
  SCHEDULE_EXTRA_BOOK: 'scheduling:extra-lesson:write',
  SCHEDULE_CANCEL: 'scheduling:slot:cancel',
  SCHEDULE_BREAKDOWN_REPORT: 'scheduling:breakdown:write',

  PAYMENTS_READ: 'payments:read',
  PAYMENTS_WRITE: 'payments:write',
  PAYMENTS_OFFLINE_WRITE: 'payments:offline:write',
  BILLING_INVOICES_READ: 'billing:invoices:read',
  BILLING_PAYOUTS_READ: 'billing:payouts:read',

  FLEET_VEHICLES_READ: 'fleet:vehicles:read',
  FLEET_VEHICLES_WRITE: 'fleet:vehicles:write',
  FLEET_BREAKDOWN_WRITE: 'fleet:breakdown:write',
  RTO_READ: 'rto:read',
  RTO_WRITE: 'rto:write',

  PROGRESS_READ: 'progress:read',
  PROGRESS_WRITE: 'progress:write',
  MOCK_TESTS_READ: 'mock-tests:read',
  MOCK_TESTS_WRITE: 'mock-tests:write',

  AUDIT_LOGS_READ: 'audit:logs:read',
  ANALYTICS_DASHBOARD_READ: 'analytics:dashboard:read',
  NOTIFICATIONS_ALL_READ: 'notifications:all:read',
  NOTIFICATIONS_SELF_READ: 'notifications:self:read',
});

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.ADMIN]: Object.freeze(['*']),

  [ROLES.FIELD_STAFF]: Object.freeze([
    PERMISSIONS.INSTRUCTOR_EVALUATION_READ,
    PERMISSIONS.INSTRUCTOR_EVALUATION_WRITE,
    PERMISSIONS.NOTIFICATIONS_SELF_READ,
  ]),

  [ROLES.OFFICE_STAFF]: Object.freeze([
    PERMISSIONS.PARENT_CHILD_LINK,
    PERMISSIONS.LEARNER_ENROLL,
    PERMISSIONS.DOCUMENTS_READ,
    PERMISSIONS.DOCUMENTS_WRITE,
    PERMISSIONS.SCHEDULE_INSTRUCTOR_READ,
    PERMISSIONS.SCHEDULE_LEARNER_READ,
    PERMISSIONS.SCHEDULE_EXTRA_BOOK,
    PERMISSIONS.SCHEDULE_CANCEL,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.PAYMENTS_WRITE,
    PERMISSIONS.PAYMENTS_OFFLINE_WRITE,
    PERMISSIONS.BILLING_INVOICES_READ,
    PERMISSIONS.FLEET_VEHICLES_READ,
    PERMISSIONS.RTO_READ,
    PERMISSIONS.RTO_WRITE,
    PERMISSIONS.PROGRESS_READ,
    PERMISSIONS.MOCK_TESTS_READ,
    PERMISSIONS.NOTIFICATIONS_SELF_READ,
  ]),

  [ROLES.INSTRUCTOR]: Object.freeze([
    PERMISSIONS.INSTRUCTOR_PROFILE_WRITE,
    PERMISSIONS.SCHEDULE_INSTRUCTOR_READ,
    PERMISSIONS.SCHEDULE_LEARNER_READ,
    PERMISSIONS.SCHEDULE_BREAKDOWN_REPORT,
    PERMISSIONS.FLEET_VEHICLES_READ,
    PERMISSIONS.FLEET_BREAKDOWN_WRITE,
    PERMISSIONS.PROGRESS_READ,
    PERMISSIONS.PROGRESS_WRITE,
    PERMISSIONS.MOCK_TESTS_READ,
    PERMISSIONS.BILLING_PAYOUTS_READ,
    PERMISSIONS.NOTIFICATIONS_SELF_READ,
  ]),

  [ROLES.PARENT]: Object.freeze([
    PERMISSIONS.DOCUMENTS_READ,
    PERMISSIONS.SCHEDULE_LEARNER_READ,
    PERMISSIONS.PROGRESS_READ,
    PERMISSIONS.MOCK_TESTS_READ,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.PAYMENTS_WRITE,
    PERMISSIONS.BILLING_INVOICES_READ,
    PERMISSIONS.NOTIFICATIONS_SELF_READ,
  ]),

  // CHILD is strictly read-only on schedule, progress & mock tests; zero billing/payment permissions
  [ROLES.CHILD]: Object.freeze([
    PERMISSIONS.DOCUMENTS_READ,
    PERMISSIONS.SCHEDULE_LEARNER_READ,
    PERMISSIONS.PROGRESS_READ,
    PERMISSIONS.MOCK_TESTS_READ,
    PERMISSIONS.NOTIFICATIONS_SELF_READ,
  ]),

  [ROLES.SELF]: Object.freeze([
    PERMISSIONS.DOCUMENTS_READ,
    PERMISSIONS.SCHEDULE_LEARNER_READ,
    PERMISSIONS.SCHEDULE_EXTRA_BOOK,
    PERMISSIONS.SCHEDULE_CANCEL,
    PERMISSIONS.PROGRESS_READ,
    PERMISSIONS.MOCK_TESTS_READ,
    PERMISSIONS.MOCK_TESTS_WRITE,
    PERMISSIONS.PAYMENTS_READ,
    PERMISSIONS.PAYMENTS_WRITE,
    PERMISSIONS.BILLING_INVOICES_READ,
    PERMISSIONS.NOTIFICATIONS_SELF_READ,
  ]),
});

function hasPermission(role, permission) {
  const perms = ROLE_PERMISSIONS[role];
  if (!perms) return false;
  return perms.includes('*') || perms.includes(permission);
}

function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || Object.freeze([]);
}

module.exports = {
  PERMISSIONS,
  ROLE_PERMISSIONS,
  hasPermission,
  getPermissionsForRole,
};
