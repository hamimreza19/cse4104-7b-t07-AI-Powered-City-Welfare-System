const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const prisma = require('../config/prisma');
const { verifyToken } = require('../utils/token');

const authenticate = asyncHandler(async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError('Please log in to continue.', 401, 'UNAUTHORIZED');
  }

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new AppError('Your session has expired. Please log in again.', 401, 'UNAUTHORIZED');
  }

  const user = await prisma.user.findUnique({
    where: { id: Number(payload.sub) },
    select: { id: true, fullName: true, email: true, role: true, isActive: true },
  });
  if (!user) throw new AppError('Your session is no longer valid.', 401, 'UNAUTHORIZED');
  if (!user.isActive) throw new AppError('Your account has been suspended.', 403, 'ACCOUNT_SUSPENDED');

  req.user = user;
  next();
});

// Roles are the lowercase values of the user_role enum: citizen, moderator, administrator
// Usage: router.get('/x', authenticate, authorize('moderator', 'administrator'), controller)
const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return next(new AppError('Please log in to continue.', 401, 'UNAUTHORIZED'));
  if (!roles.includes(req.user.role)) {
    return next(new AppError('You do not have permission to do this.', 403, 'FORBIDDEN'));
  }
  next();
};

// Shortcuts that match your API document (moderator endpoints are also open to administrators)
const citizenOnly = authorize('citizen');
const moderatorUp = authorize('moderator', 'administrator');
const adminOnly = authorize('administrator');

module.exports = { authenticate, authorize, citizenOnly, moderatorUp, adminOnly };