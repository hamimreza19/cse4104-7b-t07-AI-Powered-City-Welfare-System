process.env.JWT_SECRET = 'test-secret';

jest.mock('../src/config/prisma', () => {
  const m = {
    area: { findMany: jest.fn(), findUnique: jest.fn() },
    authority: { findUnique: jest.fn() },
    notification: { create: jest.fn() },
    moderationLog: { create: jest.fn() },
    cityReportUpdate: { create: jest.fn() },
    cityReport: {
      create: jest.fn(), findMany: jest.fn(), count: jest.fn(), findUnique: jest.fn(), update: jest.fn(), groupBy: jest.fn(),
    },
  };
  m.$transaction = jest.fn((fn) => fn(m));
  return m;
});
jest.mock('../src/services/gemini.service');

const prisma = require('../src/config/prisma');
const gemini = require('../src/services/gemini.service');
const service = require('../src/services/cityReport.service');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((fn) => fn(prisma));
  gemini.isEnabled.mockReturnValue(false);
});

const row = (o = {}) => ({
  id: 1, userId: 9, areaId: 2, category: 'other', description: 'Garbage pile', photoUrl: '/uploads/a.jpg',
  latitude: '22.810000', longitude: '89.550000', status: 'submitted', forwardedToId: null, aiCategory: null,
  aiSummary: null, aiSeverity: null, isSpam: false, createdAt: new Date('2026-12-05'),
  area: { id: 2, nameEn: 'Boyra', nameBn: null }, forwardedTo: null, user: { id: 9, fullName: 'Rahim' }, ...o,
});
const body = { description: 'Garbage pile near the gate', lat: 22.81, lng: 89.55 };
const citizen = { id: 9, role: 'citizen' };
const mod = { id: 2, role: 'moderator' };

describe('createReport', () => {
  test('400 without a photo and nothing is saved', async () => {
    await expect(service.createReport(9, body, [])).rejects.toMatchObject({ status: 400, code: 'PHOTO_REQUIRED' });
    expect(prisma.cityReport.create).not.toHaveBeenCalled();
  });

  test('saves as submitted with category "other", hides AI fields from the citizen', async () => {
    prisma.area.findMany.mockResolvedValue([{ id: 2, latitude: '22.811', longitude: '89.551' }]);
    prisma.cityReport.create.mockResolvedValue(row());
    const r = await service.createReport(9, body, ['/uploads/a.jpg']);
    expect(prisma.cityReport.create.mock.calls[0][0].data).toMatchObject({
      userId: 9, areaId: 2, category: 'other', status: 'submitted', photoUrl: '/uploads/a.jpg',
    });
    expect(r.status_label).toBe('Submitted');
    expect(r).not.toHaveProperty('ai_suggestion');
    expect(r).not.toHaveProperty('is_spam');
  });

  test('works with the AI switched off: the report is still saved and no analysis is queued', async () => {
    jest.useFakeTimers();
    prisma.area.findMany.mockResolvedValue([]);
    prisma.cityReport.create.mockResolvedValue(row());
    await service.createReport(9, body, ['/uploads/a.jpg']);
    jest.runAllTimers();
    expect(gemini.analyzeCityReport).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  test('queues Gemini after saving and a Gemini crash does not break anything', async () => {
    gemini.isEnabled.mockReturnValue(true);
    prisma.area.findMany.mockResolvedValue([]);
    prisma.cityReport.create.mockResolvedValue(row());
    prisma.cityReport.findUnique.mockResolvedValue(row());
    gemini.analyzeCityReport.mockRejectedValue(new Error('boom'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await service.createReport(9, body, ['/uploads/a.jpg']);
    expect(r.status).toBe('submitted');
    await new Promise((res) => setImmediate(res));
    await new Promise((res) => setImmediate(res));
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});

describe('runAnalysis', () => {
  test('stores suggestions in the ai_* columns only, never in category', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    gemini.analyzeCityReport.mockResolvedValue({ category: 'garbage', summary: 'Waste on the street.', severity: 'medium' });
    prisma.cityReport.update.mockResolvedValue(row());
    await service.runAnalysis(1);
    expect(prisma.cityReport.update.mock.calls[0][0].data).toEqual({
      aiCategory: 'garbage', aiSummary: 'Waste on the street.', aiSeverity: 'medium',
    });
  });
  test('leaves the report untouched when Gemini gives nothing', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    gemini.analyzeCityReport.mockResolvedValue(null);
    expect(await service.runAnalysis(1)).toBeNull();
    expect(prisma.cityReport.update).not.toHaveBeenCalled();
  });
});

describe('listReports', () => {
  test('a citizen only gets own reports', async () => {
    prisma.cityReport.findMany.mockResolvedValue([row()]);
    prisma.cityReport.count.mockResolvedValue(1);
    await service.listReports(citizen, { status: 'submitted' });
    expect(prisma.cityReport.findMany.mock.calls[0][0].where).toEqual({ userId: 9, status: 'submitted' });
  });
  test('a moderator sees everyone except spam, with AI suggestion and reporter', async () => {
    prisma.cityReport.findMany.mockResolvedValue([row({ aiCategory: 'garbage', aiSummary: 'S', aiSeverity: 'low' })]);
    prisma.cityReport.count.mockResolvedValue(30);
    const r = await service.listReports(mod, { page: '2', limit: '10', category: 'garbage', area_id: 2 });
    const q = prisma.cityReport.findMany.mock.calls[0][0];
    expect(q.where).toEqual({ isSpam: false, category: 'garbage', areaId: 2 });
    expect(q.skip).toBe(10);
    expect(r.pagination.totalPages).toBe(3);
    expect(r.data[0].ai_suggestion).toEqual({ label: 'Suggested by AI', category: 'garbage', summary: 'S', severity: 'low' });
    expect(r.data[0].reporter.full_name).toBe('Rahim');
  });
  test('include_spam shows removed reports to moderators', async () => {
    prisma.cityReport.findMany.mockResolvedValue([]);
    prisma.cityReport.count.mockResolvedValue(0);
    await service.listReports(mod, { include_spam: true });
    expect(prisma.cityReport.findMany.mock.calls[0][0].where).toEqual({});
  });
});

describe('getReport', () => {
  test('owner sees the timeline; someone else gets 404', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({
      updates: [{ id: 1, newStatus: 'under_review', note: 'Checking', proofPhotoUrl: null, createdAt: new Date('2026-12-06') }],
    }));
    const r = await service.getReport(citizen, 1);
    expect(r.timeline[0]).toMatchObject({ status: 'under_review', label: 'Under review' });
    expect(r).not.toHaveProperty('ai_suggestion');
    await expect(service.getReport({ id: 77, role: 'citizen' }, 1)).rejects.toMatchObject({ status: 404 });
  });
  test('moderator also gets possible duplicates (same place, same category)', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({ updates: [] }));
    prisma.cityReport.findMany.mockResolvedValue([{ id: 5 }, { id: 8 }]);
    const r = await service.getReport(mod, 1);
    expect(r.possible_duplicate_ids).toEqual([5, 8]);
    const w = prisma.cityReport.findMany.mock.calls[0][0].where;
    expect(w).toMatchObject({ id: { not: 1 }, category: 'other', isSpam: false });
    expect(w.latitude.gte).toBeCloseTo(22.809, 5);
  });
  test('404 for a missing report', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(null);
    await expect(service.getReport(mod, 99)).rejects.toMatchObject({ status: 404 });
  });
});

