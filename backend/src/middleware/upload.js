const multer = require('multer');
const sharp = require('sharp');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const storage = require('../services/storage.service');

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_FORMATS = ['jpeg', 'png', 'webp'];
const MAX_MB = 5;

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 5 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.includes(file.mimetype)) {
      return cb(new AppError('Only JPG, PNG or WebP images are allowed.', 400, 'INVALID_FILE'));
    }
    cb(null, true);
  },
});
async function cleanImage(buffer) {
  let meta;
  try {
    meta = await sharp(buffer).metadata();
  } catch {
    throw new AppError('The uploaded file is not a valid image.', 400, 'INVALID_FILE');
  }
  if (!ALLOWED_FORMATS.includes(meta.format)) {
    throw new AppError('Only JPG, PNG or WebP images are allowed.', 400, 'INVALID_FILE');
  }
  return sharp(buffer)
    .rotate()
    .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
}

const processImages = asyncHandler(async (req, res, next) => {
  const files = req.files || (req.file ? [req.file] : []);
  req.images = []; // array of saved image URLs
  for (const f of files) {
    const clean = await cleanImage(f.buffer);
    req.images.push(await storage.saveImage(clean, 'jpg'));
  }
  next();
});
const uploadImages = (field = 'photos', max = 5) => [parser.array(field, max), processImages];
const uploadSingle = (field = 'photo') => [parser.single(field), processImages];

module.exports = { uploadImages, uploadSingle };