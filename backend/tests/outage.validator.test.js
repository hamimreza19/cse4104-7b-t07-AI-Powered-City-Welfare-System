const v = require('../src/validators/outage.validator');

const base = {
  authority_id: '1',
  area_id: '2',
  start_time: '2026-12-06T22:00:00+06:00',
  duration_minutes: '120',
  source: 'WZPDCL notice 41',
};

describe('outage validators', () => {
  test('date filter covers the whole Bangladesh day', () => {
    const { from, to } = v.listQuerySchema.parse({ date: '2026-12-05' }).date;
    expect(from.toISOString()).toBe('2026-12-04T18:00:00.000Z');
    expect(to.toISOString()).toBe('2026-12-05T17:59:59.999Z');
  });

  test.each(['2026-02-30', '2026-13-01', 'tomorrow', '05-12-2026'])('bad date %s', (date) => {
    expect(v.listQuerySchema.safeParse({ date }).success).toBe(false);
  });

  test('notice accepts a valid body and turns numbers from text', () => {
    const d = v.noticeSchema.parse(base);
    expect(d.authority_id).toBe(1);
    expect(d.duration_minutes).toBe(120);
    expect(d.start_time).toBeInstanceOf(Date);
  });

  test.each([
    ['zero duration', { duration_minutes: 0 }],
    ['over 24 hours', { duration_minutes: 2000 }],
    ['null start', { start_time: null }],
    ['bad start', { start_time: 'soon' }],
    ['short source', { source: 'ab' }],
  ])('notice rejects %s', (_n, patch) => {
    expect(v.noticeSchema.safeParse({ ...base, ...patch }).success).toBe(false);
  });

  test('blank reason is allowed', () => {
    expect(v.noticeSchema.parse({ ...base, reason: '' }).reason).toBeUndefined();
  });

  test('cancel needs a reason', () => {
    expect(v.cancelSchema.safeParse({}).success).toBe(false);
    expect(v.cancelSchema.safeParse({ reason: 'Work postponed' }).success).toBe(true);
  });

  test('extract needs enough text', () => {
    expect(v.extractSchema.safeParse({ notice_text: 'short' }).success).toBe(false);
  });

  describe('observation', () => {
    test('area only is fine and observed_at defaults to now', () => {
      const d = v.createObservationSchema.parse({ area_id: 1 });
      expect(d.observed_at).toBeInstanceOf(Date);
    });

    test('lat without lng is rejected', () => {
      expect(v.createObservationSchema.safeParse({ area_id: 1, lat: 22.8 }).success).toBe(false);
    });

    test('lat and lng together, blank description', () => {
      const d = v.createObservationSchema.parse({ area_id: 1, lat: '22.8', lng: '89.5', description: '' });
      expect(d.lat).toBe(22.8);
      expect(d.description).toBeUndefined();
    });

    test('future time is rejected', () => {
      expect(
        v.createObservationSchema.safeParse({ area_id: 1, observed_at: '2999-01-01T00:00:00Z' }).success
      ).toBe(false);
    });
  });
});