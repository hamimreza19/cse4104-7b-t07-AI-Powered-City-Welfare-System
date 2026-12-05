const { distanceKm, nearestArea } = require('../src/utils/geo');

describe('geo', () => {
  test('distance between the same point is 0', () => {
    expect(distanceKm(22.8, 89.5, 22.8, 89.5)).toBe(0);
  });

  test('1 degree of latitude is about 111 km', () => {
    expect(distanceKm(22, 89, 23, 89)).toBeGreaterThan(110);
    expect(distanceKm(22, 89, 23, 89)).toBeLessThan(112);
  });

  const areas = [
    { id: 1, latitude: '22.8260', longitude: '89.5490' },
    { id: 2, latitude: '22.8000', longitude: '89.5600' },
    { id: 3, latitude: null, longitude: null },
  ];

  test('picks the closest area and skips areas without coordinates', () => {
    expect(nearestArea(areas, 22.801, 89.56).id).toBe(2);
  });

  test('returns null when everything is too far', () => {
    expect(nearestArea(areas, 23.8, 90.4)).toBeNull();
  });
});