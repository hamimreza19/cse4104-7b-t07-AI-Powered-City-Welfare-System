const { XMLParser } = require('fast-xml-parser');
const prisma = require('../config/prisma');
const { classify } = require('./newsClassifier');
const { httpUrl } = require('../validators/news.validator');

// FR-13: collect news from RSS/Atom feeds listed in NEWS_FEEDS (comma separated, "Name|URL" or just URL).
// Only suggestions are stored (status "pending"); a moderator verifies them before the public sees them.

const TIMEOUT_MS = 10000;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_AGE_DAYS = 30;
const MIN_CONFIDENCE = 0.3; // below this the article is ignored; 0.3 to 0.6 is stored as "maybe"
const MAX_ITEMS_PER_FEED = 100;

let running = false;
const isRunning = () => running;

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', processEntities: true });

function parseFeedList(value = process.env.NEWS_FEEDS) {
  return String(value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [a, ...rest] = s.split('|');
      const [name, url] = rest.length ? [a.trim(), rest.join('|').trim()] : [null, a.trim()];
      return { name, url };
    })
    .filter((f) => httpUrl.safeParse(f.url).success); // only http(s) links are ever fetched
}

const text = (v) => {
  if (v == null) return '';
  if (typeof v === 'object') return text(v['#text']);
  return String(v);
};
// Remove tags first, then decode the common entities (&amp; is decoded last so "&amp;lt;" stays text)
const stripHtml = (s) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

// RSS 2.0 (<item>) and Atom (<entry>) are both understood
function parseItems(xml) {
  const doc = parser.parse(xml);
  const rssItems = doc && doc.rss && doc.rss.channel ? [].concat(doc.rss.channel.item || []) : [];
  const atomItems = doc && doc.feed ? [].concat(doc.feed.entry || []) : [];
  const feedTitle = text(doc && doc.rss && doc.rss.channel && doc.rss.channel.title) || text(doc && doc.feed && doc.feed.title);

  const items = [...rssItems, ...atomItems].slice(0, MAX_ITEMS_PER_FEED).map((it) => {
    let link = text(it.link);
    if (it.link && typeof it.link === 'object' && !Array.isArray(it.link) && it.link['@_href']) link = it.link['@_href']; // Atom
    if (Array.isArray(it.link)) link = (it.link.find((l) => l['@_rel'] === 'alternate') || it.link[0])['@_href'] || '';
    const when = text(it.pubDate) || text(it.published) || text(it.updated) || text(it['dc:date']);
    const published = when ? new Date(when) : null;
    return {
      title: stripHtml(text(it.title)),
      summary: stripHtml(text(it.description) || text(it.summary) || text(it['content:encoded']) || text(it.content)).slice(0, 2000),
      url: link.trim(),
      publishedAt: published && !Number.isNaN(published.getTime()) ? published : null,
    };
  });
  return { feedTitle, items };
}

async function fetchXml(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': 'KhulnaCityWelfare/1.0 (student project)', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.text();
    if (body.length > MAX_BYTES) throw new Error('feed is too large');
    return body;
  } finally {
    clearTimeout(timer);
  }
}

async function collectOne(feed, areas, now) {
  const result = { source: feed.name || feed.url, fetched: 0, stored: 0, error: null };
  try {
    const { feedTitle, items } = parseItems(await fetchXml(feed.url));
    const sourceName = (feed.name || feedTitle || new URL(feed.url).hostname).slice(0, 150);
    const oldest = now.getTime() - MAX_AGE_DAYS * 24 * 3600 * 1000;
    result.fetched = items.length;

    const candidates = [];
    for (const it of items) {
      if (!it.title || !httpUrl.safeParse(it.url).success) continue;
      if (it.publishedAt && it.publishedAt.getTime() < oldest) continue;
      const c = classify(it, areas);
      if (c.confidence < MIN_CONFIDENCE) continue;
      candidates.push({ it, c });
    }
    if (!candidates.length) return result;

    const known = await prisma.waterloggingNews.findMany({ where: { url: { in: candidates.map((x) => x.it.url) } }, select: { url: true } });
    const seen = new Set(known.map((k) => k.url));
    const fresh = candidates.filter((x) => !seen.has(x.it.url));
    if (!fresh.length) return result;

    await prisma.waterloggingNews.createMany({
      data: fresh.map(({ it, c }) => ({
        title: it.title.slice(0, 300), summary: it.summary || null, sourceName, url: it.url.slice(0, 500), language: c.language,
        publishedAt: it.publishedAt, areaId: c.areaId, locationUncertain: c.locationUncertain,
        isWaterlogging: c.isWaterlogging, nlpConfidence: c.confidence, status: 'pending',
      })),
      skipDuplicates: true, // the url column is unique, so a second run can never store the same article twice
    });
    result.stored = fresh.length;
  } catch (err) {
    result.error = err.name === 'AbortError' ? 'timed out' : err.message;
  }
  return result;
}

// Runs every feed one after another. One broken feed never stops the others.
async function collectAll(feeds = parseFeedList(), now = new Date()) {
  if (running) return { skipped: true, reason: 'A collection run is already in progress.', feeds: [] };
  if (!feeds.length) return { skipped: true, reason: 'No feeds configured (set NEWS_FEEDS).', feeds: [] };
  running = true;
  try {
    const areas = await prisma.area.findMany({ select: { id: true, nameEn: true, nameBn: true } });
    const results = [];
    for (const f of feeds) results.push(await collectOne(f, areas, now));
    return { skipped: false, feeds: results, stored: results.reduce((s, r) => s + r.stored, 0) };
  } finally {
    running = false;
  }
}

module.exports = { collectAll, parseFeedList, parseItems, isRunning, MIN_CONFIDENCE };