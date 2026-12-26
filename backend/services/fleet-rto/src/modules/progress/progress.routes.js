import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate, authorizeRoles } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { logLessonProgressSchema } from './progress.validators.js';
import * as service from './progress.service.js';

const router = Router();
router.use(authenticate);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Instructor logs post-lesson skills & rating on mobile
router.post(
  '/lessons/:slotId',
  authorizeRoles(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.INSTRUCTOR),
  validate(logLessonProgressSchema),
  asyncHandler(async (req, res) => {
    const data = await service.logLessonProgress(req.params.slotId, req.body, req.user);
    res.status(201).json({ success: true, data });
  })
);

// Shared progress view (learner, parent, substitute instructor, office, admin)
router.get(
  '/learners/:learnerId',
  authorizeRoles(
    ROLES.ADMIN,
    ROLES.OFFICE_STAFF,
    ROLES.INSTRUCTOR,
    ROLES.PARENT,
    ROLES.LEARNER_SELF,
    ROLES.LEARNER_CHILD
  ),
  asyncHandler(async (req, res) => {
    const data = await service.getLearnerProgress(req.params.learnerId, req.user);
    res.json({ success: true, data });
  })
);

export default router;
