const t = require('../src/utils/newsText');

describe('newsText', () => {
  test('detectLanguage', () => {
    expect(t.detectLanguage('খুলনায় জলাবদ্ধতা')).toBe('bn');
    expect(t.detectLanguage('Waterlogging in Khulna')).toBe('en');
  });

  test('looksLikeWaterlogging (English and Bangla)', () => {
    expect(t.looksLikeWaterlogging('Heavy rain causes water-logging')).toBe(true);
    expect(t.looksLikeWaterlogging('খুলনায় জলাবদ্ধতা')).toBe(true);
    expect(t.looksLikeWaterlogging('Cricket match result')).toBe(false);
  });

  test('mentionsKhulna', () => {
    expect(t.mentionsKhulna('Khulna city')).toBe(true);
    expect(t.mentionsKhulna('খুলনা')).toBe(true);
    expect(t.mentionsKhulna('Dhaka')).toBe(false);
  });

  test('matchAreas finds areas by English or Bangla name', () => {
    const areas = [
      { id: 1, nameEn: 'Boyra', nameBn: 'বয়রা' },
      { id: 2, nameEn: 'Sonadanga', nameBn: 'সোনাডাঙ্গা' },
    ];
    expect(t.matchAreas('Flood in boyra today', areas).map((a) => a.id)).toEqual([1]);
    expect(t.matchAreas('সোনাডাঙ্গা এলাকা', areas).map((a) => a.id)).toEqual([2]);
    expect(t.matchAreas('nothing', areas)).toEqual([]);
  });

  test('stripHtml', () => {
    expect(t.stripHtml('<p>Hello <b>world</b></p>')).toBe('Hello world');
    expect(t.stripHtml(undefined)).toBe('');
  });
});