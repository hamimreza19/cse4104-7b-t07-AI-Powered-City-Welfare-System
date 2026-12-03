const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const uploadDir = path.join(process.cwd(), 'uploads');

async function saveImage(buffer, ext = 'jpg') {
  await fs.mkdir(uploadDir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  await fs.writeFile(path.join(uploadDir, name), buffer);
  return `/uploads/${name}`;
}

module.exports = { saveImage, uploadDir };