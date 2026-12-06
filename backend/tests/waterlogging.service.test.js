process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => {
  const m = {
    area: { findMany: jest.fn(), findUnique: jest.fn() },
    areaSubscription: { findMany: jest.fn() },
    notification: { createMany: jest.fn() },
    moderationLog: { create: jest.fn() },
    waterloggingReport: {
      create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn(),
    },
  };
  m.$transaction = jest.fn((fn) => fn(m));
  return m;
});

const prisma = require('../src/config/prisma');
const service = require('../src/services/waterlogging.service');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
});

const row = (o = {}) => ({
  id: 1, userId: 9, areaId: 2, latitude: '22.826000', longitude: '89.549000', description: 'Water',
  photoUrl: null, observedAt: new Date('2026-12-05'), status: 'pending', isArchived: false,
  mergedIntoId: null, createdAt: new Date('2026-12-05'), area: { id: 2, nameEn: 'Boyra', nameBn: null }, ...o,
});

describe('createReport', () => {
  const body = { description: 'Water on road', lat: 22.826, lng: 89.549, datetime: new Date() };

  test('saves as pending with the first photo, and never leaks the reporter', async () => {
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    prisma.waterloggingReport.create.mockResolvedValue(row({ photoUrl: '/uploads/a.jpg' }));
    const r = await service.createReport(9, { ...body, area_id: 2 }, ['/uploads/a.jpg', '/uploads/b.jpg']);
    const data = prisma.waterloggingReport.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ userId: 9, areaId: 2, status: 'pending', photoUrl: '/uploads/a.jpg' });
    expect(r.status).toBe('pending');
    expect(r.label).toBe('Unverified citizen report');
    expect(r.latitude).toBe(22.826);
    expect(JSON.stringify(r)).not.toMatch(/userId|user_id/);
  });

  test('404 when the chosen area does not exist', async () => {
    prisma.area.findUnique.mockResolvedValue(null);
    await expect(service.createReport(9, { ...body, area_id: 99 })).rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.waterloggingReport.create).not.toHaveBeenCalled();
  });

  test('picks the nearest area (within 15 km) when none is given', async () => {
    prisma.area.findMany.mockResolvedValue([
      { id: 1, latitude: '22.90', longitude: '89.60' },
      { id: 5, latitude: '22.827', longitude: '89.550' },
      { id: 7, latitude: null, longitude: null },
    ]);
    prisma.waterloggingReport.create.mockResolvedValue(row({ areaId: 5 }));
    await service.createReport(9, body);
    expect(prisma.waterloggingReport.create.mock.calls[0][0].data.areaId).toBe(5);
  });

  test('area stays null when every area is too far', async () => {
    prisma.area.findMany.mockResolvedValue([{ id: 1, latitude: '23.80', longitude: '90.40' }]);
    prisma.waterloggingReport.create.mockResolvedValue(row({ areaId: null, area: null }));
    await service.createReport(9, body);
    expect(prisma.waterloggingReport.create.mock.calls[0][0].data.areaId).toBeNull();
  });
});

describe('listReports', () => {
  test('hides rejected, merged and removed reports by default and paginates', async () => {
    prisma.waterloggingReport.findMany.mockResolvedValue([row()]);
    prisma.waterloggingReport.count.mockResolvedValue(25);
    const r = await service.listReports({ page: '2', limit: '10' });
    const q = prisma.waterloggingReport.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ isArchived: false, mergedIntoId: null, status: { in: ['pending', 'verified'] } });
    expect(q.skip).toBe(10);
    expect(r.pagination).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
  });

  test('filters by area, status and Bangladesh-time day range', async () => {
    prisma.waterloggingReport.findMany.mockResolvedValue([]);
    prisma.waterloggingReport.count.mockResolvedValue(0);
    await service.listReports({ area_id: 3, status: 'verified', from: '2026-12-01', to: '2026-12-31' });
    const w = prisma.waterloggingReport.findMany.mock.calls[0][0].where;
    expect(w.areaId).toBe(3);
    expect(w.status).toBe('verified');
    expect(w.observedAt.gte.toISOString()).toBe('2026-11-30T18:00:00.000Z');
    expect(w.observedAt.lte.toISOString()).toBe('2026-12-31T17:59:59.999Z');
  });
});

