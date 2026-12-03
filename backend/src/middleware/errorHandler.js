module.exports = (err, req, res, next) => {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.isOperational
    ? err.message
    : 'Something went wrong. Please try again later.';

  if (err.name === 'MulterError') {
    statusCode = 400;
    code = 'UPLOAD_ERROR';
    message = 'Image is too large (maximum 5 MB) or too many files were sent.';
  }
  if (statusCode >= 500) console.error(err);

  res.status(statusCode).json({ success: false, message, code });
};