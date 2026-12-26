import { z } from 'zod';
import { COURSE_CODES, GENDERS, PAYMENT_MODES, VEHICLE_TYPES } from '../../config/constants.js';

const baseLearnerFields = {
  fullName: z.string().trim().min(2).max(150),
  phone: z.string().trim().regex(/^[0-9+\-\s]{8,20}$/, 'Invalid phone number'),
  email: z.string().trim().email().max(150).optional().or(z.literal('')),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
  gender: z.enum(GENDERS).optional(),
  address: z.string().trim().min(5).max(500).optional(),
  vehicleType: z.enum(VEHICLE_TYPES),
  courseCode: z.enum(COURSE_CODES),
  hasLearnersLicence: z.boolean().default(false),
  llNumber: z.string().trim().max(50).optional(),
  llIssueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').optional(),
  pickupRequired: z.boolean().default(false),
  pickupAddress: z.string().trim().max(500).optional(),
  preferredTimeSlot: z.string().trim().max(60).optional(),
  femaleInstructorPref: z.boolean().default(false),
  leadId: z.string().uuid().optional(),
};

function refinePickup(data, ctx, prefix = []) {
  if (data.pickupRequired && (!data.pickupAddress || data.pickupAddress.length < 5)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: [...prefix, 'pickupAddress'],
      message: 'pickupAddress is required when pickupRequired is true',
    });
  }
}

export const registerSelfSchema = z
  .object(baseLearnerFields)
  .superRefine((data, ctx) => refinePickup(data, ctx));

export const registerParentChildSchema = z
  .object({
    // Step 1: Mandatory Parent details + billing profile (owns 100% of payment/billing)
    parent: z.object({
      fullName: z.string().trim().min(2).max(150),
      phone: z.string().trim().regex(/^[0-9+\-\s]{8,20}$/, 'Invalid parent phone number'),
      email: z.string().trim().email().max(150).optional().or(z.literal('')),
      relationship: z.string().trim().min(2).max(40).default('PARENT'),
      billingAddress: z.string().trim().min(5).max(500),
      city: z.string().trim().max(80).default('Pune'),
      pincode: z.string().trim().max(12).optional(),
      gstNumber: z.string().trim().max(20).optional(),
      preferredPaymentMode: z.enum(PAYMENT_MODES).optional(),
    }),
    // Step 2: Child details + course/vehicle choice
    child: z.object(baseLearnerFields),
  })
  .superRefine((data, ctx) => refinePickup(data.child, ctx, ['child']));
