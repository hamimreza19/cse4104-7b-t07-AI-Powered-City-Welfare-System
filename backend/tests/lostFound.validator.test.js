const v = require('../src/validators/lostFound.validator');

const lost = {
  item_type: 'lost', item_name: 'Black wallet', category: 'wallet_bag',
  description: 'Black leather wallet with a blue card inside', date: '2026-12-01',
};

describe('createItemSchema', () => {
  test('accepts form-data text fields and lowercases type and category', () => {
    const r = v.createItemSchema.safeParse({ ...lost, item_type: 'LOST', category: 'Wallet_Bag', lat: '22.8', lng: '89.5' });
    expect(r.success).toBe(true);
    expect(r.data).toMatchObject({ item_type: 'lost', category: 'wallet_bag', lat: 22.8, lng: 89.5 });
  });
  test.each([
    ['unknown category', { category: 'spaceship' }],
    ['short description', { description: 'wallet' }],
    ['bad type', { item_type: 'stolen' }],
    ['future date', { date: '2099-01-01' }],
    ['impossible date', { date: '2026-02-30' }],
    ['lat without lng', { lat: '22.8' }],
    ['lat out of range', { lat: '120', lng: '89' }],
  ])('rejects %s', (_n, patch) => {
    expect(v.createItemSchema.safeParse({ ...lost, ...patch }).success).toBe(false);
  });
  test('GD details are for lost items only; the verification question is for found items only', () => {
    expect(v.createItemSchema.safeParse({ ...lost, gd_number: 'GD-12', gd_police_station: 'Sonadanga', gd_date: '2026-12-02' }).success).toBe(true);
    expect(v.createItemSchema.safeParse({ ...lost, item_type: 'found', gd_number: 'GD-12' }).success).toBe(false);
    expect(v.createItemSchema.safeParse({ ...lost, verification_question: 'What colour is the card?' }).success).toBe(false);
    expect(v.createItemSchema.safeParse({ ...lost, item_type: 'found', verification_question: 'What colour is the card?' }).success).toBe(true);
  });
  test('blank optional fields from a form are treated as not given', () => {
    const r = v.createItemSchema.safeParse({ ...lost, gd_number: '', lat: '', lng: '', area_id: '' });
    expect(r.success).toBe(true);
    expect(r.data.gd_number).toBeUndefined();
  });
});

describe('updateItemSchema', () => {
  test('every field is optional, but lat and lng must come together', () => {
    expect(v.updateItemSchema.safeParse({}).success).toBe(true);
    expect(v.updateItemSchema.safeParse({ item_name: 'Brown wallet' }).success).toBe(true);
    expect(v.updateItemSchema.safeParse({ lat: '22.8' }).success).toBe(false);
  });
});

describe('other schemas', () => {
  test('list query', () => {
    expect(v.listQuerySchema.safeParse({ type: 'FOUND', q: ' wallet ' }).data).toMatchObject({ type: 'found', q: 'wallet' });
    expect(v.listQuerySchema.safeParse({ category: 'x' }).success).toBe(false);
    expect(v.listQuerySchema.safeParse({ from: '12-01-2026' }).success).toBe(false);
  });
  test('claims, review, report and removal', () => {
    expect(v.createClaimSchema.safeParse({ proof_description: 'short' }).success).toBe(false);
    expect(v.createClaimSchema.safeParse({ proof_description: 'Has a scratch near the zip and my initials' }).success).toBe(true);
    expect(v.reviewClaimSchema.safeParse({ status: 'APPROVED' }).data.status).toBe('approved');
    expect(v.reviewClaimSchema.safeParse({ status: 'pending' }).success).toBe(false);
    expect(v.reportItemSchema.safeParse({ reason: 'abc' }).success).toBe(false);
    expect(v.removeItemQuerySchema.safeParse({}).success).toBe(false);
    expect(v.moderationQuerySchema.safeParse({ flagged: 'true' }).data.flagged).toBe(true);
  });
});