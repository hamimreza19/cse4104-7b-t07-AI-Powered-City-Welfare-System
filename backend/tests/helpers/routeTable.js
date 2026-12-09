// Lists every route registered on an Express 5 router, with the full mounted path.
// Used by the access test and the Postman collection test, so a new route can never be forgotten.
function walk(router, prefix, out) {
  for (const layer of router.stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        out.push({ method: method.toUpperCase(), path: (prefix + layer.route.path).replace(/\/+$/, '') || '/' });
      }
    } else if (layer.handle && Array.isArray(layer.handle.stack)) {
      walk(layer.handle, prefix + (layer.rawPath && layer.rawPath !== '/' ? layer.rawPath : ''), out);
    }
  }
  return out;
}

function listRoutes(router, base = '/api/v1') {
  return walk(router, base, []);
}

module.exports = { listRoutes };