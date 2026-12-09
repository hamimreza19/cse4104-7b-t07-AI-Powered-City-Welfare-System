process.env.JWT_SECRET = 'test-secret';
// Keeps the Postman collection and the real API in step. If you add a route and forget the
// collection (or the other way round), this test fails and tells you which one.
const { buildCollection, ENDPOINTS, VARIABLES, FILLED } = require('../scripts/buildPostman');
const { listRoutes } = require('./helpers/routeTable');
const router = require('../src/routes');

const norm = (p) => p.replace(/^\/api\/v1/, '').split('?')[0].replace(/\{\{[^}]+\}\}/g, ':p').replace(/:[A-Za-z]+/g, ':p');
const key = (method, p) => `${method} ${norm(p)}`;

const routes = listRoutes(router).map((r) => key(r.method, r.path));
const requests = ENDPOINTS.map((e) => key(e[2], e[3]));

test('every API route has a request in the collection', () => {
  const missing = [...new Set(routes)].filter((r) => !requests.includes(r));
  expect(missing).toEqual([]);
});

test('every request in the collection calls a real route', () => {
  const unknown = [...new Set(requests)].filter((r) => !routes.includes(r));
  expect(unknown).toEqual([]);
});

test('the collection has the Postman v2.1 structure', () => {
  const c = buildCollection();
  expect(c.info.schema).toContain('v2.1.0');
  expect(c.auth).toEqual({ type: 'noauth' });
  const all = c.item.flatMap((f) => f.item);
  expect(all).toHaveLength(ENDPOINTS.length);
  for (const r of all) {
    expect(r.name).toBeTruthy();
    expect(r.request.url.raw).toMatch(/^\{\{baseUrl\}\}\//);
    expect(r.event.find((e) => e.listen === 'test')).toBeTruthy();
  }
});

test('requests marked "none" send no token, and the others use their own token variable', () => {
  const all = buildCollection().item.flatMap((f) => f.item);
  ENDPOINTS.forEach((e, i) => {
    const auth = all[i].request.auth;
    if (e[4].auth === 'none') expect(auth).toEqual({ type: 'noauth' });
    else expect(auth.bearer[0].value).toMatch(/^\{\{(citizen|citizen2|moderator|admin)Token\}\}$/);
  });
});

test('every {{variable}} used is defined or filled in by a script', () => {
  const text = JSON.stringify(buildCollection().item);
  const used = new Set([...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]));
  const known = new Set([...Object.keys(VARIABLES), ...FILLED]);
  expect([...used].filter((v) => !known.has(v))).toEqual([]);
});

test('every filled variable is actually set by some script', () => {
  const text = JSON.stringify(buildCollection());
  const never = FILLED.filter((v) => !text.includes(`set('${v}'`));
  expect(never).toEqual([]);
});

test('no real secret is stored in the collection file', () => {
  const text = JSON.stringify(buildCollection());
  expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}\./); // a JWT
  expect(text).not.toMatch(/postgres(ql)?:\/\//);
});