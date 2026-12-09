process.env.JWT_SECRET = 'test-secret';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

jest.mock('../src/config/prisma', () => {
  const m = {
    user: { findUnique: jest.fn() },
    area: { findMany: jest.fn(), findUnique: jest.fn() },
    lostFoundItem: { create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    lostFoundMatch: { findMany: jest.fn(), createMany: jest.fn() },
    claim: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    listingReport: { create: jest.fn(), findFirst: jest.fn(), updateMany: jest.fn() },
    notification: { create: jest.fn(), createMany: jest.fn() },
    moderationLog: { create: jest.fn() },
    $queryRaw: jest.fn(),
  };
  m.$transaction = jest.fn((fn) => fn(m));
  return m;
});
jest.mock('../src/services/matching.service');

const request = require('supertest');
const prisma = require('../src/config/prisma');
const matching = require('../src/services/matching.service');
const { signToken } = require('../src/utils/token');
const app = require('../src/app');

const as = (role = 'citizen', id = 9) => {
  prisma.user.findUnique.mockResolvedValue({ id, fullName: 'Rahim', email: 'r@e.com', role, isActive: true });
  return { Authorization: `Bearer ${signToken({ id, role })}` };
};
const row = (o = {}) => ({
  id: 1, userId: 9, areaId: null, itemType: 'found', itemName: 'Black wallet', category: 'wallet_bag',
  description: 'Black leather wallet', photoUrl: '/uploads/a.jpg', eventDate: new Date('2026-12-01'),
  latitude: null, longitude: null, status: 'active', verificationQuestion: 'Card colour?',
  gdNumber: null, gdPoliceStation: null, gdDate: null, createdAt: new Date('2026-12-02'),
  area: null, user: { id: 9, fullName: 'Rahim', phone: '017', email: 'p@e.com' }, ...o,
});
const claimRow = (o = {}) => ({
  id: 3, itemId: 1, claimantId: 5, proofDescription: 'Has my initials', proofPhotoUrl: null, verificationAnswer: 'blue',
  status: 'pending', reviewedAt: null, createdAt: new Date('2026-12-05'),
  item: row(), claimant: { id: 5, fullName: 'Karim', phone: '018', email: 'c@e.com' }, ...o,
});
const form = (req, o = {}) => {
  const f = { item_type: 'found', item_name: 'Black wallet', category: 'wallet_bag', description: 'Black leather wallet with keys', date: '2026-12-01', ...o };
  Object.entries(f).forEach(([k, v]) => req.field(k, v));
  return req;
};

beforeEach(() => {
  jest.resetAllMocks();
  matching.runForItemId.mockResolvedValue([]);
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
});

describe('GET /items (public)', () => {
  test('needs no token and exposes no private data', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([row({ gdNumber: 'GD-1' })]);
    prisma.lostFoundItem.count.mockResolvedValue(1);
    const r = await request(app).get('/api/v1/items?type=found&q=wallet');
    expect(r.status).toBe(200);
    expect(r.body.pagination.total).toBe(1);
    expect(JSON.stringify(r.body)).not.toMatch(/GD-1|017|p@e\.com|Rahim/);
  });
  test('400 on a bad filter', async () => {
    expect((await request(app).get('/api/v1/items?category=spaceship')).status).toBe(400);
  });
});

describe('POST /items', () => {
  test('401 without a token, 403 for a moderator', async () => {
    expect((await request(app).post('/api/v1/items')).status).toBe(401);
    expect((await form(request(app).post('/api/v1/items').set(as('moderator')).attach('photo', PNG, 'a.png'))).status).toBe(403);
  });
  test('400 without a photo', async () => {
    const r = await form(request(app).post('/api/v1/items').set(as()).type('form'));
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('PHOTO_REQUIRED');
  });
  test('400 on invalid text fields', async () => {
    const r = await form(request(app).post('/api/v1/items').set(as()).attach('photo', PNG, 'a.png'), { category: 'spaceship' });
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('VALIDATION_ERROR');
  });
  test('201 with a photo and the form fields', async () => {
    prisma.lostFoundItem.create.mockResolvedValue(row());
    const r = await form(request(app).post('/api/v1/items').set(as()).attach('photo', PNG, 'a.png'));
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ id: 1, status: 'active', is_owner: true });
  });
});

describe('GET /items/:id', () => {
  test('works without a token; a bad id is 400; a missing item is 404', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    expect((await request(app).get('/api/v1/items/1')).status).toBe(200);
    expect((await request(app).get('/api/v1/items/abc')).status).toBe(400);
    prisma.lostFoundItem.findUnique.mockResolvedValue(null);
    expect((await request(app).get('/api/v1/items/9')).status).toBe(404);
  });
  test('a bad token is 401, not a silent public view', async () => {
    expect((await request(app).get('/api/v1/items/1').set('Authorization', 'Bearer nope')).status).toBe(401);
  });
});

