import { z } from 'zod';

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD');

const skillEntrySchema = z.object({
  skill: z.string().min(2).max(60),
  rating: z.coerce.number().int().min(1).max(5),
  status: z.enum(['NEEDS_WORK', 'PRACTICING', 'CONFIDENT']).optional(),
  note: z.string().max(250).optional(),
});

export const logLessonProgressSchema = z.object({
  learnerId: z.string().min(2).max(100),
  learnerName: z.string().min(2).max(150),
  instructorId: z.string().min(2).max(64).optional(),
  instructorName: z.string().min(2).max(150).optional(),
  lessonDate: dateSchema,
  lessonNumber: z.coerce.number().int().min(1).max(60).nullable().optional(),
  skills: z.array(skillEntrySchema).min(1).max(20),
  overallRating: z.coerce.number().int().min(1).max(5),
  notes: z.string().max(1000).optional(),
  nextFocusAreas: z.array(z.string().min(2).max(80)).default([]),
});
