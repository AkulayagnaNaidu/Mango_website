/**
 * Product slug helpers — used by catalog and admin product CRUD.
 */
function slugify(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isValidProductSlug(id) {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(id || '').trim());
}

module.exports = { slugify, isValidProductSlug };
