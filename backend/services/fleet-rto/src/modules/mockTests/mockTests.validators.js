import { z } from 'zod';

export const mockTestQuestionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(30).default(10),
  category: z.enum(['ROAD_SIGNS', 'TRAFFIC_RULES', 'SAFETY', 'RTO_RULES']).optional(),
});

export const submitMockTestSchema = z.object({
  learnerId: z.string().min(2).max(100),
  learnerName: z.string().min(2).max(150),
  answers: z
    .array(
      z.object({
        questionId: z.coerce.number().int().positive(),
        selectedIndex: z.coerce.number().int().min(0).max(3),
      })
    )
    .min(1)
    .max(30),
});
