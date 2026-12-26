import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { optionalAuth } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { AppError } from '../../middleware/error.middleware.js';
import * as controller from './enrollment.controller.js';
import { registerSelfSchema, registerParentChildSchema } from './enrollment.schema.js';

const router = Router();

// Registration can be public (self-signup) OR initiated by Office Staff / Admin.
// Hard restriction: Field Staff & Child accounts cannot enroll learners.
function guardEnrollmentInitiator(req, _res, next) {
  if (!req.user) return next();
  if (req.user.role === ROLES.FIELD_STAFF || req.user.role === ROLES.CHILD) {
    return next(
      new AppError(
        403,
        `Role ${req.user.role} is not permitted to create learner enrollments`,
        'FORBIDDEN'
      )
    );
  }
  return next();
}

router.post(
  '/register/self',
  optionalAuth,
  guardEnrollmentInitiator,
  validate({ body: registerSelfSchema }),
  controller.registerSelf
);

router.post(
  '/register/parent-child',
  optionalAuth,
  guardEnrollmentInitiator,
  validate({ body: registerParentChildSchema }),
  controller.registerParentChild
);

export default router;
