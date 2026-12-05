process.env.JWT_SECRET = 'test-secret';
const jwt = require('jsonwebtoken');
const { signToken, verifyToken } = require('../src/utils/token');

test('signs and verifies a token', () => {
  const token = signToken({ id: 5, role: 'ADMIN' });
  const payload = verifyToken(token);
  expect(payload.sub).toBe('5');
  expect(payload.role).toBe('ADMIN');
  expect(payload.exp).toBeGreaterThan(payload.iat);
});

test('rejects a token signed with another secret', () => {
  const bad = jwt.sign({ role: 'ADMIN' }, 'other-secret', { subject: '5' });
  expect(() => verifyToken(bad)).toThrow();
});