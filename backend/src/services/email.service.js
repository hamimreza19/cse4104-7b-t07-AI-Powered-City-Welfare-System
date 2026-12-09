const nodemailer = require('nodemailer');
const prisma = require('../config/prisma');

// Email is an extra channel. When SMTP is not configured the system still works: the in-app
// notification is always saved first, and nothing here can make a request fail (NFR-21 style).
const EMAIL_TYPES = ['flood_alert', 'outage_alert', 'claim_update', 'match', 'report_update'];
const MAX_AGE_HOURS = 24; // older notifications are not emailed late
const BATCH = 50;

let transport = null;
const isEnabled = () => Boolean(process.env.SMTP_HOST);

function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function buildMail(n) {
  const from = process.env.EMAIL_FROM || 'Khulna City Welfare <no-reply@localhost>';
  return {
    from,
    to: n.user.email,
    subject: n.title,
    text: `${n.message}\n\n-- Khulna City Welfare System`,
    html: `<p>${esc(n.message)}</p><p style="color:#666">Khulna City Welfare System</p>`,
  };
}

// Send the emails that are still waiting. A failed email stays "not sent" and is tried again on the
// next run (until it is 24 hours old). One failure never stops the others.
async function deliverPending(now = new Date()) {
  if (!isEnabled()) return { skipped: true, sent: 0, failed: 0 };

  const since = new Date(now.getTime() - MAX_AGE_HOURS * 3600 * 1000);
  const pending = await prisma.notification.findMany({
    where: { emailSent: false, type: { in: EMAIL_TYPES }, createdAt: { gte: since }, user: { isActive: true } },
    orderBy: { createdAt: 'asc' },
    take: BATCH,
    include: { user: { select: { email: true } } },
  });

  let sent = 0;
  let failed = 0;
  for (const n of pending) {
    try {
      await getTransport().sendMail(buildMail(n));
      await prisma.notification.update({ where: { id: n.id }, data: { emailSent: true } });
      sent += 1;
    } catch (err) {
      failed += 1;
      console.warn(`Email for notification ${n.id} failed:`, err.message);
    }
  }
  return { skipped: false, sent, failed };
}

module.exports = { deliverPending, isEnabled, buildMail, EMAIL_TYPES };