const axios = require('axios');
const prisma = require('../config/prisma');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { matchAreas } = require('../utils/newsText');
const { serializeNotice, serializeObservation } = require('../utils/outageSerializers');

const NOTICE_INCLUDE = {
  authority: { select: { name: true, type: true } },
  area: { select: { nameEn: true, nameBn: true } },
};
const AREA_NAMES = { select: { nameEn: true, nameBn: true } };

// Rules for citizen observations (FR-21, FR-23)
const OBSERVATION_WINDOW_HOURS = 3; // older observations are no longer shown
const CLUSTER_MIN_PEOPLE = 3; // this many different people in one area = "probable outage"
const HOUR_MS = 60 * 60 * 1000;

// Prisma "where" for each notice status
const STATUS_WHERE = {
  draft: { publishedAt: null, isCancelled: false },
  published: { publishedAt: { not: null }, isCancelled: false, restoredAt: null },
  cancelled: { isCancelled: true },
  restored: { isCancelled: false, restoredAt: { not: null } },
};

// Time written in alerts, in Bangladesh time
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Dhaka',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// ---------------------------------------------------------------- helpers

async function loadNotice(id) {
  const notice = await prisma.outageNotice.findUnique({ where: { id }, include: NOTICE_INCLUDE });
  if (!notice) throw new AppError('Outage notice not found.', 404, 'NOT_FOUND');
  return notice;
}

// An outage notice must come from an electricity authority in a known area
async function checkReferences(authorityId, areaId) {
  const [authority, area] = await Promise.all([
    prisma.authority.findUnique({ where: { id: authorityId }, select: { id: true, type: true } }),
    prisma.area.findUnique({ where: { id: areaId }, select: { id: true } }),
  ]);
  if (!authority) throw new AppError('Authority not found.', 404, 'AUTHORITY_NOT_FOUND');
  if (authority.type !== 'electricity') {
    throw new AppError('The authority must be an electricity authority.', 400, 'INVALID_AUTHORITY');
  }
  if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');
}

const logEntry = (tx, actor, action, id, note) =>
  tx.moderationLog.create({
    data: { actorId: actor.id, action, targetType: 'outage_notice', targetId: id, note: note || null },
  });

// In-app alert for everyone subscribed to the notice's area (FR-22).
// Email delivery is added in Step 12 with the notification module.
async function alertSubscribers(tx, notice, title, message) {
  const subscribers = await tx.areaSubscription.findMany({
    where: { areaId: notice.areaId, topic: 'outage' },
    select: { userId: true },
  });
  if (subscribers.length === 0) return 0;

  await tx.notification.createMany({
    data: subscribers.map((s) => ({
      userId: s.userId,
      type: 'outage_alert',
      title,
      message,
      relatedType: 'outage_notice',
      relatedId: notice.id,
    })),
  });
  return subscribers.length;
}

const areaLabel = (notice) => (notice.area ? notice.area.nameEn : `area #${notice.areaId}`);

// ---------------------------------------------------------------- public search (FR-19)

async function listPublic({ area_id, date, skip, limit }) {
  // Drafts are never public. Cancelled notices stay visible with their status.
  const where = {
    publishedAt: { not: null },
    ...(area_id ? { areaId: area_id } : {}),
    ...(date ? { startTime: { gte: date.from, lte: date.to } } : {}),
  };

  const [rows, total] = await Promise.all([
    prisma.outageNotice.findMany({
      where,
      orderBy: { startTime: date ? 'asc' : 'desc' },
      skip,
      take: limit,
      include: NOTICE_INCLUDE,
    }),
    prisma.outageNotice.count({ where }),
  ]);
  return { items: rows.map(serializeNotice), total };
}

async function getPublic(id) {
  const notice = await loadNotice(id);
  if (!notice.publishedAt) throw new AppError('Outage notice not found.', 404, 'NOT_FOUND');
  return serializeNotice(notice);
}

// ---------------------------------------------------------------- admin: manage notices (FR-18)

async function listManage({ area_id, status, skip, limit }) {
  const where = {
    ...(status ? STATUS_WHERE[status] : {}),
    ...(area_id ? { areaId: area_id } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.outageNotice.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
      include: NOTICE_INCLUDE,
    }),
    prisma.outageNotice.count({ where }),
  ]);
  return { items: rows.map(serializeNotice), total };
}

async function create(actor, input) {
  await checkReferences(input.authority_id, input.area_id);

  const id = await prisma.$transaction(async (tx) => {
    const created = await tx.outageNotice.create({
      data: {
        authorityId: input.authority_id,
        areaId: input.area_id,
        createdById: actor.id,
        startTime: input.start_time,
        durationMinutes: input.duration_minutes,
        reason: input.reason || null,
        source: input.source,
      },
      select: { id: true },
    });
    await logEntry(tx, actor, 'create_outage', created.id, null);
    return created.id;
  });

  return serializeNotice(await loadNotice(id)); // a new notice is a draft
}

