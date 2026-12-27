const { z } = require('zod');

const lower = (v) => (typeof v === 'string' ? v.toLowerCase() : v);

const phoneRule = z
  .string()
  .trim()
  .regex(/^[0-9+\-\s]{7,20}$/, 'must be a valid phone number');

// Only these three fields can be changed. Anything else in the body (role, email,
// is_active ...) is dropped by zod, so a user can never promote themselves.
const updateProfileSchema = z
  .object({
    full_name: z.string().trim().min(2, 'must be at least 2 characters').max(120).optional(),
    language: z.preprocess(lower, z.enum(['en', 'bn'])).optional(),
    // send "" or null to remove the phone number
    phone: z.union([phoneRule, z.literal(''), z.null()]).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'send at least one field to update' });

const SUBMISSION_TYPES = ['waterlogging', 'outage', 'city_report', 'item'];

// every status value used by the ER diagram's review, city and item enums
const SUBMISSION_STATUSES = [
  'pending', 'verified', 'rejected',
  'submitted', 'under_review', 'forwarded', 'in_progress', 'resolved',
  'active', 'claimed', 'returned', 'removed',
];

// page and limit are read by getPagination(), so they are not listed here
const submissionsQuerySchema = z.object({
  type: z.preprocess(lower, z.enum(SUBMISSION_TYPES)).optional(),
  status: z.preprocess(lower, z.enum(SUBMISSION_STATUSES)).optional(),
});

module.exports = { updateProfileSchema, submissionsQuerySchema, SUBMISSION_TYPES };