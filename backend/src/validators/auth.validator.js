const { z } = require('zod');

const registerSchema = z.object({
  full_name: z.string().trim().min(2, 'must be at least 2 characters').max(100),
  email: z.string().trim().toLowerCase().email('must be a valid email').max(254),
  // bcrypt only uses the first 72 bytes, so cap the length
  password: z.string().min(8, 'must be at least 8 characters').max(72),
  phone: z
    .string()
    .trim()
    .regex(/^[0-9+\-\s]{7,20}$/, 'must be a valid phone number')
    .optional(),
  language: z
    .preprocess((v) => (typeof v === 'string' ? v.toUpperCase() : v), z.enum(['EN', 'BN']))
    .optional(),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('must be a valid email'),
  password: z.string().min(1, 'is required'),
});

module.exports = { registerSchema, loginSchema };