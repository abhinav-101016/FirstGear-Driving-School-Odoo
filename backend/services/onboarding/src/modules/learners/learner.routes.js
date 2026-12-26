import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRoles, enforceLearnerScope } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './learner.controller.js';
import { searchLearnersQuerySchema, learnerIdParamsSchema } from './learner.schema.js';

const router = Router();

router.use(requireAuth);

// Quick lookup of learners (hard restriction: FIELD_STAFF cannot view learner enrollments)
router.get(
  '/search',
  requireRoles(ROLES.OFFICE_STAFF, ROLES.ADMIN, ROLES.INSTRUCTOR),
  validate({ query: searchLearnersQuerySchema }),
  controller.searchLearners
);

// Detailed learner profile + lead + parent + document vault history
router.get(
  '/:id',
  validate({ params: learnerIdParamsSchema }),
  enforceLearnerScope({ param: 'id', allowInstructor: true }),
  controller.getLearnerById
);

export default router;
