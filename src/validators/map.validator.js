const { z } = require('zod');

const blank = (v) => (v === '' || v === null ? undefined : v);
const LAYERS = ['waterlogging', 'city_reports', 'lost_found', 'outages'];

// GET /map?layers=waterlogging,city_reports&bbox=minLng,minLat,maxLng,maxLat
const mapQuerySchema = z.object({
  layers: z.preprocess(
    blank,
    z
      .string()
      .transform((s) => [...new Set(s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))])
      .refine((a) => a.length > 0 && a.every((x) => LAYERS.includes(x)), `layers must be from: ${LAYERS.join(', ')}`)
      .optional()
  ),
  bbox: z.preprocess(
    blank,
    z
      .string()
      .transform((s) => s.split(',').map((n) => Number(n.trim())))
      .refine((a) => a.length === 4 && a.every(Number.isFinite), 'must be minLng,minLat,maxLng,maxLat')
      .refine((a) => a[0] < a[2] && a[1] < a[3], 'min values must be smaller than max values')
      .optional()
  ),
});

module.exports = { mapQuerySchema, LAYERS };