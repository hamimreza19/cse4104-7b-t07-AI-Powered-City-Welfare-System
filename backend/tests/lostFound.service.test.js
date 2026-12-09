process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => ({
  area: { findMany: jest.fn(), findUnique: jest.fn() },
  lostFoundItem: { create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
  lostFoundMatch: { findMany: jest.fn() },
}));
jest.mock('../src/services/matching.service');

const prisma = require('../src/config/prisma');
const matching = require('../src/services/matching.service');
const service = require('../src/services/lostFound.service');

beforeEach(() => {
  jest.resetAllMocks();
  matching.runForItemId.mockResolvedValue([]);
});

const row = (o = {}) => ({
  id: 1, userId: 9, areaId: 2, itemType: 'lost', itemName: 'Black wallet', category: 'wallet_bag',
  description: 'Black leather wallet', photoUrl: '/uploads/a.jpg', eventDate: new Date('2026-12-01'),
  latitude: '22.810000', longitude: '89.550000', status: 'active', verificationQuestion: null,
  gdNumber: 'GD-77', gdPoliceStation: 'Sonadanga', gdDate: new Date('2026-12-02'), createdAt: new Date('2026-12-02'),
  area: { id: 2, nameEn: 'Boyra', nameBn: null }, user: { id: 9, fullName: 'Rahim' }, ...o,
});
const body = { item_type: 'lost', item_name: 'Black wallet', category: 'wallet_bag', description: 'Black leather wallet', date: '2026-12-01' };
const owner = { id: 9, role: 'citizen' };
const other = { id: 5, role: 'citizen' };
const mod = { id: 2, role: 'moderator' };

