const { z } = require('zod');
const { lower, blankToUndefined } = require('./common.validator');

// A date without a time ("2026-12-05") is read in Bangladesh time (UTC+6, no daylight saving).
// "start" means 00:00 of that day and "end" means 23:59:59 of that day.
const dateParam = (edge) =>
  z
    .string()
    .trim()
    .transform((value, ctx) => {
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
      const time = edge === 'end' ? '23:59:59.999' : '00:00:00.000';
      const date = new Date(dateOnly ? `${value}T${time}+06:00` : value);
      if (Number.isNaN(date.getTime())) {
        ctx.addIssue({ code: 'custom', message: 'must be a valid date' });
        return z.NEVER;
      }
      return date;
    });

// Only verified and pending items are public. Rejected items are never listed (FR-09).
const publicStatus = z.preprocess(
  (value) => lower(blankToUndefined(value)),
  z.enum(['verified', 'pending']).optional()
);

const listQuerySchema = z
  .object({
    area_id: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
    status: publicStatus,
    from: dateParam('start').optional(),
    to: dateParam('end').optional(),
  })
  .refine((d) => !(d.from && d.to) || d.from <= d.to, { message: 'from must not be after to' });

// bbox = "minLng,minLat,maxLng,maxLat" (the order Leaflet and GeoJSON use)
const bboxParam = z
  .string()
  .trim()
  .transform((value, ctx) => {
    const parts = value.split(',').map((p) => Number(p.trim()));
    const bad = (message) => {
      ctx.addIssue({ code: 'custom', message });
      return z.NEVER;
    };
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
      return bad('must be minLng,minLat,maxLng,maxLat');
    }
    const [minLng, minLat, maxLng, maxLat] = parts;
    if (minLng >= maxLng || minLat >= maxLat) return bad('minimum values must be below maximum values');
    if (Math.abs(minLat) > 90 || Math.abs(maxLat) > 90 || Math.abs(minLng) > 180 || Math.abs(maxLng) > 180) {
      return bad('coordinates are out of range');
    }
    return { minLng, minLat, maxLng, maxLat };
  });

const mapQuerySchema = z.object({
  bbox: bboxParam.optional(),
  status: publicStatus,
});

// Fields arrive as text when the request is multipart/form-data (photo upload),
// so numbers and dates are converted here. If "datetime" is not sent, "now" is used.
const createReportSchema = z.object({
  area_id: z.preprocess(blankToUndefined, z.coerce.number().int().positive().optional()),
  description: z.string().trim().min(5, 'must be at least 5 characters').max(2000),
  lat: z.preprocess(blankToUndefined, z.coerce.number().min(-90).max(90)),
  lng: z.preprocess(blankToUndefined, z.coerce.number().min(-180).max(180)),
  datetime: z.preprocess(
    blankToUndefined,
    z.coerce
      .date()
      .refine((d) => d.getTime() <= Date.now() + 5 * 60 * 1000, 'cannot be in the future')
      .optional()
  ).transform((d) => d ?? new Date()),
});

const verifySchema = z.object({
  status: z.preprocess(lower, z.enum(['verified', 'rejected', 'pending'])),
  note: z.string().trim().max(300).optional(),
});

const mergeSchema = z.object({
  target_id: z.coerce.number().int().positive('must be a valid report id'),
});

// DELETE has no body, so the optional reason for the audit log goes in the query string
const removeQuerySchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

module.exports = {
  listQuerySchema,
  mapQuerySchema,
  createReportSchema,
  verifySchema,
  mergeSchema,
  removeQuerySchema,
};