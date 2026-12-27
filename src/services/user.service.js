const prisma = require('../config/prisma');
const AppError = require('../utils/AppError');
const { serializeUser } = require('../utils/serializers');

// passwordHash is never selected
const PROFILE_SELECT = {
  id: true,
  fullName: true,
  email: true,
  phone: true,
  role: true,
  preferredLanguage: true,
  createdAt: true,
};

async function getProfile(userId) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: PROFILE_SELECT });
  if (!user) throw new AppError('Account not found.', 404, 'NOT_FOUND');
  return serializeUser(user, { withPhone: true });
}

async function updateProfile(userId, input) {
  // Build the update from the three allowed fields only (no mass assignment)
  const data = {};
  if (input.full_name !== undefined) data.fullName = input.full_name;
  if (input.language !== undefined) data.preferredLanguage = input.language;
  if (input.phone !== undefined) data.phone = input.phone || null;

  const user = await prisma.user.update({ where: { id: userId }, data, select: PROFILE_SELECT });
  return serializeUser(user, { withPhone: true });
}

// ---------- my submissions (reports and posts made by this citizen) ----------

const short = (text, max = 80) => (text && text.length > max ? `${text.slice(0, max - 1)}…` : text);

// Each module keeps its own status values (see the ER diagram enums)
const STATUS_BY_TYPE = {
  waterlogging: ['pending', 'verified', 'rejected'],
  outage: [], // outage observations have no status: they are always "unconfirmed"
  city_report: ['submitted', 'under_review', 'forwarded', 'in_progress', 'resolved'],
  item: ['active', 'claimed', 'returned', 'removed'],
};

const SOURCES = {
  waterlogging: {
    find: (where, take) =>
      prisma.waterloggingReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        select: { id: true, description: true, status: true, areaId: true, createdAt: true },
      }),
    count: (where) => prisma.waterloggingReport.count({ where }),
    map: (r) => ({
      type: 'waterlogging',
      id: r.id,
      title: short(r.description),
      status: r.status,
      area_id: r.areaId,
      created_at: r.createdAt,
    }),
  },
  outage: {
    find: (where, take) =>
      prisma.outageObservation.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        select: { id: true, description: true, areaId: true, createdAt: true },
      }),
    count: (where) => prisma.outageObservation.count({ where }),
    map: (r) => ({
      type: 'outage',
      id: r.id,
      title: short(r.description) || 'Power outage observation',
      status: 'unconfirmed',
      area_id: r.areaId,
      created_at: r.createdAt,
    }),
  },
  city_report: {
    find: (where, take) =>
      prisma.cityReport.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        select: { id: true, description: true, status: true, areaId: true, createdAt: true },
      }),
    count: (where) => prisma.cityReport.count({ where }),
    map: (r) => ({
      type: 'city_report',
      id: r.id,
      title: short(r.description),
      status: r.status,
      area_id: r.areaId,
      created_at: r.createdAt,
    }),
  },
  item: {
    find: (where, take) =>
      prisma.lostFoundItem.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take,
        select: { id: true, itemType: true, itemName: true, status: true, areaId: true, createdAt: true },
      }),
    count: (where) => prisma.lostFoundItem.count({ where }),
    map: (r) => ({
      type: 'item',
      id: r.id,
      title: `${r.itemType === 'lost' ? 'Lost' : 'Found'}: ${r.itemName}`,
      status: r.status,
      area_id: r.areaId,
      created_at: r.createdAt,
    }),
  },
};

async function listSubmissions(userId, { type, status, skip, limit }) {
  let types = type ? [type] : Object.keys(SOURCES);

  if (status) {
    if (type && !STATUS_BY_TYPE[type].includes(status)) {
      throw new AppError('status is not valid for this type.', 400, 'VALIDATION_ERROR');
    }
    // keep only the modules that use this status value
    types = types.filter((t) => STATUS_BY_TYPE[t].includes(status));
  }

  // Newest first across all modules: take enough rows from each, merge, then cut the page
  const take = skip + limit;
  const parts = await Promise.all(
    types.map(async (t) => {
      const source = SOURCES[t];
      const where = { userId, ...(status ? { status } : {}) };
      const [rows, total] = await Promise.all([source.find(where, take), source.count(where)]);
      return { rows: rows.map(source.map), total };
    })
  );

  const total = parts.reduce((sum, p) => sum + p.total, 0);
  const items = parts
    .flatMap((p) => p.rows)
    .sort(
      (a, b) =>
        new Date(b.created_at) - new Date(a.created_at) ||
        a.type.localeCompare(b.type) ||
        b.id - a.id
    )
    .slice(skip, skip + limit);

  return { items, total };
}

module.exports = { getProfile, updateProfile, listSubmissions };