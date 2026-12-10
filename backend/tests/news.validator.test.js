const v = require('../src/validators/news.validator');

test('public list query', () => {
  expect(v.listQuerySchema.safeParse({ area_id: '2', from: '2026-12-01', page: '2' }).data).toMatchObject({ area_id: 2, page: 2 });
  expect(v.listQuerySchema.safeParse({ from: '2026-02-30' }).success).toBe(false);
  expect(v.listQuerySchema.safeParse({ area_id: 'x' }).success).toBe(false);
});

test('review list query', () => {
  expect(v.reviewListSchema.safeParse({ status: 'PENDING', uncertain: 'true' }).data).toMatchObject({ status: 'pending', uncertain: true });
  expect(v.reviewListSchema.safeParse({ status: 'maybe' }).success).toBe(false);
  expect(v.reviewListSchema.safeParse({}).success).toBe(true);
});

describe('createNewsSchema', () => {
  const ok = { title: 'Waterlogging hits Khulna roads', source_name: 'Daily Star' };
  test('accepts the minimum and the full form', () => {
    expect(v.createNewsSchema.safeParse(ok).success).toBe(true);
    const r = v.createNewsSchema.safeParse({ ...ok, url: 'https://example.com/a', published_at: '2026-12-05T10:00:00+06:00', area_id: '3', language: 'BN', summary: '' });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ area_id: 3, language: 'bn' });
    expect(r.data.published_at).toBeInstanceOf(Date);
  });
  test.each([
    ['short title', { title: 'abc' }],
    ['no source', { source_name: '' }],
    ['javascript link', { url: 'javascript:alert(1)' }],
    ['ftp link', { url: 'ftp://example.com/a' }],
    ['not a link', { url: 'hello' }],
    ['bad language', { language: 'fr' }],
    ['bad date', { published_at: 'yesterday-ish' }],
  ])('rejects %s', (_n, patch) => {
    expect(v.createNewsSchema.safeParse({ ...ok, ...patch }).success).toBe(false);
  });
});

test('review and remove schemas', () => {
  expect(v.reviewSchema.safeParse({ status: 'VERIFIED', area_id: 2 }).data).toMatchObject({ status: 'verified', area_id: 2 });
  expect(v.reviewSchema.safeParse({ status: 'pending' }).success).toBe(false);
  expect(v.idParamSchema.safeParse({ id: '0' }).success).toBe(false);
  expect(v.removeQuerySchema.safeParse({}).success).toBe(true);
});