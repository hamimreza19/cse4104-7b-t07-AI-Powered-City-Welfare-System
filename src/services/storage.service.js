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

async function deleteImages(urls) {
  const files = [...new Set(urls)]
    .map((url) => {
      if (typeof url !== 'string') return null;
      const match = /^\/uploads\/(\d+-[a-f0-9]{12}\.jpg)$/.exec(url);
      return match ? { url, path: path.join(uploadDir, match[1]) } : null;
    })
    .filter(Boolean);
  const results = await Promise.allSettled(files.map(({ path: filePath }) => fs.rm(filePath, { force: true })));
  return {
    deleted: results.filter((result) => result.status === 'fulfilled').length,
    failed: results.flatMap((result, index) => result.status === 'rejected' ? [files[index].url] : []),
  };
}

module.exports = { saveImage, deleteImages, uploadDir };