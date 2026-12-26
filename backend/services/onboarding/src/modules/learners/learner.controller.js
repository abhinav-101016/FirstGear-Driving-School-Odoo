import { asyncHandler } from '../../middleware/error.middleware.js';
import * as learnerService from './learner.service.js';

export const searchLearners = asyncHandler(async (req, res) => {
  const data = await learnerService.searchLearners(req.query);
  res.status(200).json({ success: true, count: data.length, data });
});

export const getLearnerById = asyncHandler(async (req, res) => {
  const data = await learnerService.getLearnerHistory(req.params.id);
  res.status(200).json({ success: true, data });
});
