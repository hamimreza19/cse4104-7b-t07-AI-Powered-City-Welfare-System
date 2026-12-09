process.env.JWT_SECRET = 'test-secret';
const mockSendMail = jest.fn();
jest.mock('nodemailer', () => ({ createTransport: jest.fn(() => ({ sendMail: mockSendMail })) }));
jest.mock('../src/config/prisma', () => ({ notification: { findMany: jest.fn(), update: jest.fn() } }));

const nodemailer = require('nodemailer');
const prisma = require('../src/config/prisma');
const email = require('../src/services/email.service');
const job = require('../src/jobs/emailJob');

const n = (id, o = {}) => ({ id, type: 'flood_alert', title: 'Flood alert', message: 'Water on <Road> & more', user: { email: `u${id}@e.com` }, ...o });

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  nodemailer.createTransport.mockImplementation(() => ({ sendMail: mockSendMail })); // resetAllMocks clears it
  delete process.env.SMTP_HOST;
});

test('without SMTP settings nothing is queried or sent, and nothing is marked sent', async () => {
  expect(email.isEnabled()).toBe(false);
  expect(await email.deliverPending()).toEqual({ skipped: true, sent: 0, failed: 0 });
  expect(prisma.notification.findMany).not.toHaveBeenCalled();
});

describe('with SMTP settings', () => {
  beforeEach(() => { process.env.SMTP_HOST = 'smtp.example.com'; });

  test('sends only recent, unsent, allowed types to active users and marks them sent', async () => {
    prisma.notification.findMany.mockResolvedValue([n(1), n(2)]);
    mockSendMail.mockResolvedValue({});
    const now = new Date('2026-12-09T10:00:00Z');
    const r = await email.deliverPending(now);
    expect(r).toEqual({ skipped: false, sent: 2, failed: 0 });
    const q = prisma.notification.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ emailSent: false, user: { isActive: true } });
    expect(q.where.type.in).toEqual(expect.arrayContaining(['flood_alert', 'outage_alert', 'claim_update']));
    expect(q.where.createdAt.gte.toISOString()).toBe('2026-12-08T10:00:00.000Z');
    expect(prisma.notification.update.mock.calls.map((c) => c[0])).toEqual([
      { where: { id: 1 }, data: { emailSent: true } }, { where: { id: 2 }, data: { emailSent: true } },
    ]);
    expect(mockSendMail.mock.calls[0][0]).toMatchObject({ to: 'u1@e.com', subject: 'Flood alert' });
  });

  test('one failed email does not stop the rest and stays unsent for a retry', async () => {
    prisma.notification.findMany.mockResolvedValue([n(1), n(2)]);
    mockSendMail.mockRejectedValueOnce(new Error('smtp down')).mockResolvedValueOnce({});
    expect(await email.deliverPending()).toEqual({ skipped: false, sent: 1, failed: 1 });
    expect(prisma.notification.update).toHaveBeenCalledTimes(1);
    expect(prisma.notification.update.mock.calls[0][0].where.id).toBe(2);
  });

  test('the message is HTML-escaped', () => {
    const mail = email.buildMail(n(1));
    expect(mail.html).toContain('&lt;Road&gt; &amp; more');
    expect(mail.html).not.toContain('<Road>');
  });

  test('the job swallows errors, does not overlap runs, and starts only when SMTP is set', async () => {
    prisma.notification.findMany.mockRejectedValue(new Error('db down'));
    await expect(job.tick()).resolves.toBeUndefined();
    expect(job.start()).toBe(true);
    expect(job.start()).toBe(false);
    job.stop();
    delete process.env.SMTP_HOST;
    expect(job.start()).toBe(false);
  });
});