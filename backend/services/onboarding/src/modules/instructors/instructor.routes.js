import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRoles } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './instructor.controller.js';
import {
  upsertInstructorProfileSchema,
  instructorUserIdParamsSchema,
} from './instructor.schema.js';

const router = Router();

router.use(requireAuth);

router.patch(
  '/profile',
  requireRoles(ROLES.INSTRUCTOR, ROLES.ADMIN),
  validate({ body: upsertInstructorProfileSchema }),
  controller.updateProfile
);

router.get(
  '/profile',
  requireRoles(ROLES.INSTRUCTOR, ROLES.ADMIN),
  controller.getMyProfile
);

router.get(
  '/profile/:userId',
  requireRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate({ params: instructorUserIdParamsSchema }),
  controller.getProfileByUserId
);

export default router;
