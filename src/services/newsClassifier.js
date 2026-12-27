
const STRONG = [
  'waterlogging', 'water-logging', 'water logging', 'waterlogged', 'water-logged', 'inundated', 'inundation',
  'জলাবদ্ধতা', 'জলাবদ্ধ', 'পানিবদ্ধতা', 'পানিবদ্ধ', 'পানিবন্দী', 'জলমগ্ন', 'ডুবে গেছে',
];
const WEAK = [
  'heavy rain', 'rainwater', 'rain water', 'flooded', 'submerged', 'knee-deep', 'waist-deep', 'drainage', 'clogged drain', 'stagnant water',
  'ভারী বৃষ্টি', 'বৃষ্টির পানি', 'নালা', 'ড্রেন', 'ডুবে',
];
const CITY = ['khulna', 'খুলনা'];

const STRONG_W = 0.55;
const WEAK_W = 0.15;
const CITY_MISSING_FACTOR = 0.5; // an article that never names Khulna is much less likely to matter here

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ');
const count = (text, words) => words.filter((w) => text.includes(w)).length;

function detectLanguage(text) {
  const letters = [...String(text || '')].filter((c) => /\p{L}/u.test(c));
  if (!letters.length) return 'en';
  const bn = letters.filter((c) => /[\u0980-\u09FF]/.test(c)).length;
  return bn / letters.length > 0.3 ? 'bn' : 'en';
}

// The area is only filled when exactly ONE area name appears. Zero or several means "uncertain" and
// a moderator chooses the area (FR-14).
function guessArea(text, areas) {
  const t = norm(text);
  const hits = areas.filter((a) => {
    const en = a.nameEn && norm(a.nameEn);
    const bn = a.nameBn && norm(a.nameBn);
    const hasWord = (name) => name && new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\p{L}]|$)`, 'u').test(t);
    return hasWord(en) || hasWord(bn);
  });
  return hits.length === 1 ? { areaId: hits[0].id, locationUncertain: false } : { areaId: null, locationUncertain: true };
}

function classify({ title, summary }, areas = []) {
  const text = norm(`${title || ''} ${summary || ''}`);
  const strong = count(text, STRONG);
  const weak = count(text, WEAK);
  let score = Math.min(1, strong * STRONG_W + Math.min(weak, 3) * WEAK_W);
  if (!count(text, CITY) && !areas.some((a) => (a.nameEn && text.includes(norm(a.nameEn))) || (a.nameBn && text.includes(norm(a.nameBn))))) {
    score *= CITY_MISSING_FACTOR;
  }
  const confidence = Math.round(score * 1000) / 1000;
  return { confidence, isWaterlogging: confidence >= 0.6, language: detectLanguage(`${title} ${summary}`), ...guessArea(text, areas) };
}

module.exports = { classify, detectLanguage, guessArea, STRONG, WEAK };