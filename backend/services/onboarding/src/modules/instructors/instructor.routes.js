import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRoles } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { uploadSingleDocument } from '../../middleware/upload.middleware.js';
import * as controller from './instructor.controller.js';
import * as docController from './instructor.documents.js';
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

// Instructor Document Vault (DRIVING_LICENCE, ID_PROOF, ADDRESS_PROOF, PHOTO)
router.post(
  '/documents/upload',
  requireRoles(ROLES.INSTRUCTOR, ROLES.ADMIN, ROLES.OFFICE_STAFF),
  uploadSingleDocument,
  docController.uploadInstructorDocument
);

router.get(
  '/documents/:userId',
  requireRoles(ROLES.INSTRUCTOR, ROLES.ADMIN, ROLES.OFFICE_STAFF),
  validate({ params: instructorUserIdParamsSchema }),
  docController.listInstructorDocuments
);

router.patch(
  '/documents/:id/verify',
  requireRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF),
  docController.verifyInstructorDocument
);

export default router;
