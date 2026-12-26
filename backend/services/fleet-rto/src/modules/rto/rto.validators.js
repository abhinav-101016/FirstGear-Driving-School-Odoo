import { z } from 'zod';
import { RTO_STAGES } from '../../config/constants.js';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const createRtoApplicationSchema = z.object({
  learnerId: z.string().min(2).max(100),
  learnerName: z.string().min(2).max(150),
  courseType: z.enum(['TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER']),
  vehicleType: z.enum(['CAR', 'SCOOTER']),
  docsVerified: z.boolean().default(false),
  llNumber: z.string().max(60).optional(),
  llIssuedDate: dateSchema.optional(),
  practicedVehicleId: z.string().max(64).optional(),
  notes: z.string().max(500).optional(),
});

export const updateRtoApplicationSchema = z.object({
  stage: z.enum(RTO_STAGES).optional(),
  docsVerified: z.boolean().optional(),
  llNumber: z.string().max(60).nullable().optional(),
  llIssuedDate: dateSchema.nullable().optional(),
  testDate: dateSchema.nullable().optional(),
  practicedVehicleId: z.string().max(64).nullable().optional(),
  testDayVehicleId: z.string().max(64).nullable().optional(),
  testResult: z
    .enum(['PENDING', 'PASS', 'FAIL', 'PASSED', 'FAILED'])
    .transform((val) => (val === 'PASSED' ? 'PASS' : val === 'FAILED' ? 'FAIL' : val))
    .optional(),
  failReason: z.string().max(300).nullable().optional(),
  dlNumber: z.string().max(60).nullable().optional(),
  dlIssuedDate: dateSchema.nullable().optional(),
  parentUserId: z.string().max(100).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});
