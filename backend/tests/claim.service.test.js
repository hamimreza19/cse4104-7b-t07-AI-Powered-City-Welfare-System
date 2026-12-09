process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => {
  const m = {
    lostFoundItem: { findUnique: jest.fn(), update: jest.fn() },
    claim: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    listingReport: { create: jest.fn(), findFirst: jest.fn() },
    notification: { create: jest.fn() },
    moderationLog: { create: jest.fn() },
  };
  m.$transaction = jest.fn((fn) => fn(m));
  return m;
});

const prisma = require('../src/config/prisma');
const service = require('../src/services/claim.service');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
});

const poster = { id: 9, fullName: 'Rahim', phone: '01711111111', email: 'poster@e.com' };
const claimant = { id: 5, fullName: 'Karim', phone: '01822222222', email: 'claimant@e.com' };
const item = (o = {}) => ({ id: 1, userId: 9, itemType: 'found', itemName: 'Black wallet', status: 'active', user: poster, ...o });
const claimRow = (o = {}) => ({
  id: 3, itemId: 1, claimantId: 5, proofDescription: 'Has my initials', proofPhotoUrl: null, verificationAnswer: 'blue',
  status: 'pending', reviewedAt: null, createdAt: new Date('2026-12-05'), item: item(), claimant, ...o,
});
const citizen = { id: 5, role: 'citizen' };
const posterUser = { id: 9, role: 'citizen' };
const mod = { id: 2, role: 'moderator' };

describe('createClaim', () => {
  const body = { proof_description: 'Has my initials inside', verification_answer: 'blue' };

  test('creates a pending claim, notifies the poster, and leaks no contact details', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(item());
    prisma.claim.findFirst.mockResolvedValue(null);
    prisma.claim.create.mockResolvedValue(claimRow());
    const r = await service.createClaim(citizen, 1, body, ['/uploads/proof.jpg']);
    expect(prisma.claim.create.mock.calls[0][0].data).toMatchObject({ itemId: 1, claimantId: 5, status: 'pending', proofPhotoUrl: '/uploads/proof.jpg' });
    expect(prisma.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 9, type: 'claim_update', relatedId: 1 });
    expect(r.status).toBe('pending');
    expect(JSON.stringify(r)).not.toMatch(/0171|0182|@e\.com/);
  });
  test.each([
    ['own post', item({ userId: 5 }), 403],
    ['a lost item', item({ itemType: 'lost' }), 400],
    ['a closed item', item({ status: 'claimed' }), 409],
    ['a removed item', item({ status: 'removed' }), 404],
    ['a missing item', null, 404],
  ])('rejects a claim on %s', async (_n, found, code) => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(found);
    await expect(service.createClaim(citizen, 1, body)).rejects.toMatchObject({ statusCode: code });
    expect(prisma.claim.create).not.toHaveBeenCalled();
  });
  test('409 when the person already has an open claim on the item', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(item());
    prisma.claim.findFirst.mockResolvedValue({ id: 8 });
    await expect(service.createClaim(citizen, 1, body)).rejects.toMatchObject({ statusCode: 409, code: 'CLAIM_EXISTS' });
  });
});

describe('listClaims', () => {
  test('only the poster or a moderator; contact only on approved claims', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(item());
    await expect(service.listClaims(citizen, 1)).rejects.toMatchObject({ statusCode: 403 });
    prisma.claim.findMany.mockResolvedValue([claimRow(), claimRow({ id: 4, status: 'approved' })]);
    const r = await service.listClaims(posterUser, 1);
    expect(r[0]).not.toHaveProperty('contact');
    expect(r[1].contact.claimant).toEqual({ full_name: 'Karim', phone: '01822222222', email: 'claimant@e.com' });
    expect(await service.listClaims(mod, 1)).toHaveLength(2);
  });
});