async function update(id, actor, input) {
  await loadNotice(id);
  await checkReferences(input.authority_id, input.area_id);

  await prisma.$transaction(async (tx) => {
    // Only a draft can be edited. After publishing, cancel the notice and create a new one,
    // because subscribers were already alerted about the old times.
    const { count } = await tx.outageNotice.updateMany({
      where: { id, publishedAt: null, isCancelled: false },
      data: {
        authorityId: input.authority_id,
        areaId: input.area_id,
        startTime: input.start_time,
        durationMinutes: input.duration_minutes,
        reason: input.reason || null,
        source: input.source,
      },
    });
    if (count === 0) {
      throw new AppError('Only a draft notice can be edited.', 409, 'NOT_EDITABLE');
    }
    await logEntry(tx, actor, 'update_outage', id, null);
  });

  return serializeNotice(await loadNotice(id));
}

async function publish(id, actor) {
  const notice = await loadNotice(id);

  const alertsSent = await prisma.$transaction(async (tx) => {
    // "publishedAt: null" in the condition stops two admins publishing (and alerting) twice
    const { count } = await tx.outageNotice.updateMany({
      where: { id, publishedAt: null, isCancelled: false },
      data: { publishedAt: new Date() },
    });
    if (count === 0) {
      throw new AppError('This notice is already published or was cancelled.', 409, 'NOT_PUBLISHABLE');
    }

    const start = timeFormat.format(new Date(notice.startTime));
    const sent = await alertSubscribers(
      tx,
      notice,
      `Planned power cut in ${areaLabel(notice)}`,
      `Power will be off from ${start} for ${notice.durationMinutes} minute(s).` +
        (notice.reason ? ` Reason: ${notice.reason}.` : '') +
        ` Source: ${notice.source}.`
    );
    await logEntry(tx, actor, 'publish_outage', id, `${sent} alert(s)`);
    return sent;
  });

  return { item: serializeNotice(await loadNotice(id)), alerts_sent: alertsSent };
}

async function cancel(id, actor, reason) {
  const notice = await loadNotice(id);

  const alertsSent = await prisma.$transaction(async (tx) => {
    const { count } = await tx.outageNotice.updateMany({
      where: { id, isCancelled: false, restoredAt: null },
      data: { isCancelled: true },
    });
    if (count === 0) {
      throw new AppError('This notice is already cancelled or finished.', 409, 'NOT_CANCELLABLE');
    }

    // People are only alerted if they were told about the notice before
    let sent = 0;
    if (notice.publishedAt) {
      const start = timeFormat.format(new Date(notice.startTime));
      sent = await alertSubscribers(
        tx,
        notice,
        `Power cut cancelled in ${areaLabel(notice)}`,
        `The planned power cut on ${start} is cancelled. Reason: ${reason}.`
      );
    }
    await logEntry(tx, actor, 'cancel_outage', id, reason);
    return sent;
  });

  return { item: serializeNotice(await loadNotice(id)), alerts_sent: alertsSent };
}

// Marks that electricity is back and tells subscribers (FR-22)
async function restore(id, actor) {
  const notice = await loadNotice(id);

  const alertsSent = await prisma.$transaction(async (tx) => {
    const { count } = await tx.outageNotice.updateMany({
      where: { id, isCancelled: false, restoredAt: null, publishedAt: { not: null } },
      data: { restoredAt: new Date() },
    });
    if (count === 0) {
      throw new AppError('Only a published notice can be marked as restored.', 409, 'NOT_RESTORABLE');
    }

    const sent = await alertSubscribers(
      tx,
      notice,
      `Electricity is back in ${areaLabel(notice)}`,
      'Electricity has been restored in this area.'
    );
    await logEntry(tx, actor, 'restore_outage', id, `${sent} alert(s)`);
    return sent;
  });

  return { item: serializeNotice(await loadNotice(id)), alerts_sent: alertsSent };
}

// ---------------------------------------------------------------- AI help (FR-24)

// The AI only suggests what a notice says. Nothing is saved: the admin checks the
// suggestion and creates the notice by hand.
async function extractFromText(noticeText) {
  if (!env.aiServiceUrl) {
    throw new AppError('The AI service is not configured. Enter the notice by hand.', 503, 'AI_UNAVAILABLE');
  }

  let data;
  try {
    ({ data } = await axios.post(
      `${env.aiServiceUrl}/ai/outage/extract`,
      { notice_text: noticeText },
      { headers: { 'x-api-key': env.aiServiceKey || '' }, timeout: 10000 }
    ));
  } catch (err) {
    console.error('AI outage extraction failed:', err.message);
    throw new AppError('The AI service is not available. Enter the notice by hand.', 503, 'AI_UNAVAILABLE');
  }

  const areas = await prisma.area.findMany({ select: { id: true, nameEn: true, nameBn: true } });
  const matched = matchAreas(data.area || '', areas);

  return {
    suggestion: {
      area: data.area ?? null,
      date: data.date ?? null,
      start: data.start ?? null,
      duration: data.duration ?? null,
      reason: data.reason ?? null,
    },
    area_id: matched.length === 1 ? matched[0].id : null,
    note: 'AI suggestion only. Check every field before creating the notice.',
  };
}

// ---------------------------------------------------------------- citizen observations (FR-20, FR-21, FR-23)

