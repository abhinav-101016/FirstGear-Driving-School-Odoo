import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../../config/constants.js';
import { pool } from '../../config/db.js';
import { authenticate, authorizeRoles } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import {
  buildDashboardSummary,
  dashboardToCsv,
  dashboardToPdfBuffer,
  resolveDateWindow,
  todayInIst,
} from './analytics.metrics.js';

const router = Router();
router.use(authenticate);

// Strict RBAC: Profit & executive analytics are ADMIN ONLY (OFFICE_STAFF => 403 Forbidden!)
router.use(authorizeRoles(ROLES.ADMIN));

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const dashboardQuerySchema = z.object({
  range: z.enum(['daily', 'weekly', 'monthly']).default('monthly'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const exportQuerySchema = z.object({
  format: z.enum(['csv', 'pdf']).default('csv'),
  range: z.enum(['daily', 'weekly', 'monthly']).default('monthly'),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

async function loadDashboard(range, date) {
  const window = resolveDateWindow(range, date || todayInIst());
  const [dailyRes, vehicleRes] = await Promise.all([
    pool.query(
      `
      SELECT * FROM audit.daily_metrics
      WHERE metric_date BETWEEN $1 AND $2
      ORDER BY metric_date ASC
      `,
      [window.startDate, window.endDate]
    ),
    pool.query(
      `
      SELECT * FROM audit.vehicle_metric_rollups
      WHERE metric_date BETWEEN $1 AND $2
      ORDER BY metric_date ASC, vehicle_id ASC
      `,
      [window.startDate, window.endDate]
    ),
  ]);

  return buildDashboardSummary({
    window,
    dailyRows: dailyRes.rows,
    vehicleRows: vehicleRes.rows,
  });
}

router.get(
  '/dashboard',
  validate(dashboardQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const data = await loadDashboard(req.query.range, req.query.date);
    res.json({ success: true, data });
  })
);

router.get(
  '/export',
  validate(exportQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const dashboard = await loadDashboard(req.query.range, req.query.date);
    const filename = `firstgear-report-${dashboard.window.range}-${dashboard.window.endDate}`;

    if (req.query.format === 'pdf') {
      const pdfBuffer = dashboardToPdfBuffer(dashboard);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
      return res.send(pdfBuffer);
    }

    const csv = dashboardToCsv(dashboard);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
    return res.send(csv);
  })
);

export default router;
