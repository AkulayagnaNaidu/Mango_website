#!/usr/bin/env bash
# Push frontend/, admin/, or backend/ to its own empty GitHub repository.
# Usage: ./scripts/push-to-separate-repo.sh <frontend|admin|backend> <git-remote-url>
# Example: ./scripts/push-to-separate-repo.sh frontend https://github.com/me/village-mangoes-frontend.git

set -euo pipefail

APP="${1:-}"
REMOTE="${2:-}"

if [[ -z "$APP" || -z "$REMOTE" ]]; then
  echo "Usage: $0 <frontend|admin|backend> <git-remote-url>" >&2
  echo "Example: $0 frontend https://github.com/yourname/your-frontend-repo.git" >&2
  exit 1
fi

if [[ "$APP" != "frontend" && "$APP" != "admin" && "$APP" != "backend" ]]; then
  echo "First argument must be: frontend, admin, or backend" >&2
  exit 1
fi

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ "$APP" == "admin" ]]; then
  SRC="$ROOT/frontend/admin"
else
  SRC="$ROOT/$APP"
fi

if [[ ! -d "$SRC" ]]; then
  echo "Missing folder: $SRC" >&2
  exit 1
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

echo "→ Copying $APP/ to temp workspace (excluding node_modules, .git, build artifacts)..."
mkdir -p "$TMP/repo"
rsync -a \
  --exclude 'node_modules' \
  --exclude '.git' \
  --exclude '.env' \
  --exclude 'dist' \
  --exclude 'build' \
  --exclude '.next' \
  "$SRC/" "$TMP/repo/"

cd "$TMP/repo"

git init
git branch -M main
git add -A
if git diff --staged --quiet; then
  echo "Nothing to commit after copy — check $SRC" >&2
  exit 1
fi

git commit -m "Initial import: Village Mangoes $APP"

git remote add origin "$REMOTE"
echo "→ Pushing to $REMOTE ..."
git push -u origin main

echo "Done. Repository $APP is now at: $REMOTE"