async function createObservation(userId, input) {
  const area = await prisma.area.findUnique({ where: { id: input.area_id }, select: { id: true } });
  if (!area) throw new AppError('Area not found.', 404, 'AREA_NOT_FOUND');

  const created = await prisma.outageObservation.create({
    data: {
      userId,
      areaId: input.area_id,
      latitude: input.lat ?? null,
      longitude: input.lng ?? null,
      description: input.description || null,
      observedAt: input.observed_at,
    },
    include: { area: AREA_NAMES },
  });
  return serializeObservation(created);
}

// Groups recent observations by area. An area becomes a "probable outage" when several
// DIFFERENT people reported it, so one person cannot create a cluster alone.
function buildClusters(rows) {
  const byArea = new Map();
  for (const row of rows) {
    const entry = byArea.get(row.areaId) || {
      area_id: row.areaId,
      area: row.area ? { name_en: row.area.nameEn, name_bn: row.area.nameBn } : null,
      count: 0,
      people: new Set(),
      first_at: row.observedAt,
      last_at: row.observedAt,
    };
    entry.count += 1;
    entry.people.add(row.userId);
    if (row.observedAt < entry.first_at) entry.first_at = row.observedAt;
    if (row.observedAt > entry.last_at) entry.last_at = row.observedAt;
    byArea.set(row.areaId, entry);
  }

  return [...byArea.values()]
    .map(({ people, ...rest }) => ({
      ...rest,
      distinct_reporters: people.size,
      probable_outage: people.size >= CLUSTER_MIN_PEOPLE,
    }))
    .sort((a, b) => b.distinct_reporters - a.distinct_reporters || b.count - a.count);
}

async function listObservations({ area_id, skip, limit }) {
  const since = new Date(Date.now() - OBSERVATION_WINDOW_HOURS * HOUR_MS);
  const where = { observedAt: { gte: since }, ...(area_id ? { areaId: area_id } : {}) };

  const [rows, total, clusterRows] = await Promise.all([
    prisma.outageObservation.findMany({
      where,
      orderBy: { observedAt: 'desc' },
      skip,
      take: limit,
      include: { area: AREA_NAMES },
    }),
    prisma.outageObservation.count({ where }),
    prisma.outageObservation.findMany({
      where,
      take: 2000,
      select: { areaId: true, userId: true, observedAt: true, area: AREA_NAMES },
    }),
  ]);

  return {
    items: rows.map(serializeObservation),
    total,
    clusters: buildClusters(clusterRows),
    window_hours: OBSERVATION_WINDOW_HOURS,
  };
}

// ---------------------------------------------------------------- recurring patterns (FR-24)

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const PATTERN_DAYS = 90;
const PATTERN_MIN_RECORDS = 5;

// Bangladesh has no daylight saving, so local time is UTC + 6 hours
const dhaka = (date) => new Date(new Date(date).getTime() + 6 * HOUR_MS);

async function patterns({ area_id }) {
  const since = new Date(Date.now() - PATTERN_DAYS * 24 * HOUR_MS);
  const areaFilter = area_id ? { areaId: area_id } : {};

  const [notices, observations] = await Promise.all([
    prisma.outageNotice.findMany({
      where: { ...areaFilter, publishedAt: { not: null }, isCancelled: false, startTime: { gte: since } },
      select: { startTime: true, durationMinutes: true },
      take: 2000,
    }),
    prisma.outageObservation.findMany({
      where: { ...areaFilter, observedAt: { gte: since } },
      select: { observedAt: true },
      take: 2000,
    }),
  ]);

  const times = [...notices.map((n) => n.startTime), ...observations.map((o) => o.observedAt)];
  const byWeekday = new Array(7).fill(0);
  const byHour = new Array(24).fill(0);
  for (const t of times) {
    const local = dhaka(t);
    byWeekday[local.getUTCDay()] += 1;
    byHour[local.getUTCHours()] += 1;
  }

  const top = (arr) => {
    const max = Math.max(...arr);
    return max > 0 ? arr.indexOf(max) : null;
  };
  const durations = notices.map((n) => n.durationMinutes);
  const topDay = top(byWeekday);
  const topHour = top(byHour);

  return {
    suggestion: true,
    method: 'statistics on past records',
    area_id: area_id ?? null,
    period_days: PATTERN_DAYS,
    records: { notices: notices.length, observations: observations.length },
    enough_data: times.length >= PATTERN_MIN_RECORDS,
    most_common_weekday: topDay === null ? null : WEEKDAYS[topDay],
    most_common_hour: topHour === null ? null : topHour, // 0-23, Bangladesh time
    average_duration_minutes: durations.length
      ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
      : null,
    by_weekday: WEEKDAYS.map((name, i) => ({ day: name, count: byWeekday[i] })),
    by_hour: byHour.map((count, hour) => ({ hour, count })),
    disclaimer: 'Based on past records only. This is not an outage schedule and does not predict outages.',
  };
}

module.exports = {
  listPublic,
  getPublic,
  listManage,
  create,
  update,
  publish,
  cancel,
  restore,
  extractFromText,
  createObservation,
  listObservations,
  patterns,
};