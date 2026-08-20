# Admin panel

Separate app from the customer store. Run it on **port 3001**.

## Files

| File | Purpose |
|------|---------|
| `index.html` | Login screen + dashboard layout |
| `admin.js` | Products, orders, coupons, settings, admins |
| `admin.css` | Dashboard styles |
| `auth-login.css` | Login page styles |
| `config.js` | API URL and store URL |
| `http.js` | Axios client for admin API calls |
| `village-mangoes-logo.png` | Logo on login |

## Run locally

Three terminals:

```bash
cd backend && npm install && npm start
cd frontend && npm install && npm start
cd admin && npm install && npm start
```

Then open **http://localhost:3001/**

Create an admin user:

```bash
cd backend && npm run admin:create -- username password "Display Name"
```
