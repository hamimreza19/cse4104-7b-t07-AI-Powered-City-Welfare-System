const jwt = require('jsonwebtoken');
const env = require('../config/env');

function requireSecret() {
  if (!env.jwtSecret) throw new Error('JWT_SECRET is missing. Set it in your .env file.');
  return env.jwtSecret;
}

function signToken(user) {
  return jwt.sign({ role: user.role }, requireSecret(), {
    subject: String(user.id),
    expiresIn: env.jwtExpiresIn,
  });
}

function verifyToken(token) {
  return jwt.verify(token, requireSecret());
}

module.exports = { signToken, verifyToken };