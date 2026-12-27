const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { getPagination, paginated } = require('../utils/pagination');
const { guessAreaId } = require('../utils/nearestArea');
const { serializeItem } = require('../utils/lostFoundSerializers');
const matching = require('./matching.service');

const AREA = { select: { id: true, nameEn: true, nameBn: true } };
const isModerator = (u) => Boolean(u) && (u.role === 'moderator' || u.role === 'administrator');
const day = (s) => new Date(`${s}T00:00:00Z`); // the event_date column is a plain date

// Matching runs after the response is sent. A failure only means no suggestion is made.
function queueMatching(itemId) {
  setImmediate(() => {
    matching.runForItemId(itemId).catch((err) => console.warn('Matching failed:', err.message));
  });
}

// FR-34: post a lost or found item. At least one photo is required.
async function createItem(userId, body, images = []) {
  if (!images[0]) throw new AppError('A photo of the item is required.', 400, 'PHOTO_REQUIRED');

  let areaId = body.area_id ?? null;
  if (areaId) {
    const area = await prisma.area.findUnique({ where: { id: areaId }, select: { id: true } });
    if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');
  } else if (body.lat !== undefined) {
    areaId = await guessAreaId(prisma, body.lat, body.lng);
  }

  const item = await prisma.lostFoundItem.create({
    data: {
      userId,
      areaId,
      itemType: body.item_type,
      itemName: body.item_name,
      category: body.category,
      description: body.description,
      photoUrl: images[0],
      eventDate: day(body.date),
      latitude: body.lat ?? null,
      longitude: body.lng ?? null,
      status: 'active',
      verificationQuestion: body.verification_question ?? null,
      gdNumber: body.gd_number ?? null,
      gdPoliceStation: body.gd_police_station ?? null,
      gdDate: body.gd_date ? day(body.gd_date) : null,
    },
    include: { area: AREA },
  });

  queueMatching(item.id);
  return serializeItem(item, { owner: true });
}

// FR-38 to FR-40: public search, filters and pagination. Only active posts are listed.
async function listItems(query) {
  const { page, limit, skip } = getPagination(query);
  const where = { status: 'active' };
  if (query.type) where.itemType = query.type;
  if (query.category) where.category = query.category;
  if (query.area_id) where.areaId = query.area_id;
  if (query.from || query.to) {
    where.eventDate = {};
    if (query.from) where.eventDate.gte = day(query.from);
    if (query.to) where.eventDate.lte = day(query.to);
  }
  if (query.q) {
    where.OR = [
      { itemName: { contains: query.q, mode: 'insensitive' } },
      { description: { contains: query.q, mode: 'insensitive' } },
    ];
  }

  const [items, total] = await Promise.all([
    prisma.lostFoundItem.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: limit, include: { area: AREA } }),
    prisma.lostFoundItem.count({ where }),
  ]);
  return paginated(items.map((i) => serializeItem(i)), total, page, limit);
}

async function loadItem(id) {
  const item = await prisma.lostFoundItem.findUnique({ where: { id }, include: { area: AREA, user: { select: { id: true, fullName: true } } } });
  if (!item) throw new AppError('Item not found.', 404, 'ITEM_NOT_FOUND');
  return item;
}

// Anyone can open a post. The owner also sees GD details and the suggested matches (FR-43, FR-56).
async function getItem(viewer, id) {
  const item = await loadItem(id);
  const moderator = isModerator(viewer);
  if (item.status === 'removed' && !moderator) throw new AppError('Item not found.', 404, 'ITEM_NOT_FOUND');

  const owner = Boolean(viewer) && viewer.id === item.userId;
  const out = serializeItem(item, { owner, moderator });
  if (owner) out.suggested_matches = await matchesFor(item.id);
  return out;
}

function mustOwn(user, item) {
  if (item.userId !== user.id) throw new AppError('You can only change your own posts.', 403, 'FORBIDDEN');
}

