const { z } = require('zod');

const lower = (v) => (typeof v === 'string' ? v.toLowerCase().trim() : v);
const blank = (v) => (v === '' || v === null ? undefined : v);
const id = z.coerce.number().int().positive('must be a valid id');

// The API document does not fix the categories, so the team list is kept here in one place.
const CATEGORIES = ['electronics', 'documents', 'wallet_bag', 'keys', 'jewelry', 'clothing', 'pet', 'vehicle', 'other'];
const category = z.preprocess(lower, z.enum(CATEGORIES));
const itemType = z.preprocess(lower, z.enum(['lost', 'found']));

// Bangladesh time (UTC+6, no daylight saving)
const todayBD = () => new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10);

const dateOnly = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; // rejects 2026-02-30
  }, 'must be a real date');
const pastDate = dateOnly.refine((s) => s <= todayBD(), 'cannot be in the future');

const text = (max, min = 1) => z.preprocess(blank, z.string().trim().min(min).max(max).optional());

const fields = {
  item_name: z.string().trim().min(2).max(150),
  category,
  description: z.string().trim().min(10, 'must be at least 10 characters').max(1000),
  date: pastDate,
  lat: z.preprocess(blank, z.coerce.number().min(-90).max(90).optional()),
  lng: z.preprocess(blank, z.coerce.number().min(-180).max(180).optional()),
  area_id: z.preprocess(blank, id.optional()),
  verification_question: text(300, 5), // found items only (FR-46)
  gd_number: text(50), // lost items only (FR-36)
  gd_police_station: text(120),
  gd_date: z.preprocess(blank, pastDate.optional()),
};

const coordsTogether = (d, ctx) => {
  if ((d.lat === undefined) !== (d.lng === undefined)) {
    ctx.addIssue({ code: 'custom', path: ['lat'], message: 'lat and lng must be given together' });
  }
};
const hasGd = (d) => Boolean(d.gd_number || d.gd_police_station || d.gd_date);

// POST /items (multipart: photo + text fields)
const createItemSchema = z
  .object({ item_type: itemType, ...fields })
  .superRefine((d, ctx) => {
    coordsTogether(d, ctx);
    if (d.item_type === 'found' && hasGd(d)) {
      ctx.addIssue({ code: 'custom', path: ['gd_number'], message: 'GD details are only for lost items' });
    }
    if (d.item_type === 'lost' && d.verification_question) {
      ctx.addIssue({ code: 'custom', path: ['verification_question'], message: 'only found items can have a verification question' });
    }
  });

// PUT /items/:id: any of the fields. The item type cannot be changed.
const updateItemSchema = z.object(fields).partial().superRefine(coordsTogether);

const listQuerySchema = z.object({
  q: text(100),
  type: z.preprocess(blank, itemType.optional()),
  category: z.preprocess(blank, category.optional()),
  from: z.preprocess(blank, dateOnly.optional()),
  to: z.preprocess(blank, dateOnly.optional()),
  area_id: z.preprocess(blank, id.optional()),
  page: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  limit: z.preprocess(blank, z.coerce.number().int().positive().optional()),
});

const idParamSchema = z.object({ id });

const createClaimSchema = z.object({
  proof_description: z.string().trim().min(10, 'describe identifying details (at least 10 characters)').max(1000),
  verification_answer: text(300),
});

const reviewClaimSchema = z.object({
  status: z.preprocess(lower, z.enum(['approved', 'rejected'])),
  note: text(300),
});

const reportItemSchema = z.object({ reason: z.string().trim().min(5).max(300) });

const moderationQuerySchema = z.object({
  flagged: z.preprocess(blank, z.enum(['true', 'false']).transform((v) => v === 'true').optional()),
  page: z.preprocess(blank, z.coerce.number().int().positive().optional()),
  limit: z.preprocess(blank, z.coerce.number().int().positive().optional()),
});

const removeItemQuerySchema = z.object({ reason: z.string().trim().min(3, 'a reason is required').max(300) });

module.exports = {
  CATEGORIES,
  createItemSchema,
  updateItemSchema,
  listQuerySchema,
  idParamSchema,
  createClaimSchema,
  reviewClaimSchema,
  reportItemSchema,
  moderationQuerySchema,
  removeItemQuerySchema,
};