describe('createItem', () => {
  test('400 without a photo; nothing is saved', async () => {
    await expect(service.createItem(9, body, [])).rejects.toMatchObject({ statusCode: 400, code: 'PHOTO_REQUIRED' });
    expect(prisma.lostFoundItem.create).not.toHaveBeenCalled();
  });
  test('saves an active item, stores GD details, and returns the owner view', async () => {
    prisma.lostFoundItem.create.mockResolvedValue(row());
    const r = await service.createItem(9, { ...body, gd_number: 'GD-77', gd_date: '2026-12-02' }, ['/uploads/a.jpg']);
    const d = prisma.lostFoundItem.create.mock.calls[0][0].data;
    expect(d).toMatchObject({ userId: 9, itemType: 'lost', status: 'active', photoUrl: '/uploads/a.jpg', gdNumber: 'GD-77' });
    expect(d.eventDate.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(r).toMatchObject({ is_owner: true, gd_number: 'GD-77', event_date: '2026-12-01' });
  });
  test('404 for an unknown area; the nearest area is used when only a pin is given', async () => {
    prisma.area.findUnique.mockResolvedValue(null);
    await expect(service.createItem(9, { ...body, area_id: 99 }, ['/u.jpg'])).rejects.toMatchObject({ statusCode: 404 });
    prisma.area.findMany.mockResolvedValue([{ id: 7, latitude: '22.811', longitude: '89.551' }]);
    prisma.lostFoundItem.create.mockResolvedValue(row());
    await service.createItem(9, { ...body, lat: 22.81, lng: 89.55 }, ['/u.jpg']);
    expect(prisma.lostFoundItem.create.mock.calls[0][0].data.areaId).toBe(7);
  });
  test('matching is started after saving, and a matching crash does not affect the post', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    prisma.lostFoundItem.create.mockResolvedValue(row());
    matching.runForItemId.mockRejectedValue(new Error('boom'));
    const r = await service.createItem(9, body, ['/u.jpg']);
    expect(r.id).toBe(1);
    await new Promise((res) => setImmediate(res));
    expect(matching.runForItemId).toHaveBeenCalledWith(1);
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('listItems (public)', () => {
  test('lists only active posts, filters, searches and paginates, with no private data', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([row()]);
    prisma.lostFoundItem.count.mockResolvedValue(25);
    const r = await service.listItems({ q: 'wallet', type: 'lost', category: 'wallet_bag', area_id: 2, from: '2026-12-01', to: '2026-12-31', page: '2', limit: '10' });
    const q = prisma.lostFoundItem.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ status: 'active', itemType: 'lost', category: 'wallet_bag', areaId: 2 });
    expect(q.where.OR[0].itemName).toEqual({ contains: 'wallet', mode: 'insensitive' });
    expect(q.where.eventDate.gte.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(q.skip).toBe(10);
    expect(r.pagination).toEqual({ page: 2, limit: 10, total: 25, totalPages: 3 });
    const text = JSON.stringify(r.data);
    expect(text).not.toMatch(/GD-77|Sonadanga|gd_|userId|user_id|Rahim|phone/);
  });
});

describe('getItem', () => {
  test('visitors get the public view; the owner also gets GD details and suggested matches', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundMatch.findMany.mockResolvedValue([
      { lostItemId: 1, foundItemId: 2, similarityScore: '0.812', foundItem: row({ id: 2, userId: 3, itemType: 'found', status: 'active' }), lostItem: row() },
    ]);
    const pub = await service.getItem(null, 1);
    expect(pub).not.toHaveProperty('gd_number');
    expect(pub).not.toHaveProperty('suggested_matches');
    const asOther = await service.getItem(other, 1);
    expect(asOther).not.toHaveProperty('gd_number');

    const mine = await service.getItem(owner, 1);
    expect(mine).toMatchObject({ is_owner: true, gd_number: 'GD-77', gd_police_station: 'Sonadanga' });
    expect(mine.suggested_matches[0]).toMatchObject({ label: 'Suggested match', score: 0.812 });
    expect(mine.suggested_matches[0].item).not.toHaveProperty('gd_number');
  });
  test('a moderator sees GD details and who posted; a removed post is 404 for everyone else', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row({ status: 'removed' }));
    await expect(service.getItem(null, 1)).rejects.toMatchObject({ statusCode: 404 });
    await expect(service.getItem(owner, 1)).rejects.toMatchObject({ statusCode: 404 });
    const m = await service.getItem(mod, 1);
    expect(m).toMatchObject({ gd_number: 'GD-77', posted_by: { id: 9, full_name: 'Rahim' } });
  });
  test('the verification question is public for found items; 404 for a missing post', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row({ itemType: 'found', verificationQuestion: 'What colour is the card?' }));
    expect((await service.getItem(null, 1)).verification_question).toBe('What colour is the card?');
    prisma.lostFoundItem.findUnique.mockResolvedValue(null);
    await expect(service.getItem(null, 9)).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('updateItem, closeItem, deleteItem', () => {
  test('only the owner can change a post (403 for others)', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    await expect(service.updateItem(other, 1, { item_name: 'x' })).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.closeItem(other, 1)).rejects.toMatchObject({ statusCode: 403 });
    await expect(service.deleteItem(other, 1)).rejects.toMatchObject({ statusCode: 403 });
    expect(prisma.lostFoundItem.update).not.toHaveBeenCalled();
  });
  test('update changes only the given fields and can replace the photo', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundItem.update.mockResolvedValue(row({ itemName: 'Brown wallet' }));
    await service.updateItem(owner, 1, { item_name: 'Brown wallet', lat: 22.9, lng: 89.6, date: '2026-12-03' }, ['/uploads/new.jpg']);
    const d = prisma.lostFoundItem.update.mock.calls[0][0].data;
    expect(d).toEqual({ itemName: 'Brown wallet', latitude: 22.9, longitude: 89.6, eventDate: new Date('2026-12-03T00:00:00Z'), photoUrl: '/uploads/new.jpg' });
  });
  test('update rejects an empty change, a closed post, and GD details on a found item', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    await expect(service.updateItem(owner, 1, {})).rejects.toMatchObject({ statusCode: 400 });
    prisma.lostFoundItem.findUnique.mockResolvedValue(row({ status: 'returned' }));
    await expect(service.updateItem(owner, 1, { item_name: 'x' })).rejects.toMatchObject({ statusCode: 409 });
    prisma.lostFoundItem.findUnique.mockResolvedValue(row({ itemType: 'found' }));
    await expect(service.updateItem(owner, 1, { gd_number: 'GD-1' })).rejects.toMatchObject({ statusCode: 400 });
  });
  test('close sets "returned"; closing twice is 409', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundItem.update.mockResolvedValue(row({ status: 'returned' }));
    expect((await service.closeItem(owner, 1)).status).toBe('returned');
    expect(prisma.lostFoundItem.update.mock.calls[0][0].data).toEqual({ status: 'returned' });
    prisma.lostFoundItem.findUnique.mockResolvedValue(row({ status: 'returned' }));
    await expect(service.closeItem(owner, 1)).rejects.toMatchObject({ statusCode: 409 });
  });
  test('delete keeps the row but sets "removed"', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundItem.update.mockResolvedValue(row());
    await service.deleteItem(owner, 1);
    expect(prisma.lostFoundItem.update.mock.calls[0][0].data).toEqual({ status: 'removed' });
  });
});

describe('listMatches', () => {
  test('owner only; inactive items are not suggested', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    await expect(service.listMatches(other, 1)).rejects.toMatchObject({ statusCode: 403 });
    prisma.lostFoundMatch.findMany.mockResolvedValue([
      { lostItemId: 1, foundItemId: 2, similarityScore: '0.7', foundItem: row({ id: 2, status: 'returned' }), lostItem: row() },
      { lostItemId: 1, foundItemId: 3, similarityScore: '0.5', foundItem: row({ id: 3, userId: 3 }), lostItem: row() },
    ]);
    const r = await service.listMatches(owner, 1);
    expect(r).toHaveLength(1);
    expect(r[0].item.id).toBe(3);
    expect(r[0].note).toMatch(/confirm ownership/);
  });
});