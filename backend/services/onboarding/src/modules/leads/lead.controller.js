import { asyncHandler } from '../../middleware/error.middleware.js';
import * as leadService from './lead.service.js';

export const createLead = asyncHandler(async (req, res) => {
  const data = await leadService.createLead(req.body, req.user.userId);
  res.status(201).json({ success: true, data });
});

export const listLeads = asyncHandler(async (req, res) => {
  const data = await leadService.getLeads(req.query);
  res.status(200).json({ success: true, count: data.length, data });
});

export const getLeadById = asyncHandler(async (req, res) => {
  const data = await leadService.getLeadById(req.params.id);
  res.status(200).json({ success: true, data });
});

export const patchLead = asyncHandler(async (req, res) => {
  const data = await leadService.patchLead(req.params.id, req.body);
  res.status(200).json({ success: true, data });
});

export const convertLead = asyncHandler(async (req, res) => {
  const data = await leadService.convertLeadToEnrollment(
    req.params.id,
    req.body,
    req.user.userId
  );
  res.status(201).json({ success: true, data });
});
