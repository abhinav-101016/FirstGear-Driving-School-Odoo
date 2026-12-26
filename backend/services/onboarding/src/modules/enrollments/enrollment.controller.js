import { asyncHandler } from '../../middleware/error.middleware.js';
import * as enrollmentService from './enrollment.service.js';

export const registerSelf = asyncHandler(async (req, res) => {
  const data = await enrollmentService.registerSelf(req.body, req.user);
  res.status(201).json({ success: true, data });
});

export const registerParentChild = asyncHandler(async (req, res) => {
  const data = await enrollmentService.registerParentChild(req.body, req.user);
  res.status(201).json({ success: true, data });
});