// FR-37: edit own post
async function updateItem(user, id, body, images = []) {
  const item = await loadItem(id);
  mustOwn(user, item);
  if (item.status !== 'active') throw new AppError('Only an active post can be edited.', 409, 'ITEM_NOT_ACTIVE');

  const wantsGd = body.gd_number || body.gd_police_station || body.gd_date;
  if (item.itemType === 'found' && wantsGd) throw new AppError('GD details are only for lost items.', 400, 'VALIDATION_ERROR');
  if (item.itemType === 'lost' && body.verification_question) {
    throw new AppError('Only found items can have a verification question.', 400, 'VALIDATION_ERROR');
  }
  if (body.area_id) {
    const area = await prisma.area.findUnique({ where: { id: body.area_id }, select: { id: true } });
    if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');
  }

  const data = {};
  if (body.item_name !== undefined) data.itemName = body.item_name;
  if (body.category !== undefined) data.category = body.category;
  if (body.description !== undefined) data.description = body.description;
  if (body.date !== undefined) data.eventDate = day(body.date);
  if (body.lat !== undefined) { data.latitude = body.lat; data.longitude = body.lng; }
  if (body.area_id !== undefined) data.areaId = body.area_id;
  if (body.verification_question !== undefined) data.verificationQuestion = body.verification_question;
  if (body.gd_number !== undefined) data.gdNumber = body.gd_number;
  if (body.gd_police_station !== undefined) data.gdPoliceStation = body.gd_police_station;
  if (body.gd_date !== undefined) data.gdDate = day(body.gd_date);
  if (images[0]) data.photoUrl = images[0];
  if (!Object.keys(data).length) throw new AppError('Send at least one field to change.', 400, 'VALIDATION_ERROR');

  const updated = await prisma.lostFoundItem.update({ where: { id }, data, include: { area: AREA } });
  return serializeItem(updated, { owner: true });
}

// FR-37 / FR-51: close own post (the item is back with its owner)
async function closeItem(user, id) {
  const item = await loadItem(id);
  mustOwn(user, item);
  if (!['active', 'claimed'].includes(item.status)) throw new AppError('This post is already closed.', 409, 'ITEM_NOT_ACTIVE');
  const updated = await prisma.lostFoundItem.update({ where: { id }, data: { status: 'returned' }, include: { area: AREA } });
  return serializeItem(updated, { owner: true });
}

// FR-37: delete own post. The row is kept (status "removed") so claims and the audit trail stay intact.
async function deleteItem(user, id) {
  const item = await loadItem(id);
  mustOwn(user, item);
  if (item.status === 'removed') throw new AppError('Item not found.', 404, 'ITEM_NOT_FOUND');
  await prisma.lostFoundItem.update({ where: { id }, data: { status: 'removed' } });
}

// The other side of each saved match. These are suggestions only (FR-43, NFR-30).
async function matchesFor(itemId) {
  const rows = await prisma.lostFoundMatch.findMany({
    where: { OR: [{ lostItemId: itemId }, { foundItemId: itemId }] },
    include: { lostItem: { include: { area: AREA } }, foundItem: { include: { area: AREA } } },
    orderBy: { similarityScore: 'desc' },
    take: 20,
  });
  return rows
    .map((m) => ({ other: m.lostItemId === itemId ? m.foundItem : m.lostItem, score: Number(m.similarityScore) }))
    .filter((m) => m.other.status === 'active')
    .map((m) => ({
      label: 'Suggested match',
      score: m.score,
      note: 'This is only a suggestion. You must confirm ownership yourself.',
      item: serializeItem(m.other),
    }));
}

async function listMatches(user, id) {
  const item = await loadItem(id);
  mustOwn(user, item);
  return matchesFor(id);
}

module.exports = { createItem, listItems, getItem, updateItem, closeItem, deleteItem, listMatches, queueMatching };