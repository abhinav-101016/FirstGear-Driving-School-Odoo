import { asyncHandler } from '../../middleware/error.middleware.js';
import * as instructorService from './instructor.service.js';

export const updateProfile = asyncHandler(async (req, res) => {
  const data = await instructorService.updateInstructorProfile(req.body, req.user);
  res.status(200).json({ success: true, data });
});

export const getMyProfile = asyncHandler(async (req, res) => {
  const data = await instructorService.getInstructorProfile(req.user.userId);
  res.status(200).json({ success: true, data });
});

export const getProfileByUserId = asyncHandler(async (req, res) => {
  const data = await instructorService.getInstructorProfile(req.params.userId);
  res.status(200).json({ success: true, data });
});
