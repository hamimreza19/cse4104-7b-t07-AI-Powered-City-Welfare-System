const router = require('express').Router();
const prisma = require('../config/prisma');

router.get('/', async (req, res) => {
  let db = 'ok';
  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch (e) {
    db = 'unreachable';
  }
  res.json({ success: true, message: 'API is running', database: db, time: new Date().toISOString() });
});

module.exports = router;