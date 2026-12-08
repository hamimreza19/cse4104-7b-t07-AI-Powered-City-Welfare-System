jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../src/config/env', () => ({ aiServiceUrl: '', aiServiceKey: '' }));
jest.mock('../src/config/prisma', () => ({
  authority: { findUnique: jest.fn() },
  area: { findUnique: jest.fn(), findMany: jest.fn() },
  areaSubscription: { findMany: jest.fn() },
  notification: { createMany: jest.fn() },
  moderationLog: { create: jest.fn() },
  outageNotice: {
    findUnique: jest.fn(), findMany: jest.fn(), count: jest.fn(),
    create: jest.fn(), updateMany: jest.fn(),
  },
  outageObservation: { findMany: jest.fn(), count: jest.fn(), create: jest.fn() },
  $transaction: jest.fn(),
}));

const axios = require('axios');
const env = require('../src/config/env');
const prisma = require('../src/config/prisma');
const service = require('../src/services/outage.service');

const admin = { id: 1, role: 'administrator' };

const notice = (over = {}) => ({
  id: 5, authorityId: 1, areaId: 2, createdById: 1,
  startTime: new Date('2026-12-06T16:00:00Z'), durationMinutes: 120, reason: 'Maintenance',
  source: 'WZPDCL notice 41', isCancelled: false, publishedAt: null, restoredAt: null,
  createdAt: new Date(), authority: { name: 'WZPDCL', type: 'electricity' },
  area: { nameEn: 'Boyra', nameBn: 'বয়রা' }, ...over,
});

beforeEach(() => {
  jest.resetAllMocks();
  env.aiServiceUrl = '';
  prisma.$transaction.mockImplementation((arg) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg)));
  prisma.moderationLog.create.mockResolvedValue({});
});

describe('create / update', () => {
  const input = {
    authority_id: 1, area_id: 2, start_time: new Date(), duration_minutes: 60,
    reason: 'x', source: 'WZPDCL notice 41',
  };

  test('404 for an unknown authority', async () => {
    prisma.authority.findUnique.mockResolvedValue(null);
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    await expect(service.create(admin, input)).rejects.toMatchObject({ code: 'AUTHORITY_NOT_FOUND' });
  });

  test('400 when the authority is not an electricity authority', async () => {
    prisma.authority.findUnique.mockResolvedValue({ id: 1, type: 'city_corporation' });
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    await expect(service.create(admin, input)).rejects.toMatchObject({ statusCode: 400, code: 'INVALID_AUTHORITY' });
  });

  test('creates a draft and logs it', async () => {
    prisma.authority.findUnique.mockResolvedValue({ id: 1, type: 'electricity' });
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    prisma.outageNotice.create.mockResolvedValue({ id: 5 });
    prisma.outageNotice.findUnique.mockResolvedValue(notice());
    const r = await service.create(admin, input);
    expect(r.status).toBe('draft');
    expect(r.kind).toBe('official');
    expect(prisma.outageNotice.create.mock.calls[0][0].data.createdById).toBe(1);
    expect(prisma.moderationLog.create.mock.calls[0][0].data.action).toBe('create_outage');
  });

  test('409 when editing a notice that is not a draft', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice({ publishedAt: new Date() }));
    prisma.authority.findUnique.mockResolvedValue({ id: 1, type: 'electricity' });
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.update(5, admin, input)).rejects.toMatchObject({ code: 'NOT_EDITABLE' });
  });
});

