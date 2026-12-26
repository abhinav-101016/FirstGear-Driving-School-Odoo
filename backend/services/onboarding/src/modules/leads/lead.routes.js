import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRoles } from '../../middleware/rbac.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as controller from './lead.controller.js';
import {
  createLeadSchema,
  updateLeadSchema,
  listLeadsQuerySchema,
  leadIdParamsSchema,
  convertLeadSchema,
} from './lead.schema.js';

const router = Router();

router.use(requireAuth, requireRoles(ROLES.OFFICE_STAFF, ROLES.ADMIN));

router.post('/', validate({ body: createLeadSchema }), controller.createLead);
router.get('/', validate({ query: listLeadsQuerySchema }), controller.listLeads);
router.get('/:id', validate({ params: leadIdParamsSchema }), controller.getLeadById);
router.patch(
  '/:id',
  validate({ params: leadIdParamsSchema, body: updateLeadSchema }),
  controller.patchLead
);
router.post(
  '/:id/convert',
  validate({ params: leadIdParamsSchema, body: convertLeadSchema }),
  controller.convertLead
);

export default router;
