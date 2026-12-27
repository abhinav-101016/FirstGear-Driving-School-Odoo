import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate, authorizeRoles } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as ctrl from './scheduling.controller.js';
import * as v from './scheduling.validators.js';
import { z } from 'zod';

const router = Router();

// Public metadata & dev JWT helper (disabled automatically in production)
router.get('/meta', ctrl.getMeta);
router.post('/dev/token', validate(v.devTokenBodySchema), ctrl.issueDevToken);

// All operational scheduling routes require a valid JWT
router.use(authenticate);

// Core Module 3 APIs (from architecture specification)
router.get(
  '/availability',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.availabilityQuerySchema, 'query'),
  ctrl.getAvailability
);

router.post(
  '/enroll',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.enrollBodySchema),
  ctrl.enroll
);

// BookMyShow-style temporary slot holds (reserve instructor+vehicle while checking out)
router.post(
  '/holds',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.createHoldBodySchema),
  ctrl.createHold
);

router.get(
  '/holds/mine',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  ctrl.listMyHolds
);

router.delete(
  '/holds/:id',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.holdIdParamSchema, 'params'),
  ctrl.releaseHold
);

router.get(
  '/extra/available',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.extraAvailableQuerySchema, 'query'),
  ctrl.getExtraAvailable
);

router.post(
  '/extra/book',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.extraBookBodySchema),
  ctrl.bookExtra
);

router.patch(
  '/slots/:id/complete',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  validate(v.slotIdParamSchema, 'params'),
  validate(v.completeSlotBodySchema),
  ctrl.completeSlot
);

router.patch(
  '/slots/:id/cancel',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.slotIdParamSchema, 'params'),
  validate(v.cancelSlotBodySchema),
  ctrl.cancelSlot
);

router.patch(
  '/slots/:id/reschedule',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.LEARNER_SELF, ROLES.PARENT),
  validate(v.slotIdParamSchema, 'params'),
  validate(v.rescheduleSlotBodySchema),
  ctrl.rescheduleSlot
);

router.patch(
  '/slots/:id/reassign',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  validate(v.slotIdParamSchema, 'params'),
  validate(v.reassignSlotBodySchema),
  ctrl.reassignSlot
);

// Query routes (role-scoped inside service)
router.get(
  '/slots',
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.FLEET_STAFF,
    ROLES.OFFICE_STAFF,
    ROLES.INSTRUCTOR,
    ROLES.PARENT,
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD
  ),
  validate(v.listSlotsQuerySchema, 'query'),
  ctrl.listSlots
);

router.get(
  '/slots/:id',
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.OFFICE_STAFF,
    ROLES.INSTRUCTOR,
    ROLES.PARENT,
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD
  ),
  validate(v.slotIdParamSchema, 'params'),
  ctrl.getSlotById
);

router.get(
  '/enrollments',
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.OFFICE_STAFF,
    ROLES.INSTRUCTOR,
    ROLES.PARENT,
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD
  ),
  ctrl.listEnrollments
);

router.get(
  '/enrollments/:id',
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.OFFICE_STAFF,
    ROLES.INSTRUCTOR,
    ROLES.PARENT,
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD
  ),
  validate(v.enrollmentIdParamSchema, 'params'),
  ctrl.getEnrollmentById
);

// Local read-model management (instructors, shifts, vehicles)
router.get(
  '/instructors',
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.OFFICE_STAFF,
    ROLES.INSTRUCTOR,
    ROLES.PARENT,
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD
  ),
  ctrl.listInstructors
);

router.post(
  '/instructors/shifts',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate(v.upsertShiftBodySchema),
  ctrl.upsertShift
);

router.get(
  '/vehicles',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  ctrl.listVehicles
);

router.post(
  '/vehicles',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  validate(
    z.object({
      vehicleId: z.string().min(2).max(64),
      registrationNo: z.string().min(2).max(40),
      label: z.string().min(1).max(120),
      vehicleType: z.enum(['CAR', 'SCOOTER']),
      transmission: z.enum(['MANUAL', 'AUTOMATIC']).default('MANUAL'),
      dualControl: z.boolean().default(true),
      status: z.enum(['AVAILABLE', 'MAINTENANCE', 'BREAKDOWN', 'RETIRED']).default('AVAILABLE'),
      isActive: z.boolean().default(true),
    })
  ),
  ctrl.upsertVehicle
);

router.patch(
  '/vehicles/:vehicleId/status',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  validate(z.object({ status: z.enum(['AVAILABLE', 'MAINTENANCE', 'BREAKDOWN', 'RETIRED']) })),
  ctrl.setVehicleStatus
);

// Single-day exception event endpoints (Fleet breakdown / Instructor leave)
router.post(
  '/events/vehicle-breakdown',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  validate(v.vehicleBreakdownEventSchema),
  ctrl.triggerVehicleBreakdown
);

router.post(
  '/events/instructor-leave',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate(v.instructorLeaveEventSchema),
  ctrl.triggerInstructorLeave
);

// Traffic fine timestamp lookup & outbox inspection
router.get(
  '/fines/trace',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  validate(v.fineTraceQuerySchema, 'query'),
  ctrl.traceFine
);

router.get(
  '/events/outbox',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  ctrl.listOutboxEvents
);

export default router;
