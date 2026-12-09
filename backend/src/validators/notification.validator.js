const { z } = require('zod');

const blank = (v) => (v === '' || v === null ? undefined : v);

const listQuerySchema = z.object({
  is_read: z.preprocess(blank, z.enum(['true', 'false']).transform((v) => v === 'true').optional()),
  type: z.preprocess(blank, z.string().trim().toLowerCase().min(1).max(30).optional()),
  page: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  limit: z.preprocess(blank, z.coerce.number().int().positive().optional()),
});

const idParamSchema = z.object({ id: z.coerce.number().int().positive('must be a valid id') });

module.exports = { listQuerySchema, idParamSchema };