describe('reviewClaim', () => {
  test('the poster approves: item becomes claimed, claimant is notified, contacts are shared, no moderator log', async () => {
    prisma.claim.findUnique.mockResolvedValue(claimRow());
    prisma.claim.update.mockResolvedValue(claimRow({ status: 'approved', reviewedAt: new Date() }));
    const r = await service.reviewClaim(posterUser, 3, { status: 'approved', note: 'Looks right' });
    expect(prisma.claim.update.mock.calls[0][0].data).toMatchObject({ status: 'approved', reviewedById: 9 });
    expect(prisma.lostFoundItem.update.mock.calls[0][0]).toEqual({ where: { id: 1 }, data: { status: 'claimed' } });
    const n = prisma.notification.create.mock.calls.map((c) => c[0].data);
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ userId: 5, type: 'claim_update' });
    expect(n[0].message).toContain('Looks right');
    expect(prisma.moderationLog.create).not.toHaveBeenCalled();
    expect(r.contact.poster.phone).toBe('01711111111');
    expect(r.contact.claimant.phone).toBe('01822222222');
  });
  test('a rejection keeps the item open and shares no contact', async () => {
    prisma.claim.findUnique.mockResolvedValue(claimRow());
    prisma.claim.update.mockResolvedValue(claimRow({ status: 'rejected' }));
    const r = await service.reviewClaim(posterUser, 3, { status: 'rejected' });
    expect(prisma.lostFoundItem.update).not.toHaveBeenCalled();
    expect(r).not.toHaveProperty('contact');
  });
  test('a moderator decision is logged and the poster is told too', async () => {
    prisma.claim.findUnique.mockResolvedValue(claimRow());
    prisma.claim.update.mockResolvedValue(claimRow({ status: 'approved' }));
    await service.reviewClaim(mod, 3, { status: 'approved' });
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ actorId: 2, action: 'approve_claim', targetType: 'claim', targetId: 3 });
    expect(prisma.notification.create.mock.calls.map((c) => c[0].data.userId).sort()).toEqual([5, 9]);
  });
  test('403 for a stranger, 409 when already reviewed or the item is closed, 404 when missing', async () => {
    prisma.claim.findUnique.mockResolvedValue(claimRow());
    await expect(service.reviewClaim(citizen, 3, { status: 'approved' })).rejects.toMatchObject({ statusCode: 403 });
    prisma.claim.findUnique.mockResolvedValue(claimRow({ status: 'approved' }));
    await expect(service.reviewClaim(posterUser, 3, { status: 'approved' })).rejects.toMatchObject({ statusCode: 409, code: 'CLAIM_REVIEWED' });
    prisma.claim.findUnique.mockResolvedValue(claimRow({ item: item({ status: 'claimed' }) }));
    await expect(service.reviewClaim(posterUser, 3, { status: 'approved' })).rejects.toMatchObject({ statusCode: 409, code: 'ITEM_NOT_ACTIVE' });
    prisma.claim.findUnique.mockResolvedValue(null);
    await expect(service.reviewClaim(posterUser, 9, { status: 'approved' })).rejects.toMatchObject({ statusCode: 404 });
    expect(prisma.claim.update).not.toHaveBeenCalled();
  });
});

describe('myClaims and reportItem', () => {
  test('own claims include the poster contact only after approval', async () => {
    prisma.claim.findMany.mockResolvedValue([claimRow({ item: item({ user: poster }) }), claimRow({ id: 4, status: 'approved', item: item({ user: poster }) })]);
    const r = await service.myClaims(citizen);
    expect(prisma.claim.findMany.mock.calls[0][0].where).toEqual({ claimantId: 5 });
    expect(r[0]).not.toHaveProperty('contact');
    expect(r[1].contact.poster.email).toBe('poster@e.com');
    expect(r[0].item).not.toHaveProperty('gd_number');
  });
  test('report: records a pending flag; own post and repeats are refused', async () => {
    prisma.lostFoundItem.findUnique.mockResolvedValue(item());
    prisma.listingReport.findFirst.mockResolvedValue(null);
    prisma.listingReport.create.mockResolvedValue({ id: 6, status: 'pending' });
    expect(await service.reportItem(citizen, 1, { reason: 'Looks like spam' })).toEqual({ id: 6, item_id: 1, status: 'pending' });
    prisma.listingReport.findFirst.mockResolvedValue({ id: 6 });
    await expect(service.reportItem(citizen, 1, { reason: 'Looks like spam' })).rejects.toMatchObject({ statusCode: 409 });
    prisma.lostFoundItem.findUnique.mockResolvedValue(item({ userId: 5 }));
    await expect(service.reportItem(citizen, 1, { reason: 'Looks like spam' })).rejects.toMatchObject({ statusCode: 400 });
  });
});