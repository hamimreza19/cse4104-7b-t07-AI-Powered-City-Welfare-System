process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => ({
  lostFoundItem: { findMany: jest.fn(), findUnique: jest.fn() },
  lostFoundMatch: { findMany: jest.fn(), createMany: jest.fn() },
  notification: { createMany: jest.fn() },
}));

const prisma = require('../src/config/prisma');
const m = require('../src/services/matching.service');

beforeEach(() => jest.resetAllMocks());

const item = (o = {}) => ({
  id: 1, userId: 1, areaId: 2, itemType: 'lost', itemName: 'Black leather wallet', category: 'wallet_bag',
  description: 'Black leather wallet with a blue bKash card and two keys', eventDate: new Date('2026-12-01'),
  latitude: '22.8100', longitude: '89.5500', status: 'active', ...o,
});

describe('text helpers', () => {
  test('tokenize drops stop words, short words and plurals; works for Bangla', () => {
    expect(m.tokenize('The Black WALLETS and keys of mine')).toEqual(expect.arrayContaining(['black', 'wallet', 'key', 'mine']));
    expect(m.tokenize('The Black WALLETS and keys')).not.toContain('the');
    expect(m.tokenize('কালো ব্যাগ হারিয়েছে')).toEqual(['কালো', 'ব্যাগ', 'হারিয়েছে']);
  });
  test('cosine is 1 for the same text, 0 for unrelated text', () => {
    const a = m.vector(item());
    expect(m.cosine(a, m.vector(item()))).toBeCloseTo(1, 5);
    expect(m.cosine(a, m.vector(item({ itemName: 'Samsung phone', description: 'Cracked screen charger' })))).toBe(0);
  });
});

describe('scorePair', () => {
  test('a similar item near the same place and date scores high', () => {
    const found = item({ id: 2, userId: 2, itemType: 'found', itemName: 'Wallet black leather', description: 'Found a black wallet with keys and a blue card', eventDate: new Date('2026-12-02') });
    const r = m.scorePair(item(), found);
    expect(r.score).toBeGreaterThan(0.6);
    expect(r.score).toBeLessThanOrEqual(1);
  });
  test('the same category and date alone is not enough', () => {
    const other = item({ id: 3, userId: 3, itemType: 'found', itemName: 'Red purse', description: 'Small purse with coins', eventDate: new Date('2026-12-01') });
    const r = m.scorePair(item(), other);
    expect(r.text).toBeLessThan(m.MIN_TEXT);
  });
  test('farther dates and places lower the score', () => {
    const near = item({ id: 2, userId: 2, itemType: 'found' });
    const far = item({ id: 2, userId: 2, itemType: 'found', eventDate: new Date('2027-01-20'), latitude: '22.95', longitude: '89.70' });
    expect(m.scorePair(item(), far).score).toBeLessThan(m.scorePair(item(), near).score);
  });
  test('missing coordinates give a neutral place score instead of a crash', () => {
    const nocoords = item({ id: 2, userId: 2, itemType: 'found', latitude: null, longitude: null, areaId: null });
    expect(m.scorePair(item(), nocoords).score).toBeGreaterThan(0);
  });
});

describe('findMatchesFor', () => {
  const found = item({ id: 2, userId: 2, itemType: 'found', itemName: 'Black wallet', description: 'Black leather wallet found with keys and blue card' });
  const unrelated = item({ id: 3, userId: 3, itemType: 'found', itemName: 'Umbrella', description: 'Red folding umbrella with wooden handle' });

  test('queries only the opposite kind, same category, active, other people, near in time', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([]);
    await m.findMatchesFor(item());
    const w = prisma.lostFoundItem.findMany.mock.calls[0][0].where;
    expect(w).toMatchObject({ itemType: 'found', status: 'active', category: 'wallet_bag', userId: { not: 1 } });
    expect(w.eventDate.gte).toBeInstanceOf(Date);
  });

  test('saves good matches in lost/found order and tells both owners (suggested)', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([found, unrelated]);
    prisma.lostFoundMatch.findMany.mockResolvedValue([]);
    const r = await m.findMatchesFor(item());
    expect(r).toHaveLength(1);
    const rows = prisma.lostFoundMatch.createMany.mock.calls[0][0];
    expect(rows.skipDuplicates).toBe(true);
    expect(rows.data[0]).toMatchObject({ lostItemId: 1, foundItemId: 2 });
    expect(rows.data[0].similarityScore).toBeGreaterThanOrEqual(m.THRESHOLD);
    const notes = prisma.notification.createMany.mock.calls[0][0].data;
    expect(notes.map((n) => n.userId).sort()).toEqual([1, 2]);
    expect(notes[0]).toMatchObject({ type: 'match' });
    expect(notes[0].title).toMatch(/suggested/i);
  });

  test('when a found item is posted, the lost item stays on the lost side', async () => {
    const newFound = item({ id: 9, userId: 9, itemType: 'found' });
    const lostItem = item({ id: 4, userId: 4, itemType: 'lost' });
    prisma.lostFoundItem.findMany.mockResolvedValue([lostItem]);
    prisma.lostFoundMatch.findMany.mockResolvedValue([]);
    await m.findMatchesFor(newFound);
    expect(prisma.lostFoundMatch.createMany.mock.calls[0][0].data[0]).toMatchObject({ lostItemId: 4, foundItemId: 9 });
  });

  test('a pair that already has a match is not saved or notified again', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([found]);
    prisma.lostFoundMatch.findMany.mockResolvedValue([{ lostItemId: 1, foundItemId: 2 }]);
    expect(await m.findMatchesFor(item())).toEqual([]);
    expect(prisma.lostFoundMatch.createMany).not.toHaveBeenCalled();
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
  });

  test('nothing is saved when no candidate is good enough', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([unrelated]);
    expect(await m.findMatchesFor(item())).toEqual([]);
    expect(prisma.lostFoundMatch.createMany).not.toHaveBeenCalled();
  });

  test('runForItemId ignores a missing or inactive item', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(null);
    expect(await m.runForItemId(1)).toEqual([]);
    prisma.lostFoundItem.findUnique.mockResolvedValue(item({ status: 'returned' }));
    expect(await m.runForItemId(1)).toEqual([]);
    expect(prisma.lostFoundItem.findMany).not.toHaveBeenCalled();
  });
});