'use strict';

const { ROLES } = require('./constants');
const { ForbiddenError } = require('../../utils/errors');

function registerAuthRoutes(router, { authService, gateway }) {
  const { authenticate, authorize, authRateLimit } = gateway;

  const meta = (req) => ({
    userAgent: req.headers['user-agent'] || null,
    ipAddress: req.ip || req.socket?.remoteAddress || null,
  });

  // Public auth endpoints
  router.post('/api/v1/auth/login', authRateLimit, async (req, res) => {
    const result = await authService.login({ ...req.body, ...meta(req) });
    res.setHeader('Cache-Control', 'no-store');
    res.json(200, result);
  });

  router.post('/api/v1/auth/refresh', authRateLimit, async (req, res) => {
    const result = await authService.refresh({ ...req.body, ...meta(req) });
    res.setHeader('Cache-Control', 'no-store');
    res.json(200, result);
  });

  router.post('/api/v1/auth/logout', async (req, res) => {
    const result = await authService.logout({ refreshToken: req.body?.refreshToken, actor: req.user || null });
    res.json(200, result);
  });

  router.post('/api/v1/auth/forgot-password', authRateLimit, async (req, res) => {
    const result = await authService.forgotPassword(req.body || {});
    res.json(200, result);
  });

  router.post('/api/v1/auth/reset-password', authRateLimit, async (req, res) => {
    const result = await authService.resetPassword({ ...req.body, ipAddress: meta(req).ipAddress });
    res.json(200, result);
  });

  // Flow C — Public self-signup (Track A: SELF learner)
  router.post('/api/v1/auth/register/self', authRateLimit, async (req, res) => {
    const result = await authService.registerSelf(req.body || {}, { ...meta(req) });
    res.setHeader('Cache-Control', 'no-store');
    res.json(201, result);
  });

  // Flow C — Public parent+child signup (Track B: mandatory Step 1 Parent + Step 2 Child)
  router.post('/api/v1/auth/register/parent-child', authRateLimit, async (req, res) => {
    const result = await authService.registerParentChild(req.body || {}, { ...meta(req) });
    res.setHeader('Cache-Control', 'no-store');
    res.json(201, result);
  });

  // Authenticated endpoints (allowed even when mustChangePassword=true)
  router.get('/api/v1/auth/me', authenticate, async (req, res) => {
    const user = await authService.getMe(req.user.userId);
    res.json(200, { user });
  });

  router.post('/api/v1/auth/change-password', authenticate, async (req, res) => {
    const result = await authService.changePassword({
      userId: req.user.userId,
      currentPassword: req.body?.currentPassword,
      newPassword: req.body?.newPassword,
      ...meta(req),
    });
    res.setHeader('Cache-Control', 'no-store');
    res.json(200, result);
  });

  router.post('/api/v1/auth/logout-all', authenticate, async (req, res) => {
    const result = await authService.logoutAll({ userId: req.user.userId });
    res.json(200, result);
  });

  // Admin-only staff seeding & user management
  router.post(
    '/api/v1/auth/admin/staff',
    authenticate,
    gateway.requirePasswordChanged,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const result = await authService.seedStaff({ ...req.body, actor: req.user });
      res.setHeader('Cache-Control', 'no-store');
      res.json(201, result);
    }
  );

  router.get(
    '/api/v1/auth/admin/users',
    authenticate,
    gateway.requirePasswordChanged,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      let isActive = null;
      if (req.query.isActive === 'true') isActive = true;
      else if (req.query.isActive === 'false') isActive = false;

      const result = await authService.listUsers({
        role: req.query.role || null,
        isActive,
        limit: req.query.limit,
        offset: req.query.offset,
      });
      res.json(200, result);
    }
  );

  router.patch(
    '/api/v1/auth/admin/users/:userId/status',
    authenticate,
    gateway.requirePasswordChanged,
    authorize(ROLES.ADMIN),
    async (req, res) => {
      const user = await authService.setUserStatus({
        targetUserId: req.params.userId,
        isActive: req.body?.isActive,
        actor: req.user,
      });
      res.json(200, { user });
    }
  );

  // Parent-to-child linking
  router.post(
    '/api/v1/auth/links/parent-child',
    authenticate,
    gateway.requirePasswordChanged,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF),
    async (req, res) => {
      const link = await authService.linkParentChild({ ...req.body, actor: req.user });
      res.json(201, { link });
    }
  );

  router.get(
    '/api/v1/auth/links/my-children',
    authenticate,
    gateway.requirePasswordChanged,
    authorize(ROLES.PARENT),
    async (req, res) => {
      const children = await authService.getChildrenForParent(req.user.userId);
      res.json(200, { children });
    }
  );

  router.get(
    '/api/v1/auth/links/my-parents',
    authenticate,
    gateway.requirePasswordChanged,
    authorize(ROLES.CHILD),
    async (req, res) => {
      const parents = await authService.getParentsForChild(req.user.userId);
      res.json(200, { parents });
    }
  );

  router.get(
    '/api/v1/auth/links/parents/:parentId/children',
    authenticate,
    gateway.requirePasswordChanged,
    authorize(ROLES.ADMIN, ROLES.OFFICE_STAFF, ROLES.PARENT),
    async (req, res) => {
      if (req.user.role === ROLES.PARENT && req.user.userId !== req.params.parentId) {
        throw new ForbiddenError('Parents can only view their own linked children', 'FORBIDDEN');
      }
      const children = await authService.getChildrenForParent(req.params.parentId);
      res.json(200, { children });
    }
  );
}

module.exports = { registerAuthRoutes };
