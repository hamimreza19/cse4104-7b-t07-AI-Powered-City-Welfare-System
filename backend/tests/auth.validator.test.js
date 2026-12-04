const { registerSchema, loginSchema } = require('../src/validators/auth.validator');

test('register: cleans the email and accepts valid input', () => {
  const r = registerSchema.safeParse({
    full_name: ' Hamim Reza ',
    email: ' hamim@email.com ',
    password: 'Secret@123',
    language: 'bn',
  });
  expect(r.success).toBe(true);
  expect(r.data.email).toBe('hamim@email.com');
  expect(r.data.full_name).toBe('Hamim Reza');
  expect(r.data.language).toBe('BN');
});

test('register: rejects a short password', () => {
  const r = registerSchema.safeParse({ full_name: 'Hamim', email: 'a@b.com', password: '123' });
  expect(r.success).toBe(false);
});

test('register: a role sent by the client is dropped', () => {
  const r = registerSchema.safeParse({
    full_name: 'Hamim', email: 'a@b.com', password: 'Secret@123', role: 'ADMIN',
  });
  expect(r.success).toBe(true);
  expect(r.data.role).toBeUndefined();
});

test('login: needs a valid email and a password', () => {
  expect(loginSchema.safeParse({ email: 'x', password: '' }).success).toBe(false);
  expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);
});