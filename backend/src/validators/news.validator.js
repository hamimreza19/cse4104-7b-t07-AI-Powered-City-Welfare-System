const { z } = require('zod');
const { lower } = require('./common.validator');

const reviewStatus = z.preprocess(lower, z.enum(['pending', 'verified', 'rejected']));

const newsListQuerySchema = z.object({
  area_id: z.coerce.number().int().positive().optional(),
  // archived=true shows archived news, otherwise only current news
  archived: z
    .preprocess(lower, z.enum(['true', 'false']))
    .transform((v) => v === 'true')
    .optional(),
  status: reviewStatus.optional(),
});

// location_id: a Khulna area id, or null when the location is unclear
const updateNewsSchema = z
  .object({
    status: reviewStatus.optional(),
    location_id: z.union([z.coerce.number().int().positive(), z.null()]).optional(),
    is_archived: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'send at least one field to update' });

module.exports = { newsListQuerySchema, updateNewsSchema };