const v = require('../src/validators/cityReport.validator');

describe('createCityReportSchema', () => {
  const ok = { description: 'Garbage pile near the school gate', lat: '22.81', lng: '89.55' };

  test('accepts form-data text fields; category is optional', () => {
    const r = v.createCityReportSchema.safeParse(ok);
    expect(r.success).toBe(true);
    expect(r.data.lat).toBe(22.81);
    expect(r.data.category).toBeUndefined();
  });
  test('lowercases the category and rejects unknown ones', () => {
    expect(v.createCityReportSchema.safeParse({ ...ok, category: 'POTHOLE' }).data.category).toBe('pothole');
    expect(v.createCityReportSchema.safeParse({ ...ok, category: 'noise' }).success).toBe(false);
  });
  test.each([
    ['short description', { description: 'bad' }],
    ['missing lng', { lng: undefined }],
    ['lat out of range', { lat: 200 }],
    ['bad area id', { area_id: 'x' }],
  ])('rejects %s', (_n, patch) => {
    expect(v.createCityReportSchema.safeParse({ ...ok, ...patch }).success).toBe(false);
  });
});

describe('status and forward', () => {
  test('under_review needs no note, but in_progress and resolved do', () => {
    expect(v.updateStatusSchema.safeParse({ status: 'under_review' }).success).toBe(true);
    expect(v.updateStatusSchema.safeParse({ status: 'in_progress' }).success).toBe(false);
    expect(v.updateStatusSchema.safeParse({ status: 'resolved', note: 'ok' }).success).toBe(false);
    expect(v.updateStatusSchema.safeParse({ status: 'resolved', note: 'Road repaired' }).success).toBe(true);
  });
  test('"forwarded" and unknown statuses are not accepted here', () => {
    expect(v.updateStatusSchema.safeParse({ status: 'forwarded', note: 'Some note' }).success).toBe(false);
    expect(v.updateStatusSchema.safeParse({ status: 'done', note: 'Some note' }).success).toBe(false);
  });
  test('forward needs a numeric authority_id', () => {
    expect(v.forwardSchema.safeParse({}).success).toBe(false);
    expect(v.forwardSchema.safeParse({ authority_id: '2' }).data.authority_id).toBe(2);
  });
});

describe('queries', () => {
  test('include_spam becomes a boolean; bad status is rejected', () => {
    expect(v.listQuerySchema.safeParse({ include_spam: 'true' }).data.include_spam).toBe(true);
    expect(v.listQuerySchema.safeParse({ status: 'done' }).success).toBe(false);
    expect(v.listQuerySchema.safeParse({ status: 'IN_PROGRESS' }).data.status).toBe('in_progress');
  });
});