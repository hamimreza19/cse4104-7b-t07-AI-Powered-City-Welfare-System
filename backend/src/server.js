const newsJob = require('./jobs/newsJob');
const emailJob = require('./jobs/emailJob');
const app = require('./app');
const envModule = require('./config/env');
const env = envModule.env || envModule; // works whichever way env.js exports

const server = app.listen(env.port, (err) => {
  if (newsJob.start()) console.log('News job started (every 30 minutes).');
  if (emailJob.start()) 
    console.log('Email job started (every 60 seconds).');
  if (err) {
    console.error('Failed to start server:', err.message);
    process.exit(1);
  }
  console.log(`Server running on http://localhost:${env.port}/api/v1`);
});

server.on('error', (err) => {
  console.error('Server error:', err.message);
  process.exit(1);
});