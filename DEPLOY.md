# Deploy guide

## Three apps

| Part | Path | Local port | Deploy as |
|------|------|------------|-----------|
| API | `backend/` | 5002 | Node (Railway, EC2, …) |
| Store | `frontend/` | 3000 | Static host **or** same Node server as API |
| Admin | `admin/` | 3001 | Static host **or** same Node server as API |

## One Node process (API + store + admin)

Run **only** the backend; it serves:

- Store at `/`
- Admin at **`/mango/admin/`** (files from `admin/`)
- API at `/vptmago/v1`

Deploy the repo with `backend/`, `frontend/`, and `admin/`. Set `PORT` in `backend/.env`.

If the store or admin is static-only, proxy `/vptmago` and `/uploads` to the API server (same as `frontend/dev-server.cjs` and `admin/dev-server.cjs`).

## Before production

1. **Backend** `backend/.env` — `DATABASE_URL`, `ADMIN_JWT_SECRET`, Razorpay keys. Add the admin origin to `CORS_ORIGINS` if it is on another domain.
2. **Frontend** `frontend/config.js` — `MANGO_API_BASE` if the API is on another host.
3. **Admin** `admin/config.js` — `MANGO_API_BASE` and `MANGO_STORE_URL` if hosts differ.

See `admin/README.md` and `frontend/config.example.js`.
