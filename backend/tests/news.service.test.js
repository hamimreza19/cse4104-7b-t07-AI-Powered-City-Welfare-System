const mockParseURL = jest.fn();
jest.mock('rss-parser', () => jest.fn().mockImplementation(() => ({ parseURL: mockParseURL })));
jest.mock('axios', () => ({ post: jest.fn() }));
jest.mock('../src/config/env', () => ({
  rssFeedUrls: ['http://feed.test/rss'], newsArchiveDays: 7, aiServiceUrl: '', aiServiceKey: '',
}));
jest.mock('../src/config/prisma', () => ({
  area: { findMany: jest.fn(), findUnique: jest.fn() },
  waterloggingNews: {
    findMany: jest.fn(), count: jest.fn(), createMany: jest.fn(),
    findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn(),
  },
  moderationLog: { create: jest.fn() },
  $transaction: jest.fn(),
}));

const axios = require('axios');
const env = require('../src/config/env');
const prisma = require('../src/config/prisma');
const service = require('../src/services/news.service');

const areas = [{ id: 1, nameEn: 'Boyra', nameBn: 'বয়রা' }, { id: 2, nameEn: 'Sonadanga', nameBn: 'সোনাডাঙ্গা' }];

beforeEach(() => {
  jest.resetAllMocks();
  env.rssFeedUrls = ['http://feed.test/rss'];
  env.aiServiceUrl = '';
  prisma.$transaction.mockImplementation((ops) => Promise.all(ops));
  prisma.area.findMany.mockResolvedValue(areas);
  prisma.waterloggingNews.findMany.mockResolvedValue([]);
});

const feed = (items) => mockParseURL.mockResolvedValue({ title: 'Daily', items });

describe('collectNews', () => {
  test('no feeds configured', async () => {
    env.rssFeedUrls = [];
    expect(await service.collectNews()).toMatchObject({ feeds: 0, created: 0 });
  });

  test('stores only waterlogging news, locates a single area, others skipped', async () => {
    feed([
      { title: 'Waterlogging in Khulna Boyra', link: 'http://a/1', isoDate: '2026-12-01T00:00:00Z' },
      { title: 'Cricket final', link: 'http://a/2' },
    ]);
    prisma.waterloggingNews.createMany.mockResolvedValue({ count: 1 });
    const r = await service.collectNews();
    expect(r).toMatchObject({ fetched: 2, created: 1, skipped: 1 });
    const row = prisma.waterloggingNews.createMany.mock.calls[0][0].data[0];
    expect(row).toMatchObject({ areaId: 1, locationUncertain: false, isWaterlogging: true });
    expect(row.status).toBeUndefined();
  });

  test('marks location uncertain when no or many areas match', async () => {
    feed([{ title: 'Khulna flood: Boyra and Sonadanga under water', link: 'http://a/3' }]);
    prisma.waterloggingNews.createMany.mockResolvedValue({ count: 1 });
    await service.collectNews();
    const row = prisma.waterloggingNews.createMany.mock.calls[0][0].data[0];
    expect(row.areaId).toBeNull();
    expect(row.locationUncertain).toBe(true);
  });

  test('skips urls that already exist', async () => {
    feed([{ title: 'Waterlogging in Khulna', link: 'http://a/1' }]);
    prisma.waterloggingNews.findMany.mockResolvedValue([{ url: 'http://a/1' }]);
    const r = await service.collectNews();
    expect(r.created).toBe(0);
    expect(prisma.waterloggingNews.createMany).not.toHaveBeenCalled();
  });

  test('a broken feed is counted and does not throw', async () => {
    mockParseURL.mockRejectedValue(new Error('down'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(await service.collectNews()).toMatchObject({ feeds_failed: 1, fetched: 0 });
  });

  test('uses the AI service when configured, falls back to rules when it fails', async () => {
    env.aiServiceUrl = 'http://ai.test';
    jest.spyOn(console, 'error').mockImplementation(() => {});
    feed([{ title: 'Waterlogging in Khulna Boyra', link: 'http://a/9' }]);
    axios.post.mockRejectedValue(new Error('timeout'));
    prisma.waterloggingNews.createMany.mockResolvedValue({ count: 1 });
    const r = await service.collectNews();
    expect(axios.post).toHaveBeenCalled();
    expect(r.created).toBe(1);
  });

  test('AI says not waterlogging -> skipped', async () => {
    env.aiServiceUrl = 'http://ai.test';
    feed([{ title: 'Anything', link: 'http://a/10' }]);
    axios.post.mockResolvedValue({ data: { is_waterlogging: false, confidence: 0.9 } });
    const r = await service.collectNews();
    expect(r).toMatchObject({ created: 0, skipped: 1 });
  });
});

describe('archiveOldNews', () => {
  test('archives items older than the limit', async () => {
    prisma.waterloggingNews.updateMany.mockResolvedValue({ count: 3 });
    expect(await service.archiveOldNews()).toBe(3);
    expect(prisma.waterloggingNews.updateMany.mock.calls[0][0].data).toEqual({ isArchived: true });
  });
});

describe('updateNews', () => {
  const actor = { id: 1 };
  const row = { id: 1, title: 't', summary: null, sourceName: 's', url: 'u', publishedAt: null, createdAt: new Date(), status: 'verified', areaId: 2, locationUncertain: false, isWaterlogging: true, nlpConfidence: null, isArchived: false, area: { nameEn: 'B', nameBn: 'ব' } };

  test('404 when missing', async () => {
    prisma.waterloggingNews.findUnique.mockResolvedValue(null);
    await expect(service.updateNews(1, actor, { status: 'verified' })).rejects.toMatchObject({ statusCode: 404 });
  });

  test('404 for an unknown area', async () => {
    prisma.waterloggingNews.findUnique.mockResolvedValue({ id: 1 });
    prisma.area.findUnique.mockResolvedValue(null);
    await expect(service.updateNews(1, actor, { location_id: 99 })).rejects.toMatchObject({ code: 'AREA_NOT_FOUND' });
  });

  test('confirming a location clears the uncertain flag and logs it', async () => {
    prisma.waterloggingNews.findUnique.mockResolvedValue({ id: 1 });
    prisma.area.findUnique.mockResolvedValue({ id: 2 });
    prisma.waterloggingNews.update.mockResolvedValue(row);
    prisma.moderationLog.create.mockResolvedValue({ id: 1, createdAt: new Date() });
    await service.updateNews(1, actor, { location_id: 2 });
    expect(prisma.waterloggingNews.update.mock.calls[0][0].data).toMatchObject({ areaId: 2, locationUncertain: false });
    expect(prisma.moderationLog.create.mock.calls[0][0].data.targetType).toBe('waterlogging_news');
  });
});