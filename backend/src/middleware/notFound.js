const AppError = require('../utils/AppError');

module.exports = (req, res, next) => {
  next(new AppError('The requested resource was not found.', 404, 'NOT_FOUND'));
};