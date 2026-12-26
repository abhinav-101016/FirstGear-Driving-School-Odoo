import { asyncHandler } from '../../middleware/error.middleware.js';
import * as evaluationService from './evaluation.service.js';

export const createEvaluation = asyncHandler(async (req, res) => {
  const data = await evaluationService.recordEvaluation(req.body, req.user.userId);
  res.status(201).json({ success: true, data });
});

export const listEvaluations = asyncHandler(async (req, res) => {
  const data = await evaluationService.getEvaluations(req.query);
  res.status(200).json({ success: true, count: data.length, data });
});
