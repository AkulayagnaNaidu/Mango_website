# Village Mangoes Website

Mango e-commerce store, admin dashboard, and API backend — three separate apps.

## Project structure

- `frontend/` — Customer store (products, cart, checkout) — port **3000**
- `admin/` — Admin dashboard (products, orders, coupons) — port **3001**
- `backend/` — Node.js API (`/vptmago/v1`) — port **5002**

## Local development

Copy `backend/.env.example` to `backend/.env` and set your database and secrets.

### Three terminals (recommended)

```bash
# Terminal 1 — API
cd backend && npm install && npm start

# Terminal 2 — Store
cd frontend && npm install && npm start

# Terminal 3 — Admin
cd admin && npm install && npm start
```

| URL | App |
|-----|-----|
| http://localhost:5002 | API (also serves store + admin if you only run backend) |
| http://localhost:3000 | Store |
| http://localhost:3001 | Admin |

Create an admin user:

```bash
cd backend && npm run admin:create -- username password "Display Name"
```

### Option — backend only (one process)

```bash
cd backend && npm install && npm start
```

Then open:

- **Store:** `http://localhost:5002/`
- **Admin:** `http://localhost:5002/mango/admin/`

See `DEPLOY.md` for deployment notes. Optional separate GitHub repos: [docs/SEPARATE-REPOS.md](docs/SEPARATE-REPOS.md).
