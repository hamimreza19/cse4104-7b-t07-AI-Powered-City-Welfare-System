const { z } = require('zod');

const lower = (v) => (typeof v === 'string' ? v.toLowerCase() : v);

// Forms send empty fields as "", which should count as "not sent"
const blankToUndefined = (v) => (v === '' || v === null ? undefined : v);

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('must be a valid id'),
});

module.exports = { lower, blankToUndefined, idParamSchema };