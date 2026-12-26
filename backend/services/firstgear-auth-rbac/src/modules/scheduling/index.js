'use strict';

const { ROLES } = require('../auth/constants');

function createSchedulingModule() {
  // instructorId -> Set<learnerId> (used via internal service method for Gateway IDOR checks)
  const assignments = new Map();

  function assignInstructorToLearner(instructorId, learnerId) {
    if (!assignments.has(instructorId)) {
      assignments.set(instructorId, new Set());
    }
    assignments.get(instructorId).add(learnerId);
  }

  async function isInstructorAssignedToLearner(instructorId, learnerId) {
    const set = assignments.get(instructorId);
    return Boolean(set && set.has(learnerId));
  }

  function registerRoutes(router, { gateway }) {
    const {
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      authorize,
      requireLearnerAccess,
      requireInstructorAccess,
    } = gateway;

    router.get(
      '/api/v1/scheduling/instructors/:instructorId/schedule',
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      requireInstructorAccess({ paramName: 'instructorId', allowOfficeStaff: true }),
      async (req, res) => {
        res.json(200, { instructorId: req.params.instructorId, slots: [] });
      }
    );

    router.get(
      '/api/v1/scheduling/learners/:learnerId/schedule',
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: true }),
      async (req, res) => {
        res.json(200, { learnerId: req.params.learnerId, slots: [] });
      }
    );

    // Extra lesson booking: allowed for ADMIN, OFFICE_STAFF, and own SELF (blocked for CHILD & PARENT)
    router.post(
      '/api/v1/scheduling/learners/:learnerId/extra-lesson',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.SELF),
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: false }),
      async (req, res) => {
        res.json(201, { learnerId: req.params.learnerId, slotType: 'EXTRA', feeInr: 450, status: 'BOOKED' });
      }
    );

    router.post(
      '/api/v1/scheduling/learners/:learnerId/slots/:slotId/cancel',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.SELF),
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: false }),
      async (req, res) => {
        res.json(200, { slotId: req.params.slotId, status: 'CANCELLED' });
      }
    );

    router.post(
      '/api/v1/scheduling/instructors/:instructorId/slots/:slotId/breakdown',
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      authorize(ROLES.ADMIN, ROLES.INSTRUCTOR),
      requireInstructorAccess({ paramName: 'instructorId', allowOfficeStaff: false }),
      async (req, res) => {
        res.json(200, { slotId: req.params.slotId, status: 'NEEDS_SUBSTITUTE' });
      }
    );
  }

  return {
    registerRoutes,
    assignInstructorToLearner,
    isInstructorAssignedToLearner,
  };
}

module.exports = { createSchedulingModule };
