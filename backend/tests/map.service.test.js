process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({
  waterloggingReport: { findMany: jest.fn() },
  cityReport: { findMany: jest.fn() },
  lostFoundItem: { findMany: jest.fn() },
}));
const prisma = require('../src/config/prisma');
const { getMap } = require('../src/services/map.service');

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  prisma.waterloggingReport.findMany.mockResolvedValue([]);
  prisma.cityReport.findMany.mockResolvedValue([]);
  prisma.lostFoundItem.findMany.mockResolvedValue([]);
});

test('all layers by default, one GeoJSON collection in [lng, lat] order, with counts', async () => {
  prisma.waterloggingReport.findMany.mockResolvedValue([{ id: 1, latitude: '22.81', longitude: '89.55', status: 'pending', description: 'Water', observedAt: new Date('2026-12-05') }]);
  prisma.cityReport.findMany.mockResolvedValue([{ id: 2, latitude: '22.80', longitude: '89.56', category: 'pothole', status: 'submitted', description: 'Hole', createdAt: new Date('2026-12-05') }]);
  prisma.lostFoundItem.findMany.mockResolvedValue([{ id: 3, latitude: '22.79', longitude: '89.57', itemType: 'found', itemName: 'Wallet', category: 'wallet_bag', eventDate: new Date('2026-12-01'), userId: 9 }]);
  const r = await getMap();
  expect(r.type).toBe('FeatureCollection');
  expect(r.counts).toEqual({ waterlogging: 1, city_reports: 1, lost_found: 1 });
  expect(r.features[0]).toMatchObject({ geometry: { coordinates: [89.55, 22.81] }, properties: { layer: 'waterlogging', label: 'Unverified citizen report' } });
  expect(JSON.stringify(r)).not.toMatch(/userId|user_id|"9"/);
});

test('hides archived, merged, rejected, spam, duplicate, resolved and closed records', async () => {
  await getMap();
  expect(prisma.waterloggingReport.findMany.mock.calls[0][0].where).toMatchObject({ isArchived: false, mergedIntoId: null, status: { in: ['pending', 'verified'] } });
  expect(prisma.cityReport.findMany.mock.calls[0][0].where).toMatchObject({ isSpam: false, duplicateOfId: null, status: { not: 'resolved' } });
  expect(prisma.lostFoundItem.findMany.mock.calls[0][0].where.status).toBe('active');
});

test('layers and bbox are applied; unrequested layers are not queried', async () => {
  await getMap({ layers: ['city_reports'], bbox: [89.4, 22.7, 89.7, 22.9] });
  expect(prisma.waterloggingReport.findMany).not.toHaveBeenCalled();
  expect(prisma.cityReport.findMany.mock.calls[0][0].where).toMatchObject({ longitude: { gte: 89.4, lte: 89.7 }, latitude: { gte: 22.7, lte: 22.9 } });
});

test('a failing layer is reported while the other layers still load', async () => {
  prisma.cityReport.findMany.mockRejectedValue(new Error('db'));
  prisma.waterloggingReport.findMany.mockResolvedValue([{ id: 1, latitude: '22.8', longitude: '89.5', status: 'verified', description: 'x', observedAt: new Date() }]);
  const r = await getMap();
  expect(r.failed_layers).toEqual(['city_reports']);
  expect(r.counts.waterlogging).toBe(1);
});