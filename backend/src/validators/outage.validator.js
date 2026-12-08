const { z } = require('zod');
const { lower, blankToUndefined } = require('./common.validator');

// "2026-12-05" means the whole day in Bangladesh time (UTC+6)
const dayParam = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const from = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000+06:00`) : null;
    // JavaScript turns 2026-02-30 into 1 March, so the day is checked again
    const real =
      from &&
      !Number.isNaN(from.getTime()) &&
      new Date(from.getTime() + 6 * 3600 * 1000).toISOString().slice(0, 10) === value;
    if (!real) {
      ctx.addIssue({ code: 'custom', message: 'must be a date like 2026-12-05' });
      return z.NEVER;
    }
    return { from, to: new Date(from.getTime() + 24 * 60 * 60 * 1000 - 1) };
  });

// An ISO date-time such as 2026-12-06T22:00:00+06:00 (text only, never a bare number)
const dateTime = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      ctx.addIssue({ code: 'custom', message: 'must be a valid date and time' });
      return z.NEVER;
    }
    return date;
  });

const areaId = z.coerce.number().int().positive();

const listQuerySchema = z.object({
  area_id: areaId.optional(),
  date: dayParam.optional(),
});

const manageQuerySchema = z.object({
  area_id: areaId.optional(),
  status: z.preprocess(lower, z.enum(['draft', 'published', 'cancelled', 'restored'])).optional(),
});

// Same fields for create (POST) and edit (PUT)
const noticeSchema = z.object({
  authority_id: z.coerce.number().int().positive(),
  area_id: areaId,
  start_time: dateTime,
  duration_minutes: z.coerce.number().int().min(1).max(1440, 'must be 1440 minutes (24 hours) or less'),
  reason: z.preprocess(blankToUndefined, z.string().trim().max(300).optional()),
  source: z.string().trim().min(3, 'must be at least 3 characters').max(200),
});

const cancelSchema = z.object({
  reason: z.string().trim().min(3, 'must be at least 3 characters').max(300),
});

const extractSchema = z.object({
  notice_text: z.string().trim().min(20, 'must be at least 20 characters').max(5000),
});

const observationListQuerySchema = z.object({
  area_id: areaId.optional(),
});

const createObservationSchema = z
  .object({
    area_id: areaId,
    lat: z.preprocess(blankToUndefined, z.coerce.number().min(-90).max(90).optional()),
    lng: z.preprocess(blankToUndefined, z.coerce.number().min(-180).max(180).optional()),
    description: z.preprocess(blankToUndefined, z.string().trim().max(500).optional()),
    observed_at: z.preprocess(
      blankToUndefined,
      dateTime.refine((d) => d.getTime() <= Date.now() + 5 * 60 * 1000, 'cannot be in the future').optional()
    ),
  })
  .refine((d) => (d.lat === undefined) === (d.lng === undefined), {
    message: 'send both lat and lng, or neither',
    path: ['lat'],
  })
  .transform((d) => ({ ...d, observed_at: d.observed_at ?? new Date() }));

const patternsQuerySchema = z.object({
  area_id: areaId.optional(),
});

module.exports = {
  listQuerySchema,
  manageQuerySchema,
  noticeSchema,
  cancelSchema,
  extractSchema,
  observationListQuerySchema,
  createObservationSchema,
  patternsQuerySchema,
};