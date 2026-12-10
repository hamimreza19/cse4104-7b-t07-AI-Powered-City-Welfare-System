const { classify, detectLanguage, guessArea } = require('../src/services/newsClassifier');

const areas = [
  { id: 1, nameEn: 'Sonadanga', nameBn: 'সোনাডাঙ্গা' },
  { id: 2, nameEn: 'Boyra', nameBn: 'বয়রা' },
  { id: 3, nameEn: 'Daulatpur', nameBn: null },
];

describe('classify', () => {
  test('a clear English article about Khulna waterlogging is a strong suggestion with one area', () => {
    const r = classify({ title: 'Waterlogging paralyses Khulna as heavy rain continues', summary: 'Streets in Sonadanga were submerged for hours.' }, areas);
    expect(r.isWaterlogging).toBe(true);
    expect(r.confidence).toBeGreaterThanOrEqual(0.6);
    expect(r).toMatchObject({ areaId: 1, locationUncertain: false, language: 'en' });
  });
  test('Bangla text works too', () => {
    const r = classify({ title: 'খুলনায় জলাবদ্ধতা, দুর্ভোগে নগরবাসী', summary: 'বয়রা এলাকায় রাস্তা পানিতে ডুবে গেছে' }, areas);
    expect(r.isWaterlogging).toBe(true);
    expect(r).toMatchObject({ areaId: 2, language: 'bn', locationUncertain: false });
  });
  test('an article about something else scores zero', () => {
    const r = classify({ title: 'Khulna cricket team wins the final', summary: 'A great match.' }, areas);
    expect(r).toMatchObject({ confidence: 0, isWaterlogging: false });
  });
  test('weak words alone are only a "maybe" (stored for review but not suggested)', () => {
    const r = classify({ title: 'Heavy rain and clogged drain worry Khulna residents', summary: '' }, areas);
    expect(r.confidence).toBeGreaterThan(0.2);
    expect(r.confidence).toBeLessThan(0.6);
    expect(r.isWaterlogging).toBe(false);
  });
  test('an article that never names Khulna or an area counts for much less', () => {
    const withCity = classify({ title: 'Waterlogging in Khulna', summary: '' }, areas);
    const without = classify({ title: 'Waterlogging in the capital', summary: '' }, areas);
    expect(without.confidence).toBeLessThan(withCity.confidence);
    expect(without.isWaterlogging).toBe(false);
  });
  test('confidence never goes above 1', () => {
    const r = classify({ title: 'Waterlogging waterlogged inundated Khulna', summary: 'জলাবদ্ধতা পানিবদ্ধতা heavy rain flooded drainage' }, areas);
    expect(r.confidence).toBeLessThanOrEqual(1);
  });
  test('empty input does not crash', () => {
    expect(classify({}, areas)).toMatchObject({ confidence: 0, isWaterlogging: false });
  });
});

describe('guessArea', () => {
  test('exactly one area name fills the area', () => {
    expect(guessArea('flood near boyra bazar', areas)).toEqual({ areaId: 2, locationUncertain: false });
  });
  test('two areas or none mean uncertain, so a moderator chooses', () => {
    expect(guessArea('boyra and sonadanga both flooded', areas)).toEqual({ areaId: null, locationUncertain: true });
    expect(guessArea('the whole city is wet', areas)).toEqual({ areaId: null, locationUncertain: true });
  });
  test('a name inside a longer word is not a match', () => {
    expect(guessArea('boyraxyz', areas).areaId).toBeNull();
  });
  test('regex characters in an area name cannot break the matcher', () => {
    expect(() => guessArea('text', [{ id: 9, nameEn: 'A(B', nameBn: null }])).not.toThrow();
  });
});

test('language detection', () => {
  expect(detectLanguage('Hello world')).toBe('en');
  expect(detectLanguage('খুলনায় জলাবদ্ধতা')).toBe('bn');
  expect(detectLanguage('')).toBe('en');
});