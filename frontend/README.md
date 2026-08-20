# Village Mangoes — Storefront

Customer store only. Admin lives in the sibling `admin/` folder.

```
frontend/
├── index.html, product.html, cart.html, …   ← customer store
├── config.js, routes.js, api.js, …          ← store scripts
├── dev-server.cjs                           ← npm start (port 3000)
└── assets/                                  ← images
```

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
| http://localhost:3001/ | Admin (`cd ../admin && npm start`) |

Old `/mango/admin` URLs on the store redirect to the admin app.

## Scripts

- `npm start` — store + proxy `/vptmago` and `/uploads` to backend
- `npm run start:static` — static files only
