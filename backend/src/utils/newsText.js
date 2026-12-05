// Simple text rules used when the AI service is not available (NFR-21).
// They are only a fallback: the AI result, when there is one, is preferred.

const BANGLA_LETTERS = /[ঀ-৿]/;
const WATERLOGGING_EN = /(water[\s-]?logg|flood|inundat|submerged|heavy rain|downpour)/i;
const WATERLOGGING_BN = /(জলাবদ্ধ|পানিবদ্ধ|বন্যা|প্লাবিত|ভারী বর্ষণ|ভারি বর্ষণ)/;
const KHULNA = /(khulna|খুলনা)/i;

function detectLanguage(text) {
  return BANGLA_LETTERS.test(text) ? 'bn' : 'en';
}

function looksLikeWaterlogging(text) {
  return WATERLOGGING_EN.test(text) || WATERLOGGING_BN.test(text);
}

function mentionsKhulna(text) {
  return KHULNA.test(text);
}

// Areas whose English or Bangla name appears in the text
function matchAreas(text, areas) {
  const lower = String(text || '').toLowerCase();
  if (!lower) return [];
  return areas.filter((area) => {
    const en = area.nameEn ? area.nameEn.toLowerCase() : null;
    const bn = area.nameBn || null;
    return (en && lower.includes(en)) || (bn && lower.includes(bn));
  });
}

// Removes HTML tags and extra spaces from RSS descriptions
function stripHtml(text) {
  return String(text || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = { detectLanguage, looksLikeWaterlogging, mentionsKhulna, matchAreas, stripHtml };