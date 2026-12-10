const { outageStatus, serializeOutage, endOf, formatBD } = require('../src/utils/outageSerializers');

const base = {
  id: 1, areaId: 2, authorityId: 3, createdById: 7, startTime: new Date('2026-12-10T03:00:00Z'), durationMinutes: 120,
  reason: 'Maintenance', source: 'DESCO notice 45', isCancelled: false, publishedAt: new Date('2026-12-09T00:00:00Z'),
  restoredAt: null, createdAt: new Date('2026-12-09'),
  area: { id: 2, nameEn: 'Boyra', nameBn: null }, authority: { id: 3, name: 'DESCO' }, createdBy: { id: 7, fullName: 'Mod One' },
};

describe('outageStatus', () => {
  test.each([
    ['upcoming', '2026-12-10T02:59:00Z', {}],
    ['ongoing at the start', '2026-12-10T03:00:00Z', {}],
    ['ongoing near the end', '2026-12-10T04:59:00Z', {}],
    ['ended at the end time', '2026-12-10T05:00:00Z', {}],
    ['restored', '2026-12-10T04:00:00Z', { restoredAt: new Date() }],
    ['cancelled wins over everything', '2026-12-10T04:00:00Z', { isCancelled: true, restoredAt: new Date() }],
    ['draft', '2026-12-10T04:00:00Z', { publishedAt: null }],
  ])('%s', (name, now, patch) => {
    const expected = name.split(' ')[0];
    expect(outageStatus({ ...base, ...patch }, new Date(now))).toBe(expected);
  });
});

test('end time is start + duration', () => {
  expect(endOf(base).toISOString()).toBe('2026-12-10T05:00:00.000Z');
});

test('public view has the source but not who entered it or the publish time', () => {
  const o = serializeOutage(base, { now: new Date('2026-12-10T03:30:00Z') });
  expect(o).toMatchObject({ id: 1, status: 'ongoing', source: 'DESCO notice 45', authority: { name: 'DESCO' }, area: { name_en: 'Boyra' } });
  expect(JSON.stringify(o)).not.toMatch(/Mod One|created_by|published_at/);
});

test('moderator view adds who created it and when it was published', () => {
  const o = serializeOutage(base, { moderator: true });
  expect(o.created_by).toEqual({ id: 7, full_name: 'Mod One' });
  expect(o.published_at).toEqual(base.publishedAt);
});

test('times in messages use Bangladesh time', () => {
  expect(formatBD('2026-12-10T03:00:00Z')).toMatch(/10 Dec 2026/);
  expect(formatBD('2026-12-10T03:00:00Z')).toMatch(/09:00/);
});