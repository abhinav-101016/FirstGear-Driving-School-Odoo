import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate, authorizeRoles } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as ctrl from './fleet.controller.js';
import * as v from './fleet.validators.js';

const router = Router();
router.use(authenticate);

// Vehicle / Fleet Staff (FLEET_STAFF) + Admin + Office Staff manage fleet operations
router.get(
  '/vehicles',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  ctrl.listVehicles
);

router.get(
  '/vehicles/:id',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  ctrl.getVehicle
);

router.post(
  '/vehicles',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  validate(v.createVehicleSchema),
  ctrl.createVehicle
);

router.patch(
  '/vehicles/:id',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  validate(v.updateVehicleSchema),
  ctrl.updateVehicle
);

router.post(
  '/vehicles/:id/logs',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  validate(v.createVehicleLogSchema),
  ctrl.addLog
);

router.post(
  '/vehicles/:id/breakdown',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  validate(v.reportBreakdownSchema),
  ctrl.reportBreakdown
);

router.get(
  '/fines/trace',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  validate(v.fineTraceQuerySchema, 'query'),
  ctrl.traceFine
);

router.get(
  '/alerts',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  ctrl.getAlerts
);

router.get(
  '/events/outbox',
  authorizeRoles(ROLES.ADMIN, ROLES.FLEET_STAFF, ROLES.OFFICE_STAFF),
  ctrl.listOutbox
);

export default router;
