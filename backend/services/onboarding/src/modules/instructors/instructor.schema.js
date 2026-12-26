import { z } from 'zod';
import { GENDERS, SHIFTS, VEHICLE_TYPES } from '../../config/constants.js';

export const upsertInstructorProfileSchema = z.object({
  // Admin can pass target userId; Instructors always edit their own token userId
  userId: z.string().uuid().optional(),
  fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().regex(/^[0-9+\-\s]{8,20}$/, 'Invalid phone number'),
  email: z.string().trim().email().max(150),
  gender: z.enum(GENDERS),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
  address: z.string().trim().min(5).max(500),
  emergencyContact: z.string().trim().regex(/^[0-9+\-\s]{8,20}$/).optional(),
  licenceNumber: z.string().trim().min(5).max(60),
  licenceExpiry: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  experienceYears: z.coerce.number().int().min(0).max(50).default(0),
  shift: z.enum(SHIFTS),
  vehicleSpecialization: z.enum(VEHICLE_TYPES),
});

export const instructorUserIdParamsSchema = z.object({
  userId: z.string().uuid(),
});
