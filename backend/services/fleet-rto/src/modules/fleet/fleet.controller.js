import * as service from './fleet.service.js';
import * as repo from './fleet.repository.js';
import { syncVehicleToScheduling } from '../../clients/schedulingClient.js';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const listVehicles = asyncHandler(async (_req, res) => {
  const data = await service.listVehicles();
  res.json({ success: true, data, count: data.length });
});

export const getVehicle = asyncHandler(async (req, res) => {
  const data = await service.getVehicleDetails(req.params.id);
  res.json({ success: true, data });
});

export const createVehicle = asyncHandler(async (req, res) => {
  const data = await service.createVehicle(req.body);
  await syncVehicleToScheduling(data, req.rawToken);
  res.status(201).json({ success: true, data });
});

export const updateVehicle = asyncHandler(async (req, res) => {
  const data = await service.updateVehicle(req.params.id, req.body);
  await syncVehicleToScheduling(data, req.rawToken);
  res.json({ success: true, data });
});

export const addLog = asyncHandler(async (req, res) => {
  const data = await service.addVehicleLog(req.params.id, req.body, req.user);
  res.status(201).json({ success: true, data });
});

export const reportBreakdown = asyncHandler(async (req, res) => {
  const data = await service.reportBreakdown(req.params.id, req.body, req.user, req.rawToken);
  res.json({ success: true, data });
});

export const traceFine = asyncHandler(async (req, res) => {
  const data = await service.traceFine(req.query, req.user, req.rawToken);
  res.json({ success: true, data });
});

export const getAlerts = asyncHandler(async (_req, res) => {
  const data = await service.getFleetAlerts();
  res.json({ success: true, data });
});

export const listOutbox = asyncHandler(async (_req, res) => {
  const data = await repo.listRecentOutbox(40);
  res.json({ success: true, data });
});
