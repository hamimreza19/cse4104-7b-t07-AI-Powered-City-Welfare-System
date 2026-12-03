const AppError = require('../utils/AppError');

// Usage: router.post('/x', validate(schema), controller)
// Validated data is stored in req.validated[source]
const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const message = result.error.issues
      .map((i) => `${i.path.join('.') || 'input'}: ${i.message}`)
      .join('; ');
    return next(new AppError(message, 400, 'VALIDATION_ERROR'));
  }
  req.validated = req.validated || {};
  req.validated[source] = result.data;
  next();
};

module.exports = validate;