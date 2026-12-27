import { z } from 'zod';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');
const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Time must be HH:MM (24-hour)');
const uuidSchema = z.string().uuid('Must be a valid UUID');

const booleanQuery = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((val) => val === true || val === 'true' || val === '1');

export const availabilityQuerySchema = z.object({
  vehicleType: z.enum(['CAR', 'SCOOTER']),
  time: timeSchema,
  startDate: dateSchema,
  days: z.coerce.number().int().min(1).max(60).default(20),
  preferFemale: booleanQuery,
  pickupRequired: booleanQuery,
  excludeWeekdays: z
    .string()
    .optional()
    .transform((val) => {
      if (!val) return [];
      return val
        .split(',')
        .map((n) => Number(n.trim()))
        .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
    }),
});

export const enrollBodySchema = z.object({
  learnerId: z.string().min(2).max(100),
  learnerName: z.string().min(2).max(150),
  courseType: z.enum(['TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER']),
  vehicleType: z.enum(['CAR', 'SCOOTER']).optional(),
  instructorId: z.string().min(2).max(64).optional(),
  vehicleId: z.string().min(2).max(64).optional(),
  startDate: dateSchema,
  startTime: timeSchema,
  days: z.coerce.number().int().min(1).max(60).optional(),
  pickupRequired: z.boolean().default(false),
  pickupAddress: z.string().max(300).nullable().optional(),
  preferFemaleInstructor: z.boolean().default(false),
  excludeWeekdays: z.array(z.number().int().min(0).max(6)).default([]),
  paymentInvoiceId: uuidSchema.optional(),
  holdId: uuidSchema.optional(),
  notes: z.string().max(500).optional(),
});

export const createHoldBodySchema = z.object({
  learnerId: z.string().min(2).max(100),
  courseType: z.enum(['TWO_WHEELER', 'CAR_LEARNER', 'CAR_PLUS_LICENCE', 'REFRESHER']),
  vehicleType: z.enum(['CAR', 'SCOOTER']).optional(),
  instructorId: z.string().min(2).max(64),
  vehicleId: z.string().min(2).max(64),
  startDate: dateSchema,
  startTime: timeSchema,
  days: z.coerce.number().int().min(1).max(60).optional(),
  excludeWeekdays: z.array(z.number().int().min(0).max(6)).default([]),
});

export const holdIdParamSchema = z.object({
  id: uuidSchema,
});

export const extraAvailableQuerySchema = z.object({
  date: dateSchema,
  time: timeSchema,
  vehicleType: z.enum(['CAR', 'SCOOTER']),
  slotType: z.enum(['EXTRA', 'TRIAL', 'REFRESHER']).default('EXTRA'),
  learnerId: z.string().min(2).max(100).optional(),
  preferFemale: booleanQuery,
  pickupRequired: booleanQuery,
});

export const extraBookBodySchema = z.object({
  learnerId: z.string().min(2).max(100),
  learnerName: z.string().min(2).max(150),
  enrollmentId: uuidSchema.nullable().optional(),
  instructorId: z.string().min(2).max(64),
  vehicleId: z.string().min(2).max(64),
  vehicleType: z.enum(['CAR', 'SCOOTER']),
  slotType: z.enum(['EXTRA', 'TRIAL', 'REFRESHER']).default('EXTRA'),
  date: dateSchema,
  time: timeSchema,
  pickupRequired: z.boolean().default(false),
  pickupAddress: z.string().max(300).nullable().optional(),
  notes: z.string().max(500).optional(),
});

export const slotIdParamSchema = z.object({
  id: uuidSchema,
});

export const enrollmentIdParamSchema = z.object({
  id: uuidSchema,
});

export const completeSlotBodySchema = z.object({
  notes: z.string().max(500).optional(),
});

export const cancelSlotBodySchema = z.object({
  reason: z.string().max(300).optional(),
  nowIso: z.string().datetime().optional(), // Only accepted in non-production for deterministic rule testing
});

export const rescheduleSlotBodySchema = z.object({
  date: dateSchema,
  time: timeSchema,
  instructorId: z.string().min(2).max(64).optional(),
  vehicleId: z.string().min(2).max(64).optional(),
  reason: z.string().max(300).optional(),
});

export const reassignSlotBodySchema = z.object({
  instructorId: z.string().min(2).max(64).optional(),
  vehicleId: z.string().min(2).max(64).optional(),
  reason: z.string().min(2).max(300).default('Single-day exception reassignment'),
});

export const listSlotsQuerySchema = z.object({
  date: dateSchema.optional(),
  startDate: dateSchema.optional(),
  endDate: dateSchema.optional(),
  instructorId: z.string().optional(),
  learnerId: z.string().optional(),
  vehicleId: z.string().optional(),
  enrollmentId: uuidSchema.optional(),
  status: z
    .enum(['SCHEDULED', 'COMPLETED', 'CANCELLED', 'LATE_CANCEL', 'NEEDS_SUBSTITUTE', 'RESCHEDULED', 'NO_SHOW'])
    .optional(),
  slotType: z.enum(['COURSE', 'EXTRA', 'TRIAL', 'REFRESHER']).optional(),
});

export const upsertShiftBodySchema = z.object({
  instructorId: z.string().min(2).max(64),
  instructorName: z.string().min(2).max(150),
  phone: z.string().max(30).optional(),
  gender: z.enum(['MALE', 'FEMALE', 'OTHER']),
  vehicleSpecialization: z.enum(['CAR', 'SCOOTER', 'BOTH']),
  shiftType: z.enum(['MORNING', 'EVENING', 'FULL']),
  shiftStart: timeSchema,
  shiftEnd: timeSchema,
  homePickupCapable: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const vehicleBreakdownEventSchema = z.object({
  eventId: z.string().min(1).max(128).optional(),
  vehicleId: z.string().min(2).max(64),
  date: dateSchema,
  reason: z.string().max(300).default('Vehicle breakdown reported'),
  markVehicleStatus: z.enum(['BREAKDOWN', 'MAINTENANCE', 'AVAILABLE']).default('BREAKDOWN'),
});

export const instructorLeaveEventSchema = z.object({
  eventId: z.string().min(1).max(128).optional(),
  instructorId: z.string().min(2).max(64),
  date: dateSchema,
  reason: z.string().max(300).default('Instructor sick/leave'),
});

export const fineTraceQuerySchema = z.object({
  vehicleId: z.string().min(2).max(64),
  timestamp: z.string().min(10),
});

export const devTokenBodySchema = z.object({
  userId: z.string().min(1),
  role: z.enum([
    'ADMIN',
    'OFFICE_STAFF',
    'FIELD_STAFF',
    'INSTRUCTOR',
    'PARENT',
    'CHILD',
    'SELF',
    'LEARNER_CHILD',
    'LEARNER_SELF',
  ]),
  name: z.string().optional(),
  linkedLearnerId: z.string().optional(),
  linkedLearnerIds: z.array(z.string()).optional(),
  instructorId: z.string().optional(),
});
