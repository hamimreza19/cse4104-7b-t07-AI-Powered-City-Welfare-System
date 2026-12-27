const axios = require('axios');
const Parser = require('rss-parser');
const prisma = require('../config/prisma');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { serializeNews, serializePublicNews, serializeLog } = require('../utils/serializers');
const { getPagination, paginated } = require('../utils/pagination');
const {
  detectLanguage,
  looksLikeWaterlogging,
  mentionsKhulna,
  matchAreas,
  stripHtml,
} = require('../utils/newsText');

const parser = new Parser({ timeout: 10000 });

const MAX_NEW_PER_RUN = 50; // keeps one collection run short, the rest is picked up next time
const AREA_NAMES = { select: { nameEn: true, nameBn: true } };

// ---------------------------------------------------------------- classification (FR-07)

// 1. Ask the AI service. 2. If it is down or not configured, use simple text rules,
// so news collection keeps working (NFR-21). The result is only a suggestion (FR-16).
async function classify(article, areas) {
  const text = `${article.title}. ${article.summary || ''}`;

  if (env.aiServiceUrl) {
    try {
      const { data } = await axios.post(
        `${env.aiServiceUrl}/ai/news/classify`,
        { title: article.title, text, language: article.language },
        { headers: { 'x-api-key': env.aiServiceKey || '' }, timeout: 8000 }
      );
      const matched = matchAreas((data.locations || []).join(' '), areas);
      const confidence = Number(data.confidence);
      return {
        isWaterlogging: Boolean(data.is_waterlogging),
        // An unclear or ambiguous location is marked uncertain, never guessed (FR-07)
        area: matched.length === 1 ? matched[0] : null,
        confidence: Number.isFinite(confidence) ? Math.min(Math.max(confidence, 0), 1) : null,
      };
    } catch (err) {
      console.error('AI classification failed, using text rules:', err.message);
    }
  }

  const matched = matchAreas(text, areas);
  return {
    isWaterlogging: looksLikeWaterlogging(text) && (mentionsKhulna(text) || matched.length > 0),
    area: matched.length === 1 ? matched[0] : null,
    confidence: null,
  };
}

// ---------------------------------------------------------------- collection (FR-05)

const cut = (text, max) => (text && text.length > max ? text.slice(0, max) : text);

