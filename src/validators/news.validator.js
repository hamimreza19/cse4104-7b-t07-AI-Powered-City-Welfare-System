const { z } = require('zod');
const { lower, blankToUndefined } = require('./common.validator');

const reviewStatus = z.preprocess(lower, z.enum(['pending', 'verified', 'rejected']));
const httpUrl = z.string().url().refine((value) => {
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}, 'must be an HTTP(S) URL');
const dateParam = (edge) => z.string().trim().transform((value, ctx) => {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(
    dateOnly
      ? `${value}T${edge === 'to' ? '23:59:59.999' : '00:00:00.000'}+06:00`
      : value
  );
  if (Number.isNaN(date.getTime())) {
    ctx.addIssue({ code: 'custom', message: 'must be a valid date' });
    return z.NEVER;
  }
  const validDay = !dateOnly || new Date(date.getTime() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10) === value;
  if (!validDay) {
    ctx.addIssue({ code: 'custom', message: 'must be a valid date' });
    return z.NEVER;
  }
  return date;
});

const listQuerySchema = z.object({
  area_id: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
  archived: z
    .preprocess(lower, z.enum(['true', 'false']))
    .transform((value) => value === 'true')
    .optional(),
  status: reviewStatus.optional(),
  from: dateParam('from').optional(),
  to: dateParam('to').optional(),
  page: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
  limit: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
}).refine((data) => !(data.from && data.to) || data.from <= data.to, {
  path: ['to'],
  message: 'from must not be after to',
});

const reviewListSchema = listQuerySchema.extend({
  uncertain: z.preprocess(
    (value) => (typeof value === 'string' ? value.toLowerCase() : value),
    z.enum(['true', 'false']).transform((value) => value === 'true')
  ).optional(),
});

const createNewsSchema = z.object({
  title: z.string().trim().min(5).max(300),
  source_name: z.string().trim().min(1).max(150),
  summary: z.preprocess(blankToUndefined, z.string().trim().max(10000).optional()),
  url: z.preprocess(blankToUndefined, httpUrl.optional()),
  published_at: z.preprocess(blankToUndefined, z.coerce.date().optional()),
  area_id: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
  language: z.preprocess(blankToUndefined, z.preprocess(lower, z.enum(['en', 'bn']).optional())),
});

const reviewSchema = z.object({
  status: z.preprocess(blankToUndefined, z.preprocess(lower, z.enum(['verified', 'rejected']).optional())),
  area_id: z.union([z.coerce.number().int().positive(), z.null()]).optional(),
  location_id: z.union([z.coerce.number().int().positive(), z.null()]).optional(),
  is_archived: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: 'send at least one field to update',
});

const idParamSchema = z.object({ id: z.coerce.number().int().positive() });
const removeQuerySchema = z.object({ reason: z.string().trim().max(300).optional() });

const newsListQuerySchema = listQuerySchema;
const updateNewsSchema = z
  .object({
    status: reviewStatus.optional(),
    location_id: z.union([z.coerce.number().int().positive(), z.null()]).optional(),
    is_archived: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: 'send at least one field to update' });

module.exports = {
  httpUrl,
  listQuerySchema,
  reviewListSchema,
  createNewsSchema,
  reviewSchema,
  idParamSchema,
  removeQuerySchema,
  newsListQuerySchema,
  updateNewsSchema,
};
