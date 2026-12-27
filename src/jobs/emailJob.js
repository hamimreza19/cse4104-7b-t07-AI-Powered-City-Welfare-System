const email = require('../services/email.service');

const EVERY_MS = 60 * 1000;
let timer = null;
let running = false;

async function tick() {
  if (running) return; // never let two runs overlap
  running = true;
  try {
    await email.deliverPending();
  } catch (err) {
    console.warn('Email job failed:', err.message);
  } finally {
    running = false;
  }
}

function start() {
  if (timer || !email.isEnabled()) return false; // nothing to do without SMTP settings
  timer = setInterval(tick, EVERY_MS);
  timer.unref(); // the job must not keep the process alive
  return true;
}

function stop() {
  if (timer) clearInterval(timer);
  timer = null;
}

module.exports = { start, stop, tick };