function readDate(item) {
  const raw = item.isoDate || item.pubDate;
  const date = raw ? new Date(raw) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

async function collectNews() {
  const feeds = env.rssFeedUrls;
  const summary = { feeds: feeds.length, feeds_failed: 0, fetched: 0, created: 0, skipped: 0 };
  if (feeds.length === 0) return summary;

  const articles = new Map(); // url -> article, so the same link is never handled twice

  for (const feedUrl of feeds) {
    try {
      const feed = await parser.parseURL(feedUrl);
      const sourceName = cut(feed.title || new URL(feedUrl).hostname, 150);
      for (const item of feed.items || []) {
        const url = item.link;
        if (!url || url.length > 500 || !item.title || articles.has(url)) continue;
        const summaryText = cut(stripHtml(item.contentSnippet || item.summary || item.content), 1000);
        articles.set(url, {
          title: cut(stripHtml(item.title), 300),
          summary: summaryText || null,
          sourceName,
          url,
          language: detectLanguage(`${item.title} ${summaryText}`),
          publishedAt: readDate(item),
        });
      }
    } catch (err) {
      // One broken feed must not stop the others
      summary.feeds_failed += 1;
      console.error(`RSS feed failed (${feedUrl}):`, err.message);
    }
  }

  summary.fetched = articles.size;
  if (articles.size === 0) return summary;

  const urls = [...articles.keys()];
  const existing = await prisma.waterloggingNews.findMany({
    where: { url: { in: urls } },
    select: { url: true },
  });
  const known = new Set(existing.map((e) => e.url));
  const fresh = urls.filter((u) => !known.has(u)).slice(0, MAX_NEW_PER_RUN).map((u) => articles.get(u));
  if (fresh.length === 0) return summary;

  const areas = await prisma.area.findMany({ select: { id: true, nameEn: true, nameBn: true } });

  const rows = [];
  for (const article of fresh) {
    const result = await classify(article, areas);
    if (!result.isWaterlogging) {
      summary.skipped += 1;
      continue;
    }
    rows.push({
      ...article,
      areaId: result.area ? result.area.id : null,
      locationUncertain: !result.area,
      isWaterlogging: true,
      nlpConfidence: result.confidence,
      // Every collected article waits for a moderator: status stays "pending" (FR-09)
    });
  }

  if (rows.length > 0) {
    const created = await prisma.waterloggingNews.createMany({ data: rows, skipDuplicates: true });
    summary.created = created.count;
  }
  return summary;
}

// ---------------------------------------------------------------- archiving (FR-10)

async function archiveOldNews() {
  const cutoff = new Date(Date.now() - env.newsArchiveDays * 24 * 60 * 60 * 1000);
  const result = await prisma.waterloggingNews.updateMany({
    where: {
      isArchived: false,
      OR: [{ publishedAt: { lt: cutoff } }, { publishedAt: null, createdAt: { lt: cutoff } }],
    },
    data: { isArchived: true },
  });
  return result.count;
}

// ---------------------------------------------------------------- moderator and admin views

async function listNews({ area_id, archived, status, uncertain, skip, limit }) {
  const where = {
    isArchived: archived === true,
    ...(area_id ? { areaId: area_id } : {}),
    ...(status ? { status } : {}),
    ...(uncertain !== undefined ? { locationUncertain: uncertain } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.waterloggingNews.findMany({
      where,
      orderBy: [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      skip,
      take: limit,
      include: { area: AREA_NAMES },
    }),
    prisma.waterloggingNews.count({ where }),
  ]);

  return { items: rows.map(serializeNews), total };
}

async function listPublic(query = {}) {
  const { page, limit, skip } = getPagination(query);
  const where = { status: 'verified', isArchived: false };
  if (query.area_id) where.areaId = query.area_id;
  if (query.from || query.to) {
    where.publishedAt = {};
    if (query.from) where.publishedAt.gte = query.from;
    if (query.to) where.publishedAt.lte = query.to;
  }

  const [rows, total] = await Promise.all([
    prisma.waterloggingNews.findMany({
      where,
      orderBy: [{ publishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      skip,
      take: limit,
      include: { area: AREA_NAMES },
    }),
    prisma.waterloggingNews.count({ where }),
  ]);
  return paginated(rows.map(serializePublicNews), total, page, limit);
}

async function listForReview(query = {}) {
  return listNews({ ...query, archived: query.archived ?? false });
}

async function createNews(actor, input) {
  if (input.area_id) {
    const area = await prisma.area.findUnique({ where: { id: input.area_id }, select: { id: true } });
    if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');
  }

  const row = await prisma.waterloggingNews.create({
    data: {
      title: input.title,
      summary: input.summary || null,
      sourceName: input.source_name,
      url: input.url || null,
      language: input.language || null,
      publishedAt: input.published_at || null,
      areaId: input.area_id || null,
      locationUncertain: !input.area_id,
      status: 'pending',
    },
    include: { area: AREA_NAMES },
  });
  await prisma.moderationLog.create({
    data: {
      actorId: actor.id,
      action: 'create_news',
      targetType: 'waterlogging_news',
      targetId: row.id,
      note: null,
    },
  });
  return serializeNews(row);
}

async function updateNews(id, actor, input) {
  const news = await prisma.waterloggingNews.findUnique({ where: { id }, select: { id: true } });
  if (!news) throw new AppError('News article not found.', 404, 'NOT_FOUND');

  const data = {};
  const changes = [];

  if (input.status !== undefined) {
    data.status = input.status;
    data.reviewedById = actor.id;
    data.reviewedAt = new Date();
    changes.push(`status=${input.status}`);
  }

  if (input.location_id !== undefined) {
    if (input.location_id === null) {
      data.areaId = null;
      data.locationUncertain = true;
    } else {
      const area = await prisma.area.findUnique({ where: { id: input.location_id }, select: { id: true } });
      if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');
      data.areaId = input.location_id;
      data.locationUncertain = false; // a person confirmed the location
    }
    changes.push(`location_id=${input.location_id}`);
  }

  if (input.is_archived !== undefined) {
    data.isArchived = input.is_archived;
    changes.push(`is_archived=${input.is_archived}`);
  }
  if (input.reason) changes.push(`reason=${input.reason}`);

  const [updated, log] = await prisma.$transaction([
    prisma.waterloggingNews.update({ where: { id }, data, include: { area: AREA_NAMES } }),
    prisma.moderationLog.create({
      data: {
        actorId: actor.id,
        action: 'update_news',
        targetType: 'waterlogging_news',
        targetId: id,
        note: changes.join('; ').slice(0, 300),
      },
    }),
  ]);

  return { item: serializeNews(updated), log: serializeLog(log) };
}

async function reviewNews(actor, id, input) {
  const { area_id, ...updates } = input;
  if (area_id !== undefined) updates.location_id = area_id;
  return updateNews(id, actor, updates);
}

async function removeNews(actor, id, reason) {
  const { item } = await updateNews(id, actor, { is_archived: true, reason });
  return item;
}

async function collectNow() {
  const collected = await collectNews();
  const archived = await archiveOldNews();
  return { ...collected, new_articles: collected.created, archived };
}

module.exports = {
  collectNews,
  archiveOldNews,
  listNews,
  updateNews,
  classify,
  listPublic,
  listForReview,
  createNews,
  reviewNews,
  removeNews,
  collectNow,
};