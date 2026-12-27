const { z } = require('zod');

const blank = (v) => (v === '' || v === null ? undefined : v);
const dateOnly = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'must be a real date');

const logsQuerySchema = z.object({
  action: z.preprocess(blank, z.string().trim().toLowerCase().min(1).max(50).optional()),
  target_type: z.preprocess(blank, z.string().trim().toLowerCase().min(1).max(50).optional()),
  actor_id: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  from: z.preprocess(blank, dateOnly.optional()),
  to: z.preprocess(blank, dateOnly.optional()),
  page: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  limit: z.preprocess(blank, z.coerce.number().int().positive().optional()),
});

const updateUserRoleSchema = z.object({
  role: z.enum(['citizen', 'moderator', 'administrator']),
});

const updateUserStatusSchema = z.object({
  is_active: z.boolean(),
});

module.exports = { logsQuerySchema, updateUserRoleSchema, updateUserStatusSchema };