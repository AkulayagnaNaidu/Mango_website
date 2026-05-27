# Deploy guide

## One Node process (API + store + admin)

Run **only** the backend; it serves:

- Store at `/`
- Admin at **`/mango/admin/`**
- API at `/vptmago/v1`

Deploy the repo with `backend/`, `frontend/` (including `frontend/admin/`). Set `PORT` in `backend/.env`. See root `README.md`.

---

## Split deploys

| Part | Path | Deploy as |
|------|------|-----------|
| API | `backend/` | Node (Railway, EC2, …) |
| Store + admin UI | `frontend/` (includes `admin/`) | Static host **or** same Node server as API |

If the store is static-only, configure the host to proxy `/mango/admin`, `/vptmago`, and `/uploads` to your API server (same as `frontend/dev-server.cjs`).

## Before production

1. **Backend** `backend/.env` — `DATABASE_URL`, `ADMIN_API_KEY`, Razorpay keys.
2. **Frontend** `frontend/config.js` — `MANGO_API_BASE` for production API URL.
3. **Admin** `frontend/admin/config.js` — only if API is on a different host than the store.

See `frontend/admin/README.md` and `frontend/config.example.js`.
