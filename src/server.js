const newsJob = require('./jobs/news.job');
const emailJob = require('./jobs/emailJob');
const app = require('./app');
const envModule = require('./config/env');
const env = envModule.env || envModule; // works whichever way env.js exports

const server = app.listen(env.port, () => {
  const newsJobs = newsJob.start();
  if (newsJobs.length) console.log('News jobs started.');
  if (emailJob.start()) console.log('Email job started (every 60 seconds).');
  console.log(`Server running on http://localhost:${env.port}/api/v1`);
});

server.on('error', (err) => {
  console.error('Server error:', err.message);
  process.exit(1);
});