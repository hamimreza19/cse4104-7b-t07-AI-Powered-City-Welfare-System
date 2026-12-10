process.env.JWT_SECRET = 'test-secret';
jest.mock('../src/config/prisma', () => ({
  area: { findMany: jest.fn() },
  waterloggingNews: { findMany: jest.fn(), createMany: jest.fn() },
}));
const prisma = require('../src/config/prisma');
const collector = require('../src/services/news.collector');

const NOW = new Date('2026-12-10T06:00:00Z');
const rss = (items) => `<?xml version="1.0"?><rss version="2.0"><channel><title>Khulna Times</title>${items.join('')}</channel></rss>`;
const item = (title, link, desc = '', date = 'Wed, 09 Dec 2026 05:00:00 GMT') =>
  `<item><title>${title}</title><link>${link}</link><description><![CDATA[${desc}]]></description><pubDate>${date}</pubDate></item>`;
const respond = (body, ok = true, status = 200) => Promise.resolve({ ok, status, text: () => Promise.resolve(body) });

beforeEach(() => {
  jest.resetAllMocks();
  prisma.area.findMany.mockResolvedValue([{ id: 2, nameEn: 'Boyra', nameBn: null }]);
  prisma.waterloggingNews.findMany.mockResolvedValue([]);
  global.fetch = jest.fn();
});
afterEach(() => delete global.fetch);

describe('parseFeedList', () => {
  test('names, plain links, blanks, and non-http links', () => {
    expect(collector.parseFeedList('Daily|https://a.com/rss, https://b.com/feed ,, ftp://c.com/x, javascript:alert(1)')).toEqual([
      { name: 'Daily', url: 'https://a.com/rss' }, { name: null, url: 'https://b.com/feed' },
    ]);
    expect(collector.parseFeedList('')).toEqual([]);
  });
});

describe('parseItems', () => {
  test('RSS: strips HTML and reads the date', () => {
    const { feedTitle, items } = collector.parseItems(rss([item('Waterlogging in Boyra', 'https://x.com/1', '<p>Water &amp; <b>mud</b></p>')]));
    expect(feedTitle).toBe('Khulna Times');
    expect(items[0]).toMatchObject({ title: 'Waterlogging in Boyra', url: 'https://x.com/1', summary: 'Water & mud' });
    expect(items[0].publishedAt.toISOString()).toBe('2026-12-09T05:00:00.000Z');
  });
  test('Atom: link href and updated date', () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Feed</title><entry><title>Flood</title><link href="https://x.com/a" rel="alternate"/><updated>2026-12-08T01:00:00Z</updated><summary>S</summary></entry></feed>`;
    const { items } = collector.parseItems(atom);
    expect(items[0]).toMatchObject({ title: 'Flood', url: 'https://x.com/a', summary: 'S' });
  });
  test('a single item is handled the same as a list', () => {
    expect(collector.parseItems(rss([item('One', 'https://x.com/1')])).items).toHaveLength(1);
  });
});

describe('collectAll', () => {
  const feeds = [{ name: 'Daily', url: 'https://a.com/rss' }];

  test('nothing to do without feeds', async () => {
    expect(await collector.collectAll([], NOW)).toMatchObject({ skipped: true });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test('stores likely articles as PENDING suggestions and ignores the rest', async () => {
    global.fetch.mockReturnValue(respond(rss([
      item('Waterlogging paralyses Khulna', 'https://x.com/1', 'Boyra roads submerged'),
      item('Khulna cricket final', 'https://x.com/2', 'A match'),
      item('Waterlogging in Khulna old story', 'https://x.com/3', '', 'Mon, 01 Jan 2024 00:00:00 GMT'),
      item('Waterlogging in Khulna bad link', 'javascript:alert(1)', ''),
    ])));
    const r = await collector.collectAll(feeds, NOW);
    expect(r).toMatchObject({ skipped: false, stored: 1 });
    const call = prisma.waterloggingNews.createMany.mock.calls[0][0];
    expect(call.skipDuplicates).toBe(true);
    expect(call.data).toHaveLength(1);
    expect(call.data[0]).toMatchObject({
      title: 'Waterlogging paralyses Khulna', url: 'https://x.com/1', sourceName: 'Daily', status: 'pending',
      areaId: 2, locationUncertain: false, isWaterlogging: true, language: 'en',
    });
    expect(call.data[0].nlpConfidence).toBeGreaterThanOrEqual(0.6);
    expect(call.data[0]).not.toHaveProperty('reviewedById');
  });

  test('articles already stored are not stored again', async () => {
    global.fetch.mockReturnValue(respond(rss([item('Waterlogging paralyses Khulna', 'https://x.com/1')])));
    prisma.waterloggingNews.findMany.mockResolvedValue([{ url: 'https://x.com/1' }]);
    const r = await collector.collectAll(feeds, NOW);
    expect(r.stored).toBe(0);
    expect(prisma.waterloggingNews.createMany).not.toHaveBeenCalled();
  });

  test('one broken feed (HTTP error, bad XML-less page, timeout) does not stop the others', async () => {
    global.fetch
      .mockReturnValueOnce(respond('', false, 503))
      .mockReturnValueOnce(Promise.reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
      .mockReturnValueOnce(respond(rss([item('Waterlogging paralyses Khulna', 'https://x.com/1')])));
    const r = await collector.collectAll([
      { name: 'A', url: 'https://a.com' }, { name: 'B', url: 'https://b.com' }, { name: 'C', url: 'https://c.com' },
    ], NOW);
    expect(r.feeds.map((f) => f.error)).toEqual(['HTTP 503', 'timed out', null]);
    expect(r.stored).toBe(1);
  });

  test('a feed that is not RSS or Atom just yields nothing', async () => {
    global.fetch.mockReturnValue(respond('<html><body>hello</body></html>'));
    const r = await collector.collectAll(feeds, NOW);
    expect(r).toMatchObject({ stored: 0 });
    expect(r.feeds[0].error).toBeNull();
  });

  test('two runs at the same time are refused', async () => {
    let release;
    global.fetch.mockReturnValue(new Promise((res) => { release = () => res({ ok: true, status: 200, text: () => Promise.resolve(rss([])) }); }));
    const first = collector.collectAll(feeds, NOW);
    await new Promise((r) => setImmediate(r));
    expect(collector.isRunning()).toBe(true);
    expect(await collector.collectAll(feeds, NOW)).toMatchObject({ skipped: true, reason: expect.stringMatching(/already/) });
    release();
    await first;
    expect(collector.isRunning()).toBe(false);
  });
});