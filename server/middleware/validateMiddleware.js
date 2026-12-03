const { z } = require('zod');
const { AppError } = require('./errorMiddleware');

const objectIdSchema = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID format');

function formatZodErrors(zodError) {
  return zodError.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
}

/**
 * Validates req.body against a Zod schema before the controller runs.
 */
function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});

    if (!result.success) {
      return next(new AppError('Validation failed', 400, formatZodErrors(result.error)));
    }

    req.body = result.data;
    return next();
  };
}

/**
 * Validates req.params against a Zod schema (for example, MongoDB ObjectIds).
 */
function validateParams(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.params);

    if (!result.success) {
      return next(new AppError('Invalid URL parameter', 400, formatZodErrors(result.error)));
    }

    Object.assign(req.params, result.data);
    return next();
  };
}

module.exports = {
  objectIdSchema,
  validateBody,
  validateParams,
};