describe('mapMarkers', () => {
  test('returns GeoJSON with [lng, lat] and applies the bbox', async () => {
    prisma.waterloggingReport.findMany.mockResolvedValue([row({ status: 'verified' })]);
    const r = await service.mapMarkers({ bbox: [89.4, 22.7, 89.7, 22.9] });
    expect(r.type).toBe('FeatureCollection');
    expect(r.features[0].geometry.coordinates).toEqual([89.549, 22.826]);
    expect(r.features[0].properties.label).toBe('Verified by moderator');
    const w = prisma.waterloggingReport.findMany.mock.calls[0][0].where;
    expect(w.longitude).toEqual({ gte: 89.4, lte: 89.7 });
    expect(w.latitude).toEqual({ gte: 22.7, lte: 22.9 });
  });
});

describe('verifyReport', () => {
  test('verifies, writes the audit log and alerts area subscribers', async () => {
    prisma.waterloggingReport.findUnique.mockResolvedValue(row());
    prisma.waterloggingReport.update.mockResolvedValue(row({ status: 'verified' }));
    prisma.areaSubscription.findMany.mockResolvedValue([{ userId: 4 }, { userId: 5 }]);
    const r = await service.verifyReport(2, 1, { status: 'verified', note: 'Checked' });
    expect(r.status).toBe('verified');
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({
      actorId: 2, action: 'verify', targetType: 'waterlogging_report', targetId: 1, note: 'Checked',
    });
    const n = prisma.notification.createMany.mock.calls[0][0].data;
    expect(n).toHaveLength(2);
    expect(n[0]).toMatchObject({ userId: 4, type: 'flood_alert', relatedId: 1 });
  });

  test('rejecting logs "reject" and sends no alerts', async () => {
    prisma.waterloggingReport.findUnique.mockResolvedValue(row());
    prisma.waterloggingReport.update.mockResolvedValue(row({ status: 'rejected' }));
    await service.verifyReport(2, 1, { status: 'rejected' });
    expect(prisma.moderationLog.create.mock.calls[0][0].data.action).toBe('reject');
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  test('no second alert when it was already verified', async () => {
    prisma.waterloggingReport.findUnique.mockResolvedValue(row({ status: 'verified' }));
    prisma.waterloggingReport.update.mockResolvedValue(row({ status: 'verified' }));
    await service.verifyReport(2, 1, { status: 'verified' });
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  test('404 for a missing, archived or merged report', async () => {
    for (const found of [null, row({ isArchived: true }), row({ mergedIntoId: 4 })]) {
      prisma.waterloggingReport.findUnique.mockResolvedValue(found);
      await expect(service.verifyReport(2, 1, { status: 'verified' })).rejects.toMatchObject({ statusCode: 404 });
    }
    expect(prisma.waterloggingReport.update).not.toHaveBeenCalled();
  });
});

describe('mergeReport', () => {
  test('400 when merging a report into itself', async () => {
    await expect(service.mergeReport(2, 3, { target_id: 3 })).rejects.toMatchObject({ statusCode: 400 });
  });

  test('archives the duplicate, points it at the target and logs it', async () => {
    prisma.waterloggingReport.findUnique.mockResolvedValue(row());
    prisma.waterloggingReport.update.mockResolvedValue(row({ id: 3, mergedIntoId: 1, isArchived: true }));
    const r = await service.mergeReport(2, 3, { target_id: 1 });
    expect(prisma.waterloggingReport.update.mock.calls[0][0].data).toMatchObject({ mergedIntoId: 1, isArchived: true });
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ action: 'merge', targetId: 3 });
    expect(r.merged_into).toBe(1);
  });

  test('404 when the target does not exist', async () => {
    prisma.waterloggingReport.findUnique.mockResolvedValueOnce(row()).mockResolvedValueOnce(null);
    await expect(service.mergeReport(2, 3, { target_id: 99 })).rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.waterloggingReport.update).not.toHaveBeenCalled();
  });
});

describe('removeReport', () => {
  test('keeps the row but marks it rejected and archived, with an audit log', async () => {
    prisma.waterloggingReport.findUnique.mockResolvedValue(row());
    prisma.waterloggingReport.update.mockResolvedValue(row());
    await service.removeReport(2, 1, 'duplicate');
    expect(prisma.waterloggingReport.update.mock.calls[0][0].data).toMatchObject({ status: 'rejected', isArchived: true });
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ action: 'remove', note: 'duplicate' });
  });
});