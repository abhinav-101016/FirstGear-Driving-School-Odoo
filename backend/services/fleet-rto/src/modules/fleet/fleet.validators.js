import { z } from 'zod';
import { LOG_TYPES } from '../../config/constants.js';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

export const createVehicleSchema = z.object({
  vehicleId: z.string().min(2).max(64),
  registrationNo: z.string().min(4).max(40),
  label: z.string().min(2).max(120),
  vehicleType: z.enum(['CAR', 'SCOOTER']),
  makeModel: z.string().max(100).optional(),
  transmission: z.enum(['MANUAL', 'AUTOMATIC']).default('MANUAL'),
  dualControl: z.boolean().default(true),
  insurancePolicyNo: z.string().max(64).optional(),
  insuranceExpiryDate: dateSchema.optional(),
  pucExpiryDate: dateSchema.optional(),
  fitnessExpiryDate: dateSchema.optional(),
  lastServiceDate: dateSchema.optional(),
  nextServiceDueDate: dateSchema.optional(),
  odometerKm: z.coerce.number().int().min(0).default(0),
  nextServiceDueKm: z.coerce.number().int().min(0).optional(),
});

export const updateVehicleSchema = z.object({
  label: z.string().min(2).max(120).optional(),
  status: z.enum(['AVAILABLE', 'MAINTENANCE', 'BREAKDOWN', 'RETIRED']).optional(),
  insurancePolicyNo: z.string().max(64).optional(),
  insuranceExpiryDate: dateSchema.nullable().optional(),
  pucExpiryDate: dateSchema.nullable().optional(),
  fitnessExpiryDate: dateSchema.nullable().optional(),
  lastServiceDate: dateSchema.nullable().optional(),
  nextServiceDueDate: dateSchema.nullable().optional(),
  odometerKm: z.coerce.number().int().min(0).optional(),
  nextServiceDueKm: z.coerce.number().int().min(0).nullable().optional(),
});

export const createVehicleLogSchema = z.object({
  logType: z.enum(LOG_TYPES),
  logDate: dateSchema,
  odometerKm: z.coerce.number().int().min(0).nullable().optional(),
  fuelLiters: z.coerce.number().min(0).nullable().optional(),
  costInr: z.coerce.number().min(0).default(0),
  vendorOrStation: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  fineTimestamp: z.string().datetime({ offset: true }).nullable().optional(),
  nextServiceDueDate: dateSchema.optional(),
  nextServiceDueKm: z.coerce.number().int().min(0).optional(),
});

export const reportBreakdownSchema = z.object({
  date: dateSchema,
  reason: z.string().min(2).max(300).default('Vehicle breakdown reported'),
  estimatedCostInr: z.coerce.number().min(0).default(0),
  odometerKm: z.coerce.number().int().min(0).optional(),
});

export const fineTraceQuerySchema = z.object({
  vehicleId: z.string().min(2).max(64),
  timestamp: z.string().min(10),
  record: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .optional()
    .transform((v) => v === true || v === 'true' || v === '1'),
  costInr: z.coerce.number().min(0).default(0),
  description: z.string().max(300).optional(),
});
