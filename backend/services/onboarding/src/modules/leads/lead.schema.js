import { z } from 'zod';
import {
  COURSE_CODES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  REGISTRATION_TRACKS,
  TRIAL_STATUSES,
  VEHICLE_TYPES,
  PAYMENT_MODES,
  GENDERS,
} from '../../config/constants.js';

export const createLeadSchema = z
  .object({
    fullName: z.string().trim().min(2).max(150),
    phone: z.string().trim().regex(/^[0-9+\-\s]{8,20}$/, 'Invalid phone number'),
    email: z.string().trim().email().max(150).optional().or(z.literal('')),
    source: z.enum(LEAD_SOURCES),
    vehicleType: z.enum(VEHICLE_TYPES),
    interestedCourse: z.enum(COURSE_CODES).optional(),
    hasLearnersLicence: z.boolean().default(false),
    llNumber: z.string().trim().max(50).optional(),
    pickupRequired: z.boolean().default(false),
    pickupAddress: z.string().trim().max(500).optional(),
    preferredTimeSlot: z.string().trim().max(60).optional(),
    femaleInstructorPref: z.boolean().default(false),
    wantsTrial: z.boolean().default(false),
    trialDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    trialTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
    registrationTrack: z.enum(REGISTRATION_TRACKS).optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.pickupRequired && (!data.pickupAddress || data.pickupAddress.length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['pickupAddress'],
        message: 'pickupAddress is required when pickupRequired is true',
      });
    }
  });

export const updateLeadSchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  trialStatus: z.enum(TRIAL_STATUSES).optional(),
  trialDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  trialTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
  trialNotes: z.string().trim().max(1000).optional(),
  interestedCourse: z.enum(COURSE_CODES).optional(),
  pickupRequired: z.boolean().optional(),
  pickupAddress: z.string().trim().max(500).optional(),
  preferredTimeSlot: z.string().trim().max(60).optional(),
  femaleInstructorPref: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const listLeadsQuerySchema = z.object({
  status: z.enum(LEAD_STATUSES).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
  vehicleType: z.enum(VEHICLE_TYPES).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const leadIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const convertLeadSchema = z
  .object({
    registrationTrack: z.enum(REGISTRATION_TRACKS).default('SELF'),
    courseCode: z.enum(COURSE_CODES),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    gender: z.enum(GENDERS).optional(),
    address: z.string().trim().max(500).optional(),
    llIssueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    parent: z
      .object({
        fullName: z.string().trim().min(2).max(150),
        phone: z.string().trim().regex(/^[0-9+\-\s]{8,20}$/),
        email: z.string().trim().email().max(150).optional().or(z.literal('')),
        relationship: z.string().trim().min(2).max(40).default('PARENT'),
        billingAddress: z.string().trim().min(5).max(500),
        city: z.string().trim().max(80).default('Pune'),
        pincode: z.string().trim().max(12).optional(),
        gstNumber: z.string().trim().max(20).optional(),
        preferredPaymentMode: z.enum(PAYMENT_MODES).optional(),
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.registrationTrack === 'PARENT_CHILD' && !data.parent) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['parent'],
        message: 'Mandatory parent details are required for PARENT_CHILD conversion',
      });
    }
  });
