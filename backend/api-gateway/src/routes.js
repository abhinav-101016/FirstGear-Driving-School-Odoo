'use strict';

/**
 * Longest-prefix route table connecting all 7 FirstGear microservices.
 * Flags:
 *   - requireAuth: gateway verifies JWT before proxying
 *   - blockChild:  hard 403 Forbidden for CHILD / LEARNER_CHILD roles
 *   - adminOnly:   hard 403 Forbidden for non-ADMIN roles (except dev token / health)
 */
const ROUTE_RULES = Object.freeze([
  // 1. Auth & RBAC (Module 1)
  { prefix: '/api/v1/auth', service: 'auth', requireAuth: false },

  // 2. Onboarding & CRM (Module 2 — Instructor profiles, evaluations, leads & registrations)
  { prefix: '/api/field', service: 'onboarding', requireAuth: true, allowedRoles: ['ADMIN', 'OFFICE_STAFF', 'FIELD_STAFF'] },
  { prefix: '/api/instructors', service: 'onboarding', requireAuth: true, allowedRoles: ['ADMIN', 'OFFICE_STAFF', 'INSTRUCTOR'] },
  { prefix: '/api/leads', service: 'onboarding', requireAuth: true, allowedRoles: ['ADMIN', 'OFFICE_STAFF'] },
  { prefix: '/api/enrollments', service: 'onboarding', requireAuth: true, allowedRoles: ['ADMIN', 'OFFICE_STAFF'] },
  { prefix: '/api/documents', service: 'onboarding', requireAuth: true, allowedRoles: ['ADMIN', 'OFFICE_STAFF', 'SELF', 'PARENT'] },
  { prefix: '/api/learners', service: 'onboarding', requireAuth: true, allowedRoles: ['ADMIN', 'OFFICE_STAFF', 'INSTRUCTOR', 'PARENT', 'SELF', 'CHILD'] },

  // 3. Scheduling, Quota & Conflict Engine (Module 3)
  { prefix: '/api/scheduling', service: 'scheduling', requireAuth: true },

  // 4. Billing, GST Invoices, Split Payments & Payroll (Module 4) — HARD CHILD BLOCK!
  { prefix: '/api/v1/billing', service: 'billing', requireAuth: true, blockChild: true, blockRoles: ['FLEET_STAFF'] },
  { prefix: '/api/v1/payments', service: 'billing', requireAuth: true, blockChild: true, blockRoles: ['FLEET_STAFF'] },
  { prefix: '/api/billing', service: 'billing', requireAuth: true, blockChild: true, blockRoles: ['FLEET_STAFF'], rewriteFrom: '/api/billing', rewriteTo: '/billing' },
  { prefix: '/api/payments', service: 'billing', requireAuth: true, blockChild: true, blockRoles: ['FLEET_STAFF'], rewriteFrom: '/api/payments', rewriteTo: '/payments' },
  { prefix: '/billing', service: 'billing', requireAuth: true, blockChild: true, blockRoles: ['FLEET_STAFF'] },
  { prefix: '/payments', service: 'billing', requireAuth: true, blockChild: true, blockRoles: ['FLEET_STAFF'] },
  { prefix: '/api/admin/payroll', service: 'billing', requireAuth: true, blockChild: true, blockRoles: ['FLEET_STAFF'] },

  // 5. Fleet, Progress, Mock Tests & RTO Pipeline (Module 5)
  { prefix: '/api/fleet', service: 'fleet', requireAuth: true, allowedRoles: ['ADMIN', 'FLEET_STAFF', 'OFFICE_STAFF', 'INSTRUCTOR'] },
  { prefix: '/api/progress', service: 'fleet', requireAuth: true },
  { prefix: '/api/mock-tests', service: 'fleet', requireAuth: true },
  { prefix: '/api/rto', service: 'fleet', requireAuth: true },
  { prefix: '/api/v1/rto', service: 'fleet', requireAuth: true },
  { prefix: '/api/v1/reviews/summary', service: 'fleet', requireAuth: false },
  { prefix: '/api/v1/reviews', service: 'fleet', requireAuth: true },

  // 6. Audit, Executive Analytics & Exports (Module 6) — ADMIN ONLY on audits/analytics!
  { prefix: '/api/admin/analytics', service: 'audit', requireAuth: true, adminOnly: true },
  { prefix: '/api/admin/audits', service: 'audit', requireAuth: true, adminOnly: true },
  { prefix: '/api/admin/notifications', service: 'audit', requireAuth: true },
  { prefix: '/api/admin/health', service: 'audit', requireAuth: false },
  { prefix: '/api/admin/dev/token', service: 'audit', requireAuth: false },

  // 7. Notifications, Templates, Reminders & Retry Engine (Module 7)
  { prefix: '/api/notifications', service: 'notifications', requireAuth: true },
]);

// Paths allowed without a JWT even under protected prefixes
const PUBLIC_EXACT_SUFFIXES = Object.freeze([
  '/health',
  '/meta',
  '/dev/token',
]);

// Sort longest prefix first for deterministic matching
const SORTED_RULES = [...ROUTE_RULES].sort((a, b) => b.prefix.length - a.prefix.length);

function matchRoute(pathname) {
  for (const rule of SORTED_RULES) {
    if (pathname === rule.prefix || pathname.startsWith(`${rule.prefix}/`)) {
      const isPublicEndpoint = PUBLIC_EXACT_SUFFIXES.some(
        (suffix) => pathname === `${rule.prefix}${suffix}`
      );
      return {
        ...rule,
        requireAuth: isPublicEndpoint ? false : rule.requireAuth,
      };
    }
  }
  return null;
}

module.exports = { ROUTE_RULES, matchRoute };
