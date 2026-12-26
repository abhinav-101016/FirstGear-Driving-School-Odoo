import { z } from 'zod';
import { DOC_TYPES } from '../../config/constants.js';

export const uploadDocumentBodySchema = z.object({
  learnerId: z.string().uuid(),
  docType: z.enum(DOC_TYPES),
  signedByName: z.string().trim().min(2).max(150).optional(),
});

export const eSignSchema = z.object({
  learnerId: z.string().uuid(),
  signedByName: z.string().trim().min(2).max(150),
  // Accepts data URI PNG/SVG or base64 signature payload from mobile e-sign pad
  signatureData: z.string().trim().min(20).max(500_000),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Enrollment consent must be explicitly accepted' }),
  }),
});

export const learnerDocsParamsSchema = z.object({
  learnerId: z.string().uuid(),
});

export const docIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const verifyDocumentBodySchema = z.object({
  verified: z.boolean().default(true),
});
