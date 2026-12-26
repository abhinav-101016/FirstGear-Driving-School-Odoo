'use strict';

const crypto = require('node:crypto');
const { BadRequestError } = require('../../utils/errors');
const { EVENT_TYPES } = require('../../events/eventBus');
const { ROLES } = require('../auth/constants');

function createOnboardingModule({ eventBus, authService }) {
  const evaluations = [];
  const instructorProfiles = new Map();
  const learnerProfiles = new Map();

  async function evaluateInstructor({ candidate, result, notes = '', actor }) {
    if (!candidate || !candidate.fullName || (!candidate.email && !candidate.phone)) {
      throw new BadRequestError('Candidate fullName and email or phone are required', 'INVALID_CANDIDATE');
    }
    const verdict = String(result || '').toUpperCase();
    if (verdict !== 'PASS' && verdict !== 'FAIL') {
      throw new BadRequestError('Evaluation result must be PASS or FAIL', 'INVALID_RESULT');
    }

    const evaluation = {
      id: crypto.randomUUID(),
      fullName: candidate.fullName,
      email: candidate.email || null,
      phone: candidate.phone || null,
      vehicleType: candidate.vehicleType || 'CAR',
      result: verdict,
      notes,
      evaluatedBy: actor.userId,
      createdAt: new Date().toISOString(),
    };
    evaluations.push(evaluation);

    if (verdict === 'PASS') {
      // Flow B: emit INSTRUCTOR_PASSED; Auth listens asynchronously & creates credentials
      eventBus.publish(EVENT_TYPES.INSTRUCTOR_PASSED, {
        evaluationId: evaluation.id,
        fullName: evaluation.fullName,
        email: evaluation.email,
        phone: evaluation.phone,
        vehicleType: evaluation.vehicleType,
        evaluatedBy: evaluation.evaluatedBy,
      });
    }

    return evaluation;
  }

  async function completeInstructorProfile({ userId, profile }) {
    if (!profile || !profile.shift || !profile.vehicleType) {
      throw new BadRequestError('shift and vehicleType are required to complete instructor profile', 'INVALID_PROFILE');
    }
    const saved = {
      userId,
      shift: profile.shift,
      vehicleType: profile.vehicleType,
      licenseNumber: profile.licenseNumber || null,
      gender: profile.gender || null,
      updatedAt: new Date().toISOString(),
    };
    instructorProfiles.set(userId, saved);

    // Schema isolation: call Auth's internal service method instead of updating auth.users directly
    const updatedUser = await authService.markProfileComplete(userId);
    return { profile: saved, user: updatedUser };
  }

  function registerRoutes(router, { gateway }) {
    const { authenticate, requirePasswordChanged, authorize, requireLearnerAccess } = gateway;

    // Field Staff + Admin only: Instructor candidate evaluation
    router.post(
      '/api/v1/onboarding/evaluations',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.FIELD_STAFF, ROLES.ADMIN),
      async (req, res) => {
        const evaluation = await evaluateInstructor({
          candidate: req.body?.candidate,
          result: req.body?.result,
          notes: req.body?.notes,
          actor: req.user,
        });
        res.json(201, { evaluation });
      }
    );

    router.get(
      '/api/v1/onboarding/evaluations',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.FIELD_STAFF, ROLES.ADMIN),
      async (req, res) => {
        res.json(200, { evaluations });
      }
    );

    // Instructor completes own profile on first login (allowed even when profileComplete=false)
    router.put(
      '/api/v1/onboarding/instructor/profile',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.INSTRUCTOR),
      async (req, res) => {
        const result = await completeInstructorProfile({
          userId: req.user.userId,
          profile: req.body || {},
        });
        res.json(200, result);
      }
    );

    router.get(
      '/api/v1/onboarding/instructor/profile',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.INSTRUCTOR, ROLES.ADMIN),
      async (req, res) => {
        const targetId = req.user.role === ROLES.ADMIN && req.query.userId ? req.query.userId : req.user.userId;
        res.json(200, { profile: instructorProfiles.get(targetId) || null });
      }
    );

    // Office Staff + Admin: learner onboarding & documents
    router.post(
      '/api/v1/onboarding/learners',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.OFFICE_STAFF, ROLES.ADMIN),
      async (req, res) => {
        const id = req.body?.learnerId || crypto.randomUUID();
        const record = { ...req.body, learnerId: id, createdBy: req.user.userId, createdAt: new Date().toISOString() };
        learnerProfiles.set(id, record);
        res.json(201, { learner: record });
      }
    );

    router.post(
      '/api/v1/onboarding/documents',
      authenticate,
      requirePasswordChanged,
      authorize(ROLES.OFFICE_STAFF, ROLES.ADMIN),
      async (req, res) => {
        res.json(201, { document: { id: crypto.randomUUID(), ...req.body, uploadedBy: req.user.userId } });
      }
    );

    router.get(
      '/api/v1/onboarding/learners/:learnerId/documents',
      authenticate,
      requirePasswordChanged,
      requireLearnerAccess({ paramName: 'learnerId', allowInstructorAssigned: false }),
      async (req, res) => {
        res.json(200, { learnerId: req.params.learnerId, documents: [] });
      }
    );
  }

  return {
    registerRoutes,
    evaluateInstructor,
    completeInstructorProfile,
  };
}

module.exports = { createOnboardingModule };
