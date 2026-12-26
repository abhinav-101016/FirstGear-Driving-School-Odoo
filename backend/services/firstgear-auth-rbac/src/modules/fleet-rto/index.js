'use strict';

const { ROLES } = require('../auth/constants');

function createFleetRtoModule() {
  function registerRoutes(router, { gateway }) {
    const {
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      authorize,
      requireLearnerAccess,
    } = gateway;

    router.get(
      '/api/v1/fleet/vehicles',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
      async (req, res) => {
        res.json(200, { cars: 12, scooters: 6, vehicles: [] });
      }
    );

    router.post(
      '/api/v1/fleet/vehicles',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN),
      async (req, res) => {
        res.json(201, { vehicle: req.body || {} });
      }
    );

    router.post(
      '/api/v1/fleet/vehicles/:vehicleId/breakdown',
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      authorize(ROLES.ADMIN, ROLES.INSTRUCTOR),
      async (req, res) => {
        res.json(201, { vehicleId: req.params.vehicleId, reportedBy: req.user.userId, status: 'BREAKDOWN_REPORTED' });
      }
    );

    router.get(
      '/api/v1/fleet/rto',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
      async (req, res) => {
        res.json(200, { applications: [] });
      }
    );

    router.post(
      '/api/v1/fleet/rto',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
      async (req, res) => {
        res.json(201, { application: req.body || {}, updatedBy: req.user.userId });
      }
    );

    // Learner progress: read-only for CHILD/PARENT/SELF/OFFICE_STAFF; write for assigned INSTRUCTOR/ADMIN
    router.get(
      '/api/v1/fleet/learners/:learnerId/progress',
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: true }),
      async (req, res) => {
        res.json(200, { learnerId: req.params.learnerId, skills: [] });
      }
    );

    router.post(
      '/api/v1/fleet/learners/:learnerId/progress',
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      authorize(ROLES.ADMIN, ROLES.INSTRUCTOR),
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: true }),
      async (req, res) => {
        res.json(201, { learnerId: req.params.learnerId, loggedBy: req.user.userId, skills: req.body?.skills || [] });
      }
    );

    // Mock tests: read-only for CHILD/PARENT/INSTRUCTOR/OFFICE_STAFF; submit allowed for SELF/ADMIN
    router.get(
      '/api/v1/fleet/learners/:learnerId/mock-tests',
      authenticate,
      requirePasswordChanged,
      requireProfileComplete,
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: true }),
      async (req, res) => {
        res.json(200, { learnerId: req.params.learnerId, mockTests: [] });
      }
    );

    router.post(
      '/api/v1/fleet/learners/:learnerId/mock-tests',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.ADMIN, ROLES.SELF),
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: false }),
      async (req, res) => {
        res.json(201, { learnerId: req.params.learnerId, score: req.body?.score ?? null, status: 'SUBMITTED' });
      }
    );
  }

  return { registerRoutes };
}

module.exports = { createFleetRtoModule };
