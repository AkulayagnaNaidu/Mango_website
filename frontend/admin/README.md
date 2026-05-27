# Admin panel

All admin UI code lives in **`frontend/admin/`** (this folder).

Open in the browser at **`/mango/admin/`** (URL path — not a separate repo folder).

## Files

| File | Purpose |
|------|---------|
| `index.html` | Login screen + dashboard layout |
| `admin.js` | Products, orders, coupons, settings, admins |
| `admin.css` | Dashboard styles |
| `auth-login.css` | Login page styles |
| `config.js` | API URL (same host as store when using proxy or backend) |
| `http.js` | Axios client for admin API calls |
| `village-mangoes-logo.png` | Logo on login |

## Run locally

1. `cd backend && npm start`
2. `cd frontend && npm start`
3. Open **http://localhost:3000/mango/admin/**

Create admin user: `cd backend && npm run admin:create -- username password "Name"`