describe('owner actions', () => {
  test('close: owner 200, stranger 403', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundItem.update.mockResolvedValue(row({ status: 'returned' }));
    const ok = await request(app).patch('/api/v1/items/1/close').set(as('citizen', 9));
    expect(ok.status).toBe(200);
    expect(ok.body.data.status).toBe('returned');
    expect((await request(app).patch('/api/v1/items/1/close').set(as('citizen', 5))).status).toBe(403);
  });
  test('delete is a soft removal', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundItem.update.mockResolvedValue(row());
    expect((await request(app).delete('/api/v1/items/1').set(as())).status).toBe(200);
    expect(prisma.lostFoundItem.update.mock.calls[0][0].data).toEqual({ status: 'removed' });
  });
  test('matches: owner only', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundMatch.findMany.mockResolvedValue([]);
    expect((await request(app).get('/api/v1/items/1/matches').set(as('citizen', 9))).status).toBe(200);
    expect((await request(app).get('/api/v1/items/1/matches').set(as('citizen', 5))).status).toBe(403);
  });
});

describe('claims', () => {
  const claim = (who) => request(app).post('/api/v1/items/1/claims').set(who)
    .field('proof_description', 'It has my initials inside').field('verification_answer', 'blue');

  test('201 for another citizen, 403 on own post, 400 on short proof', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.claim.findFirst.mockResolvedValue(null);
    prisma.claim.create.mockResolvedValue(claimRow());
    const r = await claim(as('citizen', 5)).attach('proof_photo', PNG, 'p.png');
    expect(r.status).toBe(201);
    expect(JSON.stringify(r.body)).not.toMatch(/018|c@e\.com/);
    expect((await claim(as('citizen', 9))).status).toBe(403);
    const bad = await request(app).post('/api/v1/items/1/claims').set(as('citizen', 5)).field('proof_description', 'short');
    expect(bad.status).toBe(400);
  });
  test('list: poster 200, stranger 403, no token 401', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.claim.findMany.mockResolvedValue([claimRow()]);
    expect((await request(app).get('/api/v1/items/1/claims').set(as('citizen', 9))).status).toBe(200);
    expect((await request(app).get('/api/v1/items/1/claims').set(as('citizen', 5))).status).toBe(403);
    expect((await request(app).get('/api/v1/items/1/claims')).status).toBe(401);
  });
  test('approve: poster gets contact details back; invalid status is 400', async () => {
    prisma.claim.findUnique.mockResolvedValue(claimRow());
    prisma.claim.update.mockResolvedValue(claimRow({ status: 'approved' }));
    const r = await request(app).patch('/api/v1/claims/3').set(as('citizen', 9)).send({ status: 'approved' });
    expect(r.status).toBe(200);
    expect(r.body.data.contact.claimant.phone).toBe('018');
    expect((await request(app).patch('/api/v1/claims/3').set(as('citizen', 9)).send({ status: 'pending' })).status).toBe(400);
  });
  test('GET /claims/mine is not swallowed by /:id', async () => {
    prisma.claim.findMany.mockResolvedValue([]);
    const r = await request(app).get('/api/v1/claims/mine').set(as('citizen', 5));
    expect(r.status).toBe(200);
    expect(r.body.data).toEqual([]);
  });
});

describe('report and moderation', () => {
  test('report: 201, then 400 for a short reason', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.listingReport.findFirst.mockResolvedValue(null);
    prisma.listingReport.create.mockResolvedValue({ id: 6, status: 'pending' });
    expect((await request(app).post('/api/v1/items/1/report').set(as('citizen', 5)).send({ reason: 'Looks like spam' })).status).toBe(201);
    expect((await request(app).post('/api/v1/items/1/report').set(as('citizen', 5)).send({ reason: 'x' })).status).toBe(400);
  });
  test('moderation queue: citizen 403, moderator 200', async () => {
    prisma.lostFoundItem.findMany.mockResolvedValue([]);
    prisma.lostFoundItem.count.mockResolvedValue(0);
    expect((await request(app).get('/api/v1/moderation/items?flagged=true').set(as('citizen'))).status).toBe(403);
    expect((await request(app).get('/api/v1/moderation/items?flagged=true').set(as('moderator', 2))).status).toBe(200);
  });
  test('remove: reason is required, then 200 and logged', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(row());
    prisma.lostFoundItem.update.mockResolvedValue(row());
    const h = as('moderator', 2);
    expect((await request(app).delete('/api/v1/moderation/items/1').set(h)).status).toBe(400);
    expect((await request(app).delete('/api/v1/moderation/items/1?reason=Advertisement').set(h)).status).toBe(200);
    expect(prisma.moderationLog.create).toHaveBeenCalled();
  });
});