describe('publish', () => {
  test('404 for a missing notice', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(null);
    await expect(service.publish(5, admin)).rejects.toMatchObject({ statusCode: 404 });
  });

  test('409 when already published (nobody is alerted twice)', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice({ publishedAt: new Date() }));
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.publish(5, admin)).rejects.toMatchObject({ code: 'NOT_PUBLISHABLE' });
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  test('alerts every subscriber of the area', async () => {
    prisma.outageNotice.findUnique
      .mockResolvedValueOnce(notice())
      .mockResolvedValueOnce(notice({ publishedAt: new Date() }));
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 1 });
    prisma.areaSubscription.findMany.mockResolvedValue([{ userId: 7 }, { userId: 8 }]);
    prisma.notification.createMany.mockResolvedValue({ count: 2 });
    const r = await service.publish(5, admin);
    expect(prisma.areaSubscription.findMany.mock.calls[0][0].where).toEqual({ areaId: 2, topic: 'outage' });
    const rows = prisma.notification.createMany.mock.calls[0][0].data;
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ userId: 7, type: 'outage_alert', relatedType: 'outage_notice', relatedId: 5 });
    expect(rows[0].message).toMatch(/120 minute/);
    expect(r.alerts_sent).toBe(2);
    expect(r.item.status).toBe('published');
  });

  test('no subscribers: zero alerts, no insert', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice());
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 1 });
    prisma.areaSubscription.findMany.mockResolvedValue([]);
    const r = await service.publish(5, admin);
    expect(r.alerts_sent).toBe(0);
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });
});

describe('cancel and restore', () => {
  test('cancelling a draft alerts nobody', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice());
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 1 });
    const r = await service.cancel(5, admin, 'Work postponed');
    expect(r.alerts_sent).toBe(0);
    expect(prisma.areaSubscription.findMany).not.toHaveBeenCalled();
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ action: 'cancel_outage', note: 'Work postponed' });
  });

  test('cancelling a published notice alerts subscribers with the reason', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice({ publishedAt: new Date() }));
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 1 });
    prisma.areaSubscription.findMany.mockResolvedValue([{ userId: 7 }]);
    const r = await service.cancel(5, admin, 'Work postponed');
    expect(r.alerts_sent).toBe(1);
    expect(prisma.notification.createMany.mock.calls[0][0].data[0].message).toMatch(/Work postponed/);
  });

  test('409 when already cancelled', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice({ isCancelled: true }));
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.cancel(5, admin, 'again')).rejects.toMatchObject({ code: 'NOT_CANCELLABLE' });
  });

  test('restore alerts subscribers; 409 when not restorable', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice({ publishedAt: new Date() }));
    prisma.outageNotice.updateMany.mockResolvedValue({ count: 1 });
    prisma.areaSubscription.findMany.mockResolvedValue([{ userId: 7 }]);
    expect((await service.restore(5, admin)).alerts_sent).toBe(1);

    prisma.outageNotice.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.restore(5, admin)).rejects.toMatchObject({ code: 'NOT_RESTORABLE' });
  });
});

describe('public search', () => {
  test('drafts are excluded and a date becomes a time range', async () => {
    prisma.outageNotice.findMany.mockResolvedValue([notice({ publishedAt: new Date() })]);
    prisma.outageNotice.count.mockResolvedValue(1);
    const date = { from: new Date('2026-12-04T18:00:00Z'), to: new Date('2026-12-05T17:59:59Z') };
    const r = await service.listPublic({ area_id: 2, date, skip: 0, limit: 10 });
    const args = prisma.outageNotice.findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ publishedAt: { not: null }, areaId: 2, startTime: { gte: date.from, lte: date.to } });
    expect(args.orderBy).toEqual({ startTime: 'asc' });
    expect(r.items[0]).toMatchObject({ kind: 'official', status: 'published' });
    expect(r.items[0].end_time).toEqual(new Date('2026-12-06T18:00:00Z'));
  });

  test('a draft is 404 for the public', async () => {
    prisma.outageNotice.findUnique.mockResolvedValue(notice());
    await expect(service.getPublic(5)).rejects.toMatchObject({ statusCode: 404 });
  });

  test('manage list filters by status', async () => {
    prisma.outageNotice.findMany.mockResolvedValue([]);
    prisma.outageNotice.count.mockResolvedValue(0);
    await service.listManage({ status: 'draft', skip: 0, limit: 10 });
    expect(prisma.outageNotice.findMany.mock.calls[0][0].where).toEqual({ publishedAt: null, isCancelled: false });
  });
});

