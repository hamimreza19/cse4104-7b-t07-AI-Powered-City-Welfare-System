const express = require('express');
const request = require('supertest');
const { createLimiter } = require('../src/middleware/rateLimiter');
const errorHandler = require('../src/middleware/errorHandler');

const app = express();
app.use(createLimiter({ windowMs: 60000, limit: 2 }));
app.get('/t', (req, res) => res.json({ success: true }));
app.use(errorHandler);

test('blocks the third request with 429', async () => {
  await request(app).get('/t');
  await request(app).get('/t');
  const r = await request(app).get('/t');
  expect(r.status).toBe(429);
  expect(r.body.code).toBe('RATE_LIMITED');
});