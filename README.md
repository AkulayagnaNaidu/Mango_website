# Village Mangoes Website

Mango e-commerce storefront and API backend. Admin is a **route** under the store, not a separate app folder.

## Project structure

- `frontend/` — Customer store (products, cart, checkout)
- `frontend/admin/` — Admin dashboard (open **`/mango/admin/`** in the browser)
- `backend/` — Node.js API (`/vptmago/v1`)

## Separate GitHub repositories (optional)

See **[docs/SEPARATE-REPOS.md](docs/SEPARATE-REPOS.md)** for pushing `frontend/`, `frontend/admin/`, and `backend/` to separate repos.

## Local development

### Option A — One server (recommended)

```bash
cd backend && npm install && npm start
```

Then open:

- **Store:** `http://localhost:5002/` (use `PORT` from `backend/.env`)
- **Admin:** `http://localhost:5002/mango/admin/` (no link on the store — type the URL)

Copy `backend/.env.example` to `backend/.env` and set your database and secrets.

### Option B — Store on 3000 + backend on 5002

**Backend must be running** before the store or admin can load data.

```bash
cd backend && npm install && npm start
cd frontend && npm install && npm start
```

| URL | Notes |
|-----|--------|
| `http://localhost:3000/` | Store |
| `http://localhost:3000/mango/admin/` | Admin (proxied to backend) |

Old `/admin` URLs redirect to `/mango/admin/`.

Static-only store (no admin proxy): `cd frontend && npm run start:static`

See `DEPLOY.md` for deployment notes.