describe('observations', () => {
  test('404 for an unknown area', async () => {
    prisma.area.findUnique.mockResolvedValue(null);
    await expect(service.createObservation(4, { area_id: 99, observed_at: new Date() })).rejects.toMatchObject({ code: 'AREA_NOT_FOUND' });
  });

  test('is saved for the user and shown as unconfirmed with rounded coordinates', async () => {
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    prisma.outageObservation.create.mockResolvedValue({
      id: 1, areaId: 2, userId: 4, latitude: '22.826487', longitude: '89.549123',
      description: 'Dark', observedAt: new Date(), area: { nameEn: 'Boyra', nameBn: 'বয়রা' },
    });
    const r = await service.createObservation(4, { area_id: 2, lat: 22.826487, lng: 89.549123, observed_at: new Date() });
    expect(prisma.outageObservation.create.mock.calls[0][0].data.userId).toBe(4);
    expect(r).toMatchObject({ kind: 'observation', verification: 'unconfirmed', latitude: 22.826, longitude: 89.549 });
    expect(JSON.stringify(r)).not.toMatch(/userId|user_id/);
  });

  test('a cluster needs three different people', async () => {
    const now = new Date();
    const row = (userId, areaId = 2) => ({ areaId, userId, observedAt: now, area: { nameEn: 'Boyra', nameBn: 'ব' } });
    prisma.outageObservation.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([row(1), row(1), row(1), row(2, 3)]); // one person sending 3 times
    prisma.outageObservation.count.mockResolvedValue(0);
    let r = await service.listObservations({ skip: 0, limit: 10 });
    const area2 = r.clusters.find((c) => c.area_id === 2);
    expect(area2).toMatchObject({ count: 3, distinct_reporters: 1, probable_outage: false });

    prisma.outageObservation.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([row(1), row(2), row(3)]);
    r = await service.listObservations({ skip: 0, limit: 10 });
    expect(r.clusters[0]).toMatchObject({ distinct_reporters: 3, probable_outage: true });
  });
});

describe('patterns', () => {
  test('counts by weekday and hour in Bangladesh time', async () => {
    // 2026-12-06 is a Sunday. 16:00 UTC = 22:00 in Bangladesh.
    prisma.outageNotice.findMany.mockResolvedValue([
      { startTime: new Date('2026-12-06T16:00:00Z'), durationMinutes: 60 },
      { startTime: new Date('2026-12-13T16:00:00Z'), durationMinutes: 120 },
    ]);
    prisma.outageObservation.findMany.mockResolvedValue([{ observedAt: new Date('2026-12-06T16:30:00Z') }]);
    const r = await service.patterns({});
    expect(r).toMatchObject({
      suggestion: true, most_common_weekday: 'Sunday', most_common_hour: 22,
      average_duration_minutes: 90, enough_data: false,
    });
    expect(r.disclaimer).toMatch(/not an outage schedule/);
  });

  test('empty history', async () => {
    prisma.outageNotice.findMany.mockResolvedValue([]);
    prisma.outageObservation.findMany.mockResolvedValue([]);
    expect(await service.patterns({ area_id: 2 })).toMatchObject({ most_common_weekday: null, most_common_hour: null, average_duration_minutes: null });
  });
});

describe('extractFromText', () => {
  test('503 when the AI service is not configured', async () => {
    await expect(service.extractFromText('x'.repeat(30))).rejects.toMatchObject({ statusCode: 503, code: 'AI_UNAVAILABLE' });
  });

  test('503 when the AI service fails', async () => {
    env.aiServiceUrl = 'http://ai.test';
    jest.spyOn(console, 'error').mockImplementation(() => {});
    axios.post.mockRejectedValue(new Error('timeout'));
    await expect(service.extractFromText('x'.repeat(30))).rejects.toMatchObject({ code: 'AI_UNAVAILABLE' });
  });

  test('returns a suggestion only and nothing is saved', async () => {
    env.aiServiceUrl = 'http://ai.test';
    axios.post.mockResolvedValue({ data: { area: 'Boyra', date: '2026-12-06', start: '22:00', duration: 120, reason: 'Repair' } });
    prisma.area.findMany.mockResolvedValue([{ id: 2, nameEn: 'Boyra', nameBn: 'বয়রা' }]);
    const r = await service.extractFromText('Planned maintenance in Boyra on 6 December');
    expect(r.area_id).toBe(2);
    expect(r.note).toMatch(/suggestion/i);
    expect(prisma.outageNotice.create).not.toHaveBeenCalled();
  });
});