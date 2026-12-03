const { getPagination, paginated } = require('../src/utils/pagination');

test('uses defaults', () => {
  expect(getPagination({})).toEqual({ page: 1, limit: 10, skip: 0 });
});

test('caps the limit at 50 and calculates skip', () => {
  expect(getPagination({ page: '3', limit: '500' })).toEqual({ page: 3, limit: 50, skip: 100 });
});

test('builds a paginated response', () => {
  const r = paginated([1, 2], 25, 1, 10);
  expect(r.pagination.totalPages).toBe(3);
});