describe('status flow', () => {
  test('submitted -> under_review writes timeline, audit log and a notification', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    prisma.cityReport.update.mockResolvedValue(row({ status: 'under_review' }));
    const r = await service.updateStatus(2, 1, { status: 'under_review' }, undefined);
    expect(r.status).toBe('under_review');
    expect(prisma.cityReportUpdate.create.mock.calls[0][0].data).toMatchObject({ reportId: 1, updatedById: 2, newStatus: 'under_review' });
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ action: 'status_change', note: 'submitted -> under_review' });
    expect(prisma.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 9, type: 'report_update', relatedId: 1 });
  });

  test('cannot skip steps: submitted -> resolved is 409', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    await expect(service.updateStatus(2, 1, { status: 'resolved', note: 'Fixed it' }, '/uploads/p.jpg'))
      .rejects.toMatchObject({ status: 409, code: 'INVALID_STATUS_FLOW' });
    expect(prisma.cityReport.update).not.toHaveBeenCalled();
  });

  test('under_review -> in_progress is blocked until the report is forwarded', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({ status: 'under_review' }));
    await expect(service.updateStatus(2, 1, { status: 'in_progress', note: 'Work started' }))
      .rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Forward/) });
  });

  test('resolved needs a proof photo, and stores it on the timeline', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({ status: 'in_progress' }));
    await expect(service.updateStatus(2, 1, { status: 'resolved', note: 'Road repaired' }, undefined))
      .rejects.toMatchObject({ status: 400, code: 'PROOF_REQUIRED' });
    prisma.cityReport.update.mockResolvedValue(row({ status: 'resolved' }));
    await service.updateStatus(2, 1, { status: 'resolved', note: 'Road repaired' }, '/uploads/proof.jpg');
    expect(prisma.cityReportUpdate.create.mock.calls[0][0].data.proofPhotoUrl).toBe('/uploads/proof.jpg');
  });

  test('a resolved report cannot change again; a removed (spam) report cannot change at all', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({ status: 'resolved' }));
    await expect(service.updateStatus(2, 1, { status: 'under_review' })).rejects.toMatchObject({ status: 409 });
    prisma.cityReport.findUnique.mockResolvedValue(row({ isSpam: true }));
    await expect(service.updateStatus(2, 1, { status: 'under_review' })).rejects.toMatchObject({ code: 'REPORT_REMOVED' });
  });
});

describe('forwardReport', () => {
  test('forwards an under_review report to an authority', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({ status: 'under_review' }));
    prisma.authority.findUnique.mockResolvedValue({ id: 2, name: 'Khulna City Corporation' });
    prisma.cityReport.update.mockResolvedValue(row({ status: 'forwarded', forwardedTo: { id: 2, name: 'Khulna City Corporation' } }));
    const r = await service.forwardReport(2, 1, { authority_id: 2 });
    expect(prisma.cityReport.update.mock.calls[0][0].data).toEqual({ status: 'forwarded', forwardedToId: 2 });
    expect(r.forwarded_to).toEqual({ id: 2, name: 'Khulna City Corporation' });
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ action: 'forward', note: 'Khulna City Corporation' });
  });
  test('409 when the report is not under_review yet; 404 for an unknown authority', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    await expect(service.forwardReport(2, 1, { authority_id: 2 })).rejects.toMatchObject({ status: 409 });
    prisma.cityReport.findUnique.mockResolvedValue(row({ status: 'under_review' }));
    prisma.authority.findUnique.mockResolvedValue(null);
    await expect(service.forwardReport(2, 1, { authority_id: 99 })).rejects.toMatchObject({ status: 404 });
  });
});

describe('removeSpam and analyzeAgain', () => {
  test('marks spam, keeps the row, logs the reason', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    prisma.cityReport.update.mockResolvedValue(row());
    await service.removeSpam(2, 1, 'advertisement');
    expect(prisma.cityReport.update.mock.calls[0][0].data).toEqual({ isSpam: true });
    expect(prisma.moderationLog.create.mock.calls[0][0].data).toMatchObject({ action: 'remove_spam', note: 'advertisement' });
  });
  test('removing twice gives 409', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row({ isSpam: true }));
    await expect(service.removeSpam(2, 1)).rejects.toMatchObject({ status: 409 });
  });
  test('analyze says 503 (not a crash) when the AI is off or silent', async () => {
    prisma.cityReport.findUnique.mockResolvedValue(row());
    await expect(service.analyzeAgain(1)).rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE' });
    gemini.isEnabled.mockReturnValue(true);
    gemini.analyzeCityReport.mockResolvedValue(null);
    await expect(service.analyzeAgain(1)).rejects.toMatchObject({ status: 503 });
  });
  test('analyze returns a labelled suggestion with duplicate ids', async () => {
    gemini.isEnabled.mockReturnValue(true);
    prisma.cityReport.findUnique.mockResolvedValue(row());
    gemini.analyzeCityReport.mockResolvedValue({ category: 'pothole', summary: 'Hole.', severity: 'high' });
    prisma.cityReport.update.mockResolvedValue(row({ aiCategory: 'pothole', aiSummary: 'Hole.', aiSeverity: 'high', category: 'pothole' }));
    prisma.cityReport.findMany.mockResolvedValue([{ id: 4 }]);
    const r = await service.analyzeAgain(1);
    expect(r).toEqual({ category: 'pothole', summary: 'Hole.', severity: 'high', duplicate_ids: [4], label: 'Suggested by AI' });
  });
});

describe('summary', () => {
  test('counts per area, status and category, busiest first', async () => {
    prisma.cityReport.groupBy.mockResolvedValue([
      { areaId: 2, category: 'garbage', status: 'submitted', _count: { _all: 3 } },
      { areaId: 2, category: 'pothole', status: 'resolved', _count: { _all: 1 } },
      { areaId: 5, category: 'garbage', status: 'submitted', _count: { _all: 6 } },
    ]);
    prisma.area.findMany.mockResolvedValue([
      { id: 2, nameEn: 'Boyra', nameBn: null }, { id: 5, nameEn: 'Sonadanga', nameBn: null },
    ]);
    const r = await service.summary({});
    expect(r.totals.by_status).toEqual({ submitted: 9, resolved: 1 });
    expect(r.totals.by_category).toEqual({ garbage: 9, pothole: 1 });
    expect(r.areas[0]).toMatchObject({ area: { name_en: 'Sonadanga' }, total: 6, open: 6 });
    expect(r.areas[1]).toMatchObject({ total: 4, open: 3 });
    expect(prisma.cityReport.groupBy.mock.calls[0][0].where).toEqual({ isSpam: false });
  });
});