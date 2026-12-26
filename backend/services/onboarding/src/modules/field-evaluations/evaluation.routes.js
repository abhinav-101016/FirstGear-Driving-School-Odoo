import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRoles } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './evaluation.controller.js';
import { createEvaluationSchema, listEvaluationsQuerySchema } from './evaluation.schema.js';

const router = Router();

router.use(requireAuth, requireRoles(ROLES.FIELD_STAFF, ROLES.OFFICE_STAFF, ROLES.ADMIN));

router.post('/evaluations', validate({ body: createEvaluationSchema }), controller.createEvaluation);
router.get('/evaluations', validate({ query: listEvaluationsQuerySchema }), controller.listEvaluations);

export default router;
