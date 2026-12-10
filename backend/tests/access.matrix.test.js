process.env.JWT_SECRET = 'test-secret';

// Every Prisma call returns undefined unless a test sets it. That is enough here: these tests only
// check WHO may call a route (401 / 403), which is decided before any controller or database code.
jest.mock('../src/config/prisma', () => {
  const models = {};
  const proxy = new Proxy({}, {
    get: (_t, name) => {
      if (name === '$transaction') return (fn) => fn(proxy);
      if (name === '$queryRaw') return jest.fn();
      if (!models[name]) {
        const calls = {};
        models[name] = new Proxy({}, { get: (_x, m) => (calls[m] = calls[m] || jest.fn()) });
      }
      return models[name];
    },
  });
  return proxy;
});

const request = require('supertest');
const prisma = require('../src/config/prisma');
const { signToken } = require('../src/utils/token');
const { listRoutes } = require('./helpers/routeTable');
const router = require('../src/routes');
const app = require('../src/app');

const routes = listRoutes(router);
const url = (p) => p.replace(/:[A-Za-z]+/g, '1');
const call = (method, path) => request(app)[method.toLowerCase()](url(path));
const as = (role) => {
  prisma.user.findUnique.mockResolvedValue({ id: 5, fullName: 'X', email: 'x@e.com', role, isActive: true });
  return { Authorization: `Bearer ${signToken({ id: 5, role })}` };
};

// Routes anyone can call without logging in. Every other route must answer 401.
const PUBLIC = [
  'GET /api/v1/health',
  'POST /api/v1/auth/register',
  'POST /api/v1/auth/login',
  'GET /api/v1/areas',
  'GET /api/v1/waterlogging',
  'GET /api/v1/waterlogging/map',
  'GET /api/v1/items',
  'GET /api/v1/items/:id',
  'GET /api/v1/map',
    'GET /api/v1/outages',
  'GET /api/v1/outages/:id',
  'GET /api/v1/news',
];

// Who is allowed. Anyone not listed must get 403. (Moderators are always also allowed where
// "moderatorUp" is used; administrators can do everything a moderator can.)
const ROLES = {
  'POST /api/v1/waterlogging': ['citizen'],
  'PATCH /api/v1/waterlogging/:id/verify': ['moderator', 'administrator'],
  'PATCH /api/v1/waterlogging/:id/merge': ['moderator', 'administrator'],
  'DELETE /api/v1/waterlogging/:id': ['moderator', 'administrator'],
  'GET /api/v1/areas/subscriptions': ['citizen'],
  'POST /api/v1/areas/subscribe': ['citizen'],
  'DELETE /api/v1/areas/subscribe/:areaId': ['citizen'],
  'GET /api/v1/users/my-submissions': ['citizen'],
  'POST /api/v1/city-reports': ['citizen'],
  'GET /api/v1/city-reports/summary': ['moderator', 'administrator'],
  'POST /api/v1/city-reports/:id/analyze': ['moderator', 'administrator'],
  'PATCH /api/v1/city-reports/:id/status': ['moderator', 'administrator'],
  'POST /api/v1/city-reports/:id/forward': ['moderator', 'administrator'],
  'DELETE /api/v1/city-reports/:id': ['moderator', 'administrator'],
  'POST /api/v1/items': ['citizen'],
  'PUT /api/v1/items/:id': ['citizen'],
  'PATCH /api/v1/items/:id/close': ['citizen'],
  'DELETE /api/v1/items/:id': ['citizen'],
  'GET /api/v1/items/:id/matches': ['citizen'],
  'POST /api/v1/items/:id/claims': ['citizen'],
  'POST /api/v1/items/:id/report': ['citizen'],
  'GET /api/v1/claims/mine': ['citizen'],
  'GET /api/v1/moderation/items': ['moderator', 'administrator'],
  'DELETE /api/v1/moderation/items/:id': ['moderator', 'administrator'],
    'POST /api/v1/outages': ['moderator', 'administrator'],
  'PATCH /api/v1/outages/:id': ['moderator', 'administrator'],
  'POST /api/v1/outages/:id/publish': ['moderator', 'administrator'],
  'POST /api/v1/outages/:id/cancel': ['moderator', 'administrator'],
  'POST /api/v1/outages/:id/restore': ['moderator', 'administrator'],
  'GET /api/v1/outages/observations': ['moderator', 'administrator'],
  'POST /api/v1/outages/observations': ['citizen'],
  'GET /api/v1/news/review': ['moderator', 'administrator'],
  'POST /api/v1/news/collect': ['moderator', 'administrator'],
  'POST /api/v1/news': ['moderator', 'administrator'],
  'PATCH /api/v1/news/:id/review': ['moderator', 'administrator'],
  'DELETE /api/v1/news/:id': ['moderator', 'administrator'],
  'GET /api/v1/admin/dashboard': ['administrator'],
  'GET /api/v1/admin/logs': ['administrator'],
};

describe('no token', () => {
  const protectedRoutes = routes.filter((r) => !PUBLIC.includes(`${r.method} ${r.path}`));

  test.each(protectedRoutes.map((r) => [`${r.method} ${r.path}`, r]))('%s needs a login (401)', async (_n, r) => {
    const res = await call(r.method, r.path);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, code: 'UNAUTHORIZED' });
  });

  test('the public list only names routes that exist (so it cannot hide a typo)', () => {
    const all = routes.map((r) => `${r.method} ${r.path}`);
    expect(PUBLIC.filter((p) => !all.includes(p))).toEqual([]);
  });

  test('a garbage token is 401, not 500', async () => {
    const res = await request(app).get('/api/v1/notifications').set('Authorization', 'Bearer not.a.token');
    expect(res.status).toBe(401);
  });

  test('a token for a suspended account is refused', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 5, fullName: 'X', email: 'x@e.com', role: 'citizen', isActive: false });
    const res = await request(app).get('/api/v1/notifications').set({ Authorization: `Bearer ${signToken({ id: 5, role: 'citizen' })}` });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
  });
});

describe('roles', () => {
  const all = ['citizen', 'moderator', 'administrator'];
  const cases = Object.entries(ROLES).flatMap(([route, allowed]) => all.map((role) => [route, role, allowed.includes(role)]));

  test('every role-limited route is in the route table', () => {
    const table = routes.map((r) => `${r.method} ${r.path}`);
    expect(Object.keys(ROLES).filter((r) => !table.includes(r))).toEqual([]);
  });

  test.each(cases)('%s as %s', async (route, role, allowed) => {
    const [method, path] = route.split(' ');
    const res = await call(method, path).set(as(role));
    if (allowed) expect([401, 403]).not.toContain(res.status);
    else {
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('FORBIDDEN');
    }
  });
});