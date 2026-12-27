import * as service from './scheduling.service.js';
import * as repo from './scheduling.repository.js';
import { COURSE_CATALOG, EXTRA_LESSON_RATE_INR, OPERATING_HOURS, CANCELLATION_RULE } from '../../config/constants.js';
import { signDevToken } from '../../middleware/auth.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const getMeta = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: {
      operatingHours: OPERATING_HOURS,
      cancellationRule: CANCELLATION_RULE,
      extraLessonRateInr: EXTRA_LESSON_RATE_INR,
      courses: Object.values(COURSE_CATALOG),
    },
  });
});

export const getAvailability = asyncHandler(async (req, res) => {
  const data = await service.findConstantAvailability(req.query, req.user);
  res.json({ success: true, data });
});

export const createHold = asyncHandler(async (req, res) => {
  const data = await service.createSlotHold(req.body, req.user);
  res.status(data.reused ? 200 : 201).json({ success: true, data });
});

export const listMyHolds = asyncHandler(async (req, res) => {
  const data = await service.getMySlotHolds(req.user, req.query.learnerId || null);
  res.json({ success: true, data });
});

export const releaseHold = asyncHandler(async (req, res) => {
  const data = await service.releaseHold(req.params.id, req.user);
  res.json({ success: true, data });
});

export const enroll = asyncHandler(async (req, res) => {
  const data = await service.enrollLearner(req.body, req.user, req.headers.authorization);
  res.status(201).json({ success: true, data });
});

export const getExtraAvailable = asyncHandler(async (req, res) => {
  const data = await service.findExtraAvailability(req.query);
  res.json({ success: true, data });
});

export const bookExtra = asyncHandler(async (req, res) => {
  const data = await service.bookExtraLesson(req.body, req.user);
  res.status(201).json({ success: true, data });
});

export const completeSlot = asyncHandler(async (req, res) => {
  const data = await service.completeSlot(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

export const cancelSlot = asyncHandler(async (req, res) => {
  const data = await service.cancelSlot(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

export const rescheduleSlot = asyncHandler(async (req, res) => {
  const data = await service.rescheduleSlot(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

export const reassignSlot = asyncHandler(async (req, res) => {
  const data = await service.reassignSlot(req.params.id, req.body, req.user);
  res.json({ success: true, data });
});

export const listSlots = asyncHandler(async (req, res) => {
  const data = await service.getSlots(req.query, req.user);
  res.json({ success: true, data, count: data.length });
});

export const getSlotById = asyncHandler(async (req, res) => {
  const data = await service.getSlotDetails(req.params.id, req.user);
  res.json({ success: true, data });
});

export const listEnrollments = asyncHandler(async (req, res) => {
  const data = await service.getEnrollments(req.query, req.user);
  res.json({ success: true, data, count: data.length });
});

export const getEnrollmentById = asyncHandler(async (req, res) => {
  const data = await service.getEnrollmentDetails(req.params.id, req.user);
  res.json({ success: true, data });
});

export const listInstructors = asyncHandler(async (_req, res) => {
  const data = await repo.listAllInstructors();
  res.json({ success: true, data });
});

export const upsertShift = asyncHandler(async (req, res) => {
  const data = await service.upsertShift(req.body);
  res.status(200).json({ success: true, data });
});

export const listVehicles = asyncHandler(async (_req, res) => {
  const data = await repo.listAllVehicles();
  res.json({ success: true, data });
});

export const upsertVehicle = asyncHandler(async (req, res) => {
  const data = await repo.upsertVehicle(req.body);
  res.status(200).json({ success: true, data });
});

export const setVehicleStatus = asyncHandler(async (req, res) => {
  const data = await repo.updateVehicleStatus(req.params.vehicleId, req.body.status);
  if (!data) throw new AppError('Vehicle not found.', 404, 'VEHICLE_NOT_FOUND');
  res.json({ success: true, data });
});

export const triggerVehicleBreakdown = asyncHandler(async (req, res) => {
  const data = await service.handleVehicleBreakdown(req.body, req.user);
  res.json({ success: true, data });
});

export const triggerInstructorLeave = asyncHandler(async (req, res) => {
  const data = await service.handleInstructorLeave(req.body, req.user);
  res.json({ success: true, data });
});

export const traceFine = asyncHandler(async (req, res) => {
  const data = await service.traceFineDriver(req.query.vehicleId, req.query.timestamp);
  res.json({ success: true, data });
});

export const listOutboxEvents = asyncHandler(async (_req, res) => {
  const data = await repo.getRecentOutboxEvents(40);
  res.json({ success: true, data });
});

export const issueDevToken = asyncHandler(async (req, res) => {
  if (!env.allowDevAuth) {
    throw new AppError('Dev token endpoint is disabled in this environment.', 403, 'DEV_AUTH_DISABLED');
  }
  const token = signDevToken(req.body);
  res.json({
    success: true,
    data: { token, claims: req.body },
  });
});
