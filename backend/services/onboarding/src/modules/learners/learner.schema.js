import { z } from 'zod';

export const searchLearnersQuerySchema = z.object({
  q: z.string().trim().max(100).default(''),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  offset: z.coerce.number().int().min(0).default(0),
});

export const learnerIdParamsSchema = z.object({
  id: z.string().uuid(),
});
