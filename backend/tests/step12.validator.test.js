const n = require('../src/validators/notification.validator');
const m = require('../src/validators/map.validator');
const a = require('../src/validators/admin.validator');

test('notification list query', () => {
  expect(n.listQuerySchema.safeParse({ is_read: 'false', type: 'MATCH' }).data).toMatchObject({ is_read: false, type: 'match' });
  expect(n.listQuerySchema.safeParse({ is_read: 'maybe' }).success).toBe(false);
  expect(n.listQuerySchema.safeParse({}).success).toBe(true);
  expect(n.idParamSchema.safeParse({ id: 'x' }).success).toBe(false);
});

test('map query: layers and bbox', () => {
  expect(m.mapQuerySchema.safeParse({}).success).toBe(true);
  const r = m.mapQuerySchema.safeParse({ layers: 'Waterlogging, lost_found,waterlogging', bbox: '89.4,22.7,89.7,22.9' });
  expect(r.data.layers).toEqual(['waterlogging', 'lost_found']);
  expect(r.data.bbox).toEqual([89.4, 22.7, 89.7, 22.9]);
  expect(m.mapQuerySchema.safeParse({ layers: 'weather' }).success).toBe(false);
  expect(m.mapQuerySchema.safeParse({ bbox: '1,2,3' }).success).toBe(false);
  expect(m.mapQuerySchema.safeParse({ bbox: '89.7,22.9,89.4,22.7' }).success).toBe(false);
});

test('admin log query', () => {
  expect(a.logsQuerySchema.safeParse({ action: 'VERIFY', actor_id: '2', from: '2026-12-01' }).data).toMatchObject({ action: 'verify', actor_id: 2 });
  expect(a.logsQuerySchema.safeParse({ from: '2026-02-30' }).success).toBe(false);
  expect(a.logsQuerySchema.safeParse({ actor_id: '0' }).success).toBe(false);
});