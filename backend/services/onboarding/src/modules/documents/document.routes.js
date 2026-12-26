import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRoles, enforceLearnerScope } from '../../middleware/rbac.middleware.js';
import { uploadSingleDocument } from '../../middleware/upload.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './document.controller.js';
import {
  uploadDocumentBodySchema,
  eSignSchema,
  learnerDocsParamsSchema,
  docIdParamsSchema,
  verifyDocumentBodySchema,
} from './document.schema.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/upload',
  requireRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.PARENT, ROLES.SELF),
  uploadSingleDocument,
  validate({ body: uploadDocumentBodySchema }),
  enforceLearnerScope({ param: 'learnerId', allowChildWrite: false }),
  controller.uploadDocument
);

router.post(
  '/e-sign',
  validate({ body: eSignSchema }),
  enforceLearnerScope({ param: 'learnerId', allowChildWrite: false }),
  controller.submitESign
);

router.get(
  '/:learnerId',
  validate({ params: learnerDocsParamsSchema }),
  enforceLearnerScope({ param: 'learnerId', allowInstructor: false }),
  controller.listByLearner
);

router.patch(
  '/:id/verify',
  requireRoles(ROLES.OFFICE_STAFF, ROLES.ADMIN),
  validate({ params: docIdParamsSchema, body: verifyDocumentBodySchema }),
  controller.verifyDocument
);

export default router;
