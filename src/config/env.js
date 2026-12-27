require('dotenv').config({ quiet: true });

// "a, b, c" -> ['a', 'b', 'c']
const list = (value) =>
  (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 10,
  geminiApiKey: process.env.GEMINI_API_KEY,
  aiServiceUrl: process.env.AI_SERVICE_URL,
  aiServiceKey: process.env.AI_SERVICE_KEY,

  // News collection (FR-05, FR-10)
  rssFeedUrls: list(process.env.RSS_FEED_URLS),
  newsArchiveDays: Number(process.env.NEWS_ARCHIVE_DAYS) || 7,
  // Scheduled jobs run only when the server is started normally (never inside tests)
  enableJobs: process.env.NODE_ENV !== 'test' && process.env.ENABLE_JOBS !== 'false',
};

module.exports = env;