# Village Mangoes — Storefront + Admin

```
frontend/
├── index.html, product.html, cart.html, …   ← customer store
├── config.js, routes.js, api.js, …          ← store scripts
├── dev-server.cjs                           ← npm start (port 3000)
├── admin/                                   ← ADMIN CODE (login + dashboard)
│   ├── index.html
│   ├── admin.js
│   ├── admin.css
│   ├── config.js
│   └── http.js
└── assets/                                  ← images
```

**Admin URL:** `http://localhost:3000/mango/admin/`  
(Files are in `admin/`; the path `/mango/admin/` is the route, not a second folder.)

## Run

```bash
# Terminal 1
cd ../backend && npm start

# Terminal 2
npm install && npm start
```

| URL | What |
|-----|------|
| http://localhost:3000/ | Store |
| http://localhost:3000/mango/admin/ | Admin login |

Backend only (no frontend dev server):

| http://localhost:5002/ | Store |
| http://localhost:5002/mango/admin/ | Admin |

## Scripts

- `npm start` — store + proxy `/mango/admin` and `/vptmago` to backend
- `npm run start:static` — static files only (admin route needs backend proxy)

See `admin/README.md` for admin details.
