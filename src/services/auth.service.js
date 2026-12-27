const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { signToken } = require('../utils/token');
const { serializeUser } = require('../utils/serializers');

// Compared when the email is unknown, so the response time doesn't reveal which emails exist
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

async function register({ full_name, email, password, phone, language }) {
  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) throw new AppError('This email address is already registered.', 409, 'EMAIL_EXISTS');

  const passwordHash = await bcrypt.hash(password, env.bcryptSaltRounds);

  try {
    // The role is never taken from the request: new accounts are always "citizen"
    return await prisma.user.create({
      data: {
        fullName: full_name,
        email,
        passwordHash,
        phone: phone || null,
        preferredLanguage: language || 'en',
        role: 'citizen',
      },
      select: { id: true },
    });
  } catch (err) {
    if (err.code === 'P2002') {
      throw new AppError('This email address is already registered.', 409, 'EMAIL_EXISTS');
    }
    throw err;
  }
}

async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !passwordOk) {
    throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
  }
  if (!user.isActive) {
    throw new AppError('Your account has been suspended.', 403, 'ACCOUNT_SUSPENDED');
  }

  return {
    token: signToken(user),
    user: { id: user.id, name: user.fullName, role: user.role },
  };
}

// passwordHash and phone are never selected (private, NFR-11)
async function getMe(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      preferredLanguage: true,
      createdAt: true,
    },
  });
  if (!user) return null;

  // Named fields only, so a private column can never leak. Same shape as /users/profile
  // (snake_case, "language"), but without the phone number.
  return serializeUser(user);
}

module.exports = { register, login, getMe };