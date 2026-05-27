/** Admin API must never be cached by the browser (prevents stale 304 + false 401). */
function adminNoCache(req, res, next) {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  next();
}

module.exports = { adminNoCache };
