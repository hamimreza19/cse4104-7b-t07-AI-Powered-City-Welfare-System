const cron = require('node-cron');
const env = require('../config/env');
const newsService = require('../services/news.service');

// A failing job is logged and never crashes the server
async function run(label, task) {
  try {
    const result = await task();
    console.log(`[job] ${label}:`, result);
  } catch (err) {
    console.error(`[job] ${label} failed:`, err.message);
  }
}

// Times follow Bangladesh time
function start() {
  if (!env.enableJobs) {
    console.log('[jobs] scheduled jobs are off.');
    return [];
  }

  return [
    // every 3 hours: collect new waterlogging news (FR-05)
    cron.schedule('0 */3 * * *', () => run('collect news', newsService.collectNews), {
      timezone: 'Asia/Dhaka',
    }),
    // every night at 02:30: archive old news (FR-10)
    cron.schedule('30 2 * * *', () => run('archive old news', newsService.archiveOldNews), {
      timezone: 'Asia/Dhaka',
    }),
  ];
}

module.exports = { start, run };