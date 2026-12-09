const prisma = require('../config/prisma');
const { toNumber } = require('../utils/serializers');
const { distanceKm } = require('../utils/nearestArea');

// FR-42 / FR-43: compare a lost item with found items and suggest possible matches.
// This is a transparent text, date and place score. It never decides ownership.
// Photos are not compared here (that needs the AI service).

const THRESHOLD = 0.4; // minimum score to suggest a match
const MIN_TEXT = 0.15; // a match needs some real text overlap, not only the same category and date
const WINDOW_DAYS = 60;
const MAX_CANDIDATES = 200;
const MAX_MATCHES = 5;
const DAY = 24 * 3600 * 1000;

const STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'is', 'was', 'it', 'my', 'with', 'for', 'near', 'has', 'have',
  'lost', 'found', 'this', 'that', 'there', 'from', 'by', 'i', 'me', 'we',
]);

// Works for English and Bangla letters (\p{M} keeps Bangla vowel signs inside the word)
function tokenize(s) {
  return String(s || '')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((t) => t.length >= 2 && !STOP.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t)); // light plural stemming
}

function vector(item) {
  const v = new Map();
  const add = (tokens, w) => tokens.forEach((t) => v.set(t, (v.get(t) || 0) + w));
  add(tokenize(item.itemName), 2); // the item name counts double
  add(tokenize(item.description), 1);
  return v;
}

function cosine(a, b) {
  let dot = 0;
  for (const [t, w] of a) if (b.has(t)) dot += w * b.get(t);
  const norm = (m) => Math.sqrt([...m.values()].reduce((s, w) => s + w * w, 0));
  const d = norm(a) * norm(b);
  return d === 0 ? 0 : dot / d;
}

function dateScore(a, b) {
  const days = Math.abs(new Date(a.eventDate) - new Date(b.eventDate)) / DAY;
  return Math.max(0, 1 - days / 30);
}

function placeScore(a, b) {
  const la = toNumber(a.latitude), oa = toNumber(a.longitude), lb = toNumber(b.latitude), ob = toNumber(b.longitude);
  if (la != null && oa != null && lb != null && ob != null) return Math.max(0, 1 - distanceKm(la, oa, lb, ob) / 5);
  if (a.areaId && b.areaId) return a.areaId === b.areaId ? 0.7 : 0.1;
  return 0.3; // unknown place: neutral
}

function scorePair(a, b) {
  const text = cosine(vector(a), vector(b));
  const score = 0.6 * text + 0.15 * dateScore(a, b) + 0.15 * placeScore(a, b) + 0.1 * (a.category === b.category ? 1 : 0);
  return { score: Math.round(Math.min(score, 1) * 1000) / 1000, text };
}

// Compare one new item with the opposite kind of items and save the best matches (FR-44)
async function findMatchesFor(item) {
  const opposite = item.itemType === 'lost' ? 'found' : 'lost';
  const from = new Date(new Date(item.eventDate).getTime() - WINDOW_DAYS * DAY);
  const to = new Date(new Date(item.eventDate).getTime() + WINDOW_DAYS * DAY);

  const candidates = await prisma.lostFoundItem.findMany({
    where: {
      itemType: opposite,
      status: 'active',
      category: item.category,
      userId: { not: item.userId }, // never match a person with their own post
      eventDate: { gte: from, lte: to },
    },
    orderBy: { createdAt: 'desc' },
    take: MAX_CANDIDATES,
  });

  const good = candidates
    .map((c) => ({ c, ...scorePair(item, c) }))
    .filter((m) => m.score >= THRESHOLD && m.text >= MIN_TEXT)
    .sort((x, y) => y.score - x.score)
    .slice(0, MAX_MATCHES)
    .map((m) => ({
      lostItemId: item.itemType === 'lost' ? item.id : m.c.id,
      foundItemId: item.itemType === 'found' ? item.id : m.c.id,
      other: m.c,
      score: m.score,
    }));
  if (!good.length) return [];

  const existing = await prisma.lostFoundMatch.findMany({
    where: { OR: good.map((g) => ({ lostItemId: g.lostItemId, foundItemId: g.foundItemId })) },
    select: { lostItemId: true, foundItemId: true },
  });
  const seen = new Set(existing.map((e) => `${e.lostItemId}:${e.foundItemId}`));
  const fresh = good.filter((g) => !seen.has(`${g.lostItemId}:${g.foundItemId}`));
  if (!fresh.length) return [];

  await prisma.lostFoundMatch.createMany({
    data: fresh.map((g) => ({ lostItemId: g.lostItemId, foundItemId: g.foundItemId, similarityScore: g.score })),
    skipDuplicates: true,
  });

  // FR-44: both owners are told about a possible match (a suggestion, not a confirmation)
  const notes = [];
  for (const g of fresh) {
    const base = { type: 'match', relatedType: 'lost_found_item' };
    notes.push({
      ...base, userId: item.userId, relatedId: item.id,
      title: 'Possible match found (suggested)',
      message: `A ${opposite} item "${g.other.itemName}" may match your post. Please check it yourself.`,
    });
    notes.push({
      ...base, userId: g.other.userId, relatedId: g.other.id,
      title: 'Possible match found (suggested)',
      message: `A new ${item.itemType} item "${item.itemName}" may match your post. Please check it yourself.`,
    });
  }
  await prisma.notification.createMany({ data: notes });
  return fresh;
}

async function runForItemId(id) {
  const item = await prisma.lostFoundItem.findUnique({ where: { id } });
  if (!item || item.status !== 'active') return [];
  return findMatchesFor(item);
}

module.exports = { tokenize, cosine, vector, scorePair, findMatchesFor, runForItemId, THRESHOLD, MIN_TEXT };