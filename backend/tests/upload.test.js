const express = require('express');
const request = require('supertest');
const sharp = require('sharp');
const { uploadSingle } = require('../src/middleware/upload');
const errorHandler = require('../src/middleware/errorHandler');

const app = express();
app.post('/t', ...uploadSingle('photo'), (req, res) =>
  res.status(201).json({ success: true, images: req.images })
);
app.use(errorHandler);

test('accepts a real image and returns its URL', async () => {
  const png = await sharp({
    create: { width: 20, height: 20, channels: 3, background: 'red' },
  }).png().toBuffer();
  const r = await request(app).post('/t').attach('photo', png, 'a.png');
  expect(r.status).toBe(201);
  expect(r.body.images[0]).toMatch(/^\/uploads\//);
});

test('rejects a fake image (text renamed to .png)', async () => {
  const r = await request(app)
    .post('/t')
    .attach('photo', Buffer.from('not an image'), { filename: 'a.png', contentType: 'image/png' });
  expect(r.status).toBe(400);
  expect(r.body.code).toBe('INVALID_FILE');
});

test('rejects a non-image type', async () => {
  const r = await request(app)
    .post('/t')
    .attach('photo', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
  expect(r.status).toBe(400);
});