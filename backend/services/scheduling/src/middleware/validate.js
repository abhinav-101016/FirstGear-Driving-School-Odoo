import { AppError } from '../utils/AppError.js';

/**
 * Validate req[source] against a Zod schema and assign parsed value back.
 */
export function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(new AppError('Validation failed', 400, 'VALIDATION_ERROR', issues));
    }
    req[source] = result.data;
    return next();
  };
}
