const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');

const register = asyncHandler(async (req, res) => {
  const user = await authService.register(req.validated.body);
  res.status(201).json({
    success: true,
    message: 'Account created successfully. Please log in.',
    data: { id: user.id },
  });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.validated.body);
  res.json({ success: true, message: 'Logged in successfully.', data: result });
});

// JWTs are stateless: the frontend deletes its stored token. The server just confirms.
const logout = (req, res) => {
  res.json({ success: true, message: 'Logged out successfully.' });
};

const me = asyncHandler(async (req, res) => {
  const user = await authService.getMe(req.user.id);
  res.json({ success: true, data: user });
});

module.exports = { register, login, logout, me };