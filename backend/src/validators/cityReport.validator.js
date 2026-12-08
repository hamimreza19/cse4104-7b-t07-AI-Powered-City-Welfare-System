const { z } = require('zod');

const lower = (v) => (typeof v === 'string' ? v.toLowerCase().trim() : v);
const blankToUndefined = (v) => (v === '' || v === null ? undefined : v);
const id = z.coerce.number().int().positive('must be a valid id');

const CATEGORIES = ['garbage', 'damaged_road', 'pothole', 'broken_streetlight', 'drainage', 'other'];
const category = z.preprocess(lower, z.enum(CATEGORIES));
const status = z.preprocess(lower, z.enum(['submitted', 'under_review', 'forwarded', 'in_progress', 'resolved']));

// POST /city-reports (multipart: photo + text fields)
const createCityReportSchema = z.object({
  description: z.string().trim().min(10, 'must be at least 10 characters').max(1000),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  area_id: z.preprocess(blankToUndefined, id.optional()),
  // The citizen may pick a category. If not, it is "other" until a moderator or the AI suggestion sets it.
  category: z.preprocess(blankToUndefined, category.optional()),
});

// GET /city-reports
const listQuerySchema = z.object({
  status: z.preprocess(blankToUndefined, status.optional()),
  category: z.preprocess(blankToUndefined, category.optional()),
  area_id: z.preprocess(blankToUndefined, id.optional()),
  include_spam: z.preprocess(
    blankToUndefined,
    z.enum(['true', 'false']).transform((v) => v === 'true').optional()
  ),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
  limit: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
});

const summaryQuerySchema = z.object({
  area_id: z.preprocess(blankToUndefined, id.optional()),
  category: z.preprocess(blankToUndefined, category.optional()),
});

const idParamSchema = z.object({ id });

// PATCH /city-reports/:id/status. "forwarded" has its own endpoint (it needs an authority).
const updateStatusSchema = z
  .object({
    status: z.preprocess(lower, z.enum(['under_review', 'in_progress', 'resolved'])),
    note: z.preprocess(blankToUndefined, z.string().trim().max(300).optional()),
  })
  .refine((d) => d.status === 'under_review' || (d.note && d.note.length >= 5), {
    path: ['note'],
    message: 'a note of at least 5 characters is required to confirm authority action',
  });

const forwardSchema = z.object({
  authority_id: id,
  note: z.preprocess(blankToUndefined, z.string().trim().max(300).optional()),
});

const removeQuerySchema = z.object({
  reason: z.preprocess(blankToUndefined, z.string().trim().max(300).optional()),
});

module.exports = {
  CATEGORIES,
  createCityReportSchema,
  listQuerySchema,
  summaryQuerySchema,
  idParamSchema,
  updateStatusSchema,
  forwardSchema,
  removeQuerySchema,
};