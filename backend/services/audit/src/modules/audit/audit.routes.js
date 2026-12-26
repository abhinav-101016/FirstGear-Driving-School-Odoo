import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../../config/constants.js';
import { authenticate, authorizeRoles } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { ingestEvent, queryAuditLogs } from './audit.service.js';

const router = Router();
router.use(authenticate);

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const ingestSchema = z.object({
  eventId: z.string().min(1).max(160).optional(),
  eventType: z.string().min(2).max(120),
  source: z.string().min(2).max(80).default('manual'),
  aggregateType: z.string().max(80).optional(),
  aggregateId: z.string().max(120).optional(),
  actorId: z.string().max(100).optional(),
  actorRole: z.string().max(50).optional(),
  occurredAt: z.string().datetime({ offset: true }).optional(),
  payload: z.record(z.any()).default({}),
});

// Filterable immutable audit trail (ADMIN only)
router.get(
  '/',
  authorizeRoles(ROLES.ADMIN),
  asyncHandler(async (req, res) => {
    const data = await queryAuditLogs(req.query);
    res.json({ success: true, data, count: data.length });
  })
);

// Idempotent event ingestion (for direct HTTP delivery or replay)
router.post(
  '/ingest',
  authorizeRoles(ROLES.ADMIN, ROLES.SYSTEM),
  validate(ingestSchema),
  asyncHandler(async (req, res) => {
    const result = await ingestEvent({
      ...req.body,
      actorId: req.body.actorId || req.user.userId,
      actorRole: req.body.actorRole || req.user.role,
    });
    res.status(result.duplicate ? 200 : 201).json({ success: true, data: result });
  })
);

export default router;
