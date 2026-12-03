const express = require('express');
const request = require('supertest');
const { z } = require('zod');
const validate = require('../src/middleware/validate');
const errorHandler = require('../src/middleware/errorHandler');

const app = express();
app.use(express.json());
app.post(
  '/t',
  validate(z.object({ email: z.string().email() })),
  (req, res) => res.json({ success: true, data: req.validated.body })
);
app.use(errorHandler);

test('rejects invalid input with the standard error format', async () => {
  const r = await request(app).post('/t').send({ email: 'nope' });
  expect(r.status).toBe(400);
  expect(r.body.success).toBe(false);
  expect(r.body.code).toBe('VALIDATION_ERROR');
});

test('accepts valid input', async () => {
  const r = await request(app).post('/t').send({ email: 'a@b.com' });
  expect(r.status).toBe(200);
});