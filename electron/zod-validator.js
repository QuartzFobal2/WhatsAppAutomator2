// Zod validation helper for CommonJS Electron environment
// This allows using Zod schemas in the Electron main process

const { z } = require('zod');

/**
 * Validate data against a Zod schema
 * @param {z.ZodSchema} schema - Zod schema to validate against
 * @param {any} data - Data to validate
 * @returns {{ valid: boolean, data?: any, error?: string }}
 */
function validateWithZod(schema, data) {
  try {
    const result = schema.safeParse(data);
    
    if (result.success) {
      return {
        valid: true,
        data: result.data,
      };
    } else {
      // Format Zod errors into a readable message
      const errors = result.error.errors.map(err => {
        const path = err.path.join('.');
        return path ? `${path}: ${err.message}` : err.message;
      });
      
      return {
        valid: false,
        error: errors.join('; '),
      };
    }
  } catch (error) {
    return {
      valid: false,
      error: `Validation error: ${error.message}`,
    };
  }
}

/**
 * Validate and throw if invalid
 * @param {z.ZodSchema} schema - Zod schema to validate against
 * @param {any} data - Data to validate
 * @returns {any} - Validated data
 * @throws {Error} - If validation fails
 */
function validateOrThrow(schema, data) {
  const result = validateWithZod(schema, data);
  
  if (!result.valid) {
    throw new Error(result.error);
  }
  
  return result.data;
}

module.exports = {
  validateWithZod,
  validateOrThrow,
};

