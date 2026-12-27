const { z } = require('zod');

const lower = (v) => (typeof v === 'string' ? v.toLowerCase() : v);
const topic = z.preprocess(lower, z.enum(['waterlogging', 'outage']));

// topic is optional: leaving it out subscribes to both waterlogging and outage alerts
const subscribeSchema = z.object({
  area_id: z.coerce.number().int().positive('must be a valid area id'),
  topic: topic.optional(),
});

const areaParamSchema = z.object({
  areaId: z.coerce.number().int().positive('must be a valid area id'),
});

const topicQuerySchema = z.object({
  topic: topic.optional(),
});

module.exports = { subscribeSchema, areaParamSchema, topicQuerySchema };