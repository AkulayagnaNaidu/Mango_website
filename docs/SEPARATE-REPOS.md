# Push to separate GitHub repositories

Monorepo layout: `frontend/`, `admin/`, `backend/`.

## 1. Create three empty repositories on GitHub

| Source path | Example repo name |
|-------------|-------------------|
| `frontend/` | `village-mangoes-frontend` |
| `admin/` | `village-mangoes-admin` |
| `backend/` | `village-mangoes-api` |

## 2. Push (automated)

```bash
chmod +x scripts/push-to-separate-repo.sh

./scripts/push-to-separate-repo.sh frontend  https://github.com/YOUR_USER/village-mangoes-frontend.git
./scripts/push-to-separate-repo.sh admin    https://github.com/YOUR_USER/village-mangoes-admin.git
./scripts/push-to-separate-repo.sh backend  https://github.com/YOUR_USER/village-mangoes-api.git
```

## Config after split

- `frontend/config.js` — API URL
- `admin/config.js` — API URL + store URL if hosts differ
- `backend/.env` — CORS (`CORS_ORIGINS`), `API_PUBLIC_URL`

Local admin URL: **http://localhost:3001/**  
Production example: **https://admin.yourdomain.com/**
