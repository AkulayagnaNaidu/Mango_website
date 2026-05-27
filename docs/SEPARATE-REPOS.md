# Push to separate GitHub repositories

Monorepo layout: `frontend/` (includes `frontend/admin/`), `backend/`.

## 1. Create three empty repositories on GitHub

| Source path | Example repo name |
|-------------|-------------------|
| `frontend/` (full store + mango admin) | `village-mangoes-frontend` |
| `frontend/admin/` only | `village-mangoes-admin` |
| `backend/` | `village-mangoes-api` |

## 2. Push (automated)

```bash
chmod +x scripts/push-to-separate-repo.sh

./scripts/push-to-separate-repo.sh frontend  https://github.com/YOUR_USER/village-mangoes-frontend.git
./scripts/push-to-separate-repo.sh admin    https://github.com/YOUR_USER/village-mangoes-admin.git
./scripts/push-to-separate-repo.sh backend  https://github.com/YOUR_USER/village-mangoes-api.git
```

The `admin` argument copies from `frontend/admin/`.

## Config after split

- `frontend/config.js` — API URL  
- `frontend/admin/config.js` — only if admin host ≠ API host  
- `backend/.env` — CORS, `API_PUBLIC_URL`

Admin URL in production: **`https://yourdomain.com/mango/admin/`**
