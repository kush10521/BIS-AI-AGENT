#!/usr/bin/env bash
set -euo pipefail

# One-time setup script for Ubuntu 24.04 EC2 (Option B: Frontend + Backend on one EC2).
# Run from the repository root:  bash deployment/aws/setup_ec2.sh

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
FRONTEND_DEST="/var/www/bis-frontend"

echo "==> Installing system packages"
sudo apt-get update
sudo apt-get install -y python3-venv python3-pip git curl tesseract-ocr \
  debian-keyring debian-archive-keyring apt-transport-https

echo "==> Ensuring 4GB swap (helpful for torch + BGE-M3)"
if ! swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> Installing Node.js 20 LTS (for building frontend)"
if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

echo "==> Setting up Python venv and dependencies (CPU PyTorch)"
cd "$REPO_DIR"
if [ ! -d ".venv" ]; then
  python3 -m venv .venv
fi
source .venv/bin/activate
pip install --upgrade pip
pip install torch --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt

echo "==> Creating .env template if missing"
if [ ! -f "$REPO_DIR/.env" ]; then
  cp "$REPO_DIR/.env.example" "$REPO_DIR/.env"
  echo "    Created $REPO_DIR/.env — edit it with your real credentials before starting the service!"
fi

echo "==> Building frontend (same-origin /api)"
cd "$REPO_DIR/frontend"
npm ci
npm run build
sudo mkdir -p "$FRONTEND_DEST"
sudo rm -rf "$FRONTEND_DEST"/*
sudo cp -r dist/* "$FRONTEND_DEST"/

echo "==> Installing Caddy"
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | \
    sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | \
    sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y caddy
fi

echo "==> Installing systemd service"
sudo cp "$REPO_DIR/deployment/aws/bis-backend.service" /etc/systemd/system/bis-backend.service
sudo systemctl daemon-reload

echo ""
echo "Setup complete. Next steps:"
echo "  1. Edit $REPO_DIR/.env with your Supabase, Qdrant, and optional LLM keys."
echo "  2. Edit /etc/caddy/Caddyfile (copy from deployment/aws/Caddyfile and set your domain or :80)."
echo "  3. Start services:"
echo "       sudo systemctl enable --now bis-backend"
echo "       sudo systemctl reload caddy"
echo "  4. Verify:"
echo "       curl http://127.0.0.1:8002/api/health"
