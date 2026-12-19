#!/usr/bin/env bash
set -euo pipefail

# Repeatable update script for Option B (single EC2).
# Run from anywhere:  bash /home/ubuntu/BIS-AI-AGENT/deployment/aws/deploy.sh

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FRONTEND_DEST="/var/www/bis-frontend"

echo "==> Pulling latest main"
cd "$REPO_DIR"
git pull origin main

echo "==> Updating Python dependencies"
source "$REPO_DIR/.venv/bin/activate"
pip install -r "$REPO_DIR/requirements.txt"

echo "==> Rebuilding frontend"
cd "$REPO_DIR/frontend"
npm ci
npm run build
sudo rm -rf "$FRONTEND_DEST"/*
sudo cp -r dist/* "$FRONTEND_DEST"/

echo "==> Restarting backend service"
sudo systemctl restart bis-backend
sudo systemctl reload caddy

echo "==> Waiting for health check"
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:8002/api/health; then
    echo ""
    echo "==> Deploy healthy!"
    exit 0
  fi
  sleep 2
done

echo "WARNING: health check did not respond in time. Inspect logs:"
echo "  sudo journalctl -u bis-backend -n 50 --no-pager"
exit 1
