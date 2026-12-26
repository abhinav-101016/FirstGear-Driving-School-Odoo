import { z } from 'zod';
import { VEHICLE_TYPES } from '../../config/constants.js';

export const createEvaluationSchema = z.object({
  candidateName: z.string().trim().min(2).max(150),
  candidatePhone: z.string().trim().regex(/^[0-9+\-\s]{8,20}$/, 'Invalid phone number'),
  candidateEmail: z.string().trim().email().max(150),
  vehicleSpecialization: z.enum(VEHICLE_TYPES),
  drivingSkillScore: z.coerce.number().int().min(0).max(100),
  teachingSkillScore: z.coerce.number().int().min(0).max(100),
  trafficRulesScore: z.coerce.number().int().min(0).max(100),
  // If omitted, service automatically computes PASS when overall >= 70 & each >= 60
  result: z.enum(['PASS', 'FAIL']).optional(),
  remarks: z.string().trim().max(1000).optional(),
});

export const listEvaluationsQuerySchema = z.object({
  result: z.enum(['PASS', 'FAIL']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});
