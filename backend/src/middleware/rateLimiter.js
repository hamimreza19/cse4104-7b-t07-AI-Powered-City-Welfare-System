const rateLimit = require('express-rate-limit');
const AppError = require('../utils/AppError');

const createLimiter = ({ windowMs, limit, message }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res, next) =>
      next(new AppError(message || 'Too many requests. Please try again later.', 429, 'RATE_LIMITED')),
  });
const apiLimiter = createLimiter({ windowMs: 15 * 60 * 1000, limit: 300 });
const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: 'Too many attempts. Please wait a few minutes and try again.',
});
module.exports = { createLimiter, apiLimiter, authLimiter };