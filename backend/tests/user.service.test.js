process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => ({
  user: { findUnique: jest.fn(), update: jest.fn() },
  waterloggingReport: { findMany: jest.fn(), count: jest.fn() },
  outageObservation: { findMany: jest.fn(), count: jest.fn() },
  cityReport: { findMany: jest.fn(), count: jest.fn() },
  lostFoundItem: { findMany: jest.fn(), count: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const service = require('../src/services/user.service');

const dbUser = {
  id: 4, fullName: 'Hamim Reza', email: 'hamim@email.com', phone: '01711111111',
  role: 'citizen', preferredLanguage: 'bn', createdAt: new Date('2026-01-01'),
};

beforeEach(() => {
  jest.resetAllMocks();
  for (const m of ['waterloggingReport', 'outageObservation', 'cityReport', 'lostFoundItem']) {
    prisma[m].findMany.mockResolvedValue([]);
    prisma[m].count.mockResolvedValue(0);
  }
});

describe('profile', () => {
  test('getProfile returns snake_case fields including the owner phone', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser);
    const p = await service.getProfile(4);
    expect(p).toEqual({
      id: 4, full_name: 'Hamim Reza', email: 'hamim@email.com', role: 'citizen',
      language: 'bn', created_at: dbUser.createdAt, phone: '01711111111',
    });
    expect(prisma.user.findUnique.mock.calls[0][0].select.passwordHash).toBeUndefined();
  });

  test('getProfile is 404 when the account does not exist', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(service.getProfile(99)).rejects.toMatchObject({ statusCode: 404 });
  });

  test('updateProfile maps only the allowed fields to database columns', async () => {
    prisma.user.update.mockResolvedValue(dbUser);
    await service.updateProfile(4, { full_name: 'New Name', language: 'en', role: 'administrator', is_active: false });
    expect(prisma.user.update.mock.calls[0][0].where).toEqual({ id: 4 });
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({ fullName: 'New Name', preferredLanguage: 'en' });
  });

  test('updateProfile removes the phone when an empty string is sent', async () => {
    prisma.user.update.mockResolvedValue({ ...dbUser, phone: null });
    await service.updateProfile(4, { phone: '' });
    expect(prisma.user.update.mock.calls[0][0].data).toEqual({ phone: null });
  });
});

describe('my submissions', () => {
  const rows = () => {
    prisma.waterloggingReport.findMany.mockResolvedValue([
      { id: 1, description: 'Water on the road', status: 'pending', areaId: 2, createdAt: new Date('2026-03-01') },
    ]);
    prisma.waterloggingReport.count.mockResolvedValue(1);
    prisma.lostFoundItem.findMany.mockResolvedValue([
      { id: 5, itemType: 'lost', itemName: 'Black wallet', status: 'active', areaId: 3, createdAt: new Date('2026-03-02') },
    ]);
    prisma.lostFoundItem.count.mockResolvedValue(1);
    prisma.cityReport.findMany.mockResolvedValue([
      { id: 8, description: 'Big pothole', status: 'submitted', areaId: 1, createdAt: new Date('2026-03-03') },
    ]);
    prisma.cityReport.count.mockResolvedValue(1);
    prisma.outageObservation.findMany.mockResolvedValue([
      { id: 9, description: null, areaId: 1, createdAt: new Date('2026-03-04') },
    ]);
    prisma.outageObservation.count.mockResolvedValue(1);
  };

  test('merges all modules, newest first, with the total', async () => {
    rows();
    const r = await service.listSubmissions(4, { skip: 0, limit: 10 });
    expect(r.total).toBe(4);
    expect(r.items.map((i) => i.type)).toEqual(['outage', 'city_report', 'item', 'waterlogging']);
    expect(r.items[0]).toMatchObject({ status: 'unconfirmed', title: 'Power outage observation' });
    expect(r.items[2].title).toBe('Lost: Black wallet');
  });

  test('cuts the requested page after merging', async () => {
    rows();
    const r = await service.listSubmissions(4, { skip: 3, limit: 3 });
    expect(r.items).toHaveLength(1);
    expect(r.items[0].type).toBe('waterlogging');
    expect(r.total).toBe(4);
  });

  test('every query is limited to the logged-in user', async () => {
    await service.listSubmissions(4, { skip: 0, limit: 10 });
    for (const m of ['waterloggingReport', 'outageObservation', 'cityReport', 'lostFoundItem']) {
      expect(prisma[m].findMany.mock.calls[0][0].where.userId).toBe(4);
      expect(prisma[m].count.mock.calls[0][0].where.userId).toBe(4);
    }
  });

  test('a type filter queries only that module', async () => {
    await service.listSubmissions(4, { type: 'item', skip: 0, limit: 10 });
    expect(prisma.lostFoundItem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.cityReport.findMany).not.toHaveBeenCalled();
    expect(prisma.waterloggingReport.findMany).not.toHaveBeenCalled();
  });

  test('a status filter skips modules that do not use that status', async () => {
    await service.listSubmissions(4, { status: 'pending', skip: 0, limit: 10 });
    expect(prisma.waterloggingReport.findMany.mock.calls[0][0].where.status).toBe('pending');
    expect(prisma.cityReport.findMany).not.toHaveBeenCalled();
    expect(prisma.lostFoundItem.findMany).not.toHaveBeenCalled();
    expect(prisma.outageObservation.findMany).not.toHaveBeenCalled();
  });

  test('400 when the status does not belong to the chosen type', async () => {
    await expect(service.listSubmissions(4, { type: 'item', status: 'pending', skip: 0, limit: 10 }))
      .rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
  });
});