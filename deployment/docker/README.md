# Docker Compose Deployment (Single AWS EC2)

Runs **3 containers** on one Ubuntu 24.04 EC2 instance:

| Container | Role | Port |
|---|---|---|
| `web` | Built React + Vite SPA served by Caddy + `/api/*` reverse proxy | `80`, `443` (public) |
| `backend` | FastAPI (`compliance_api.app:app`) + LangGraph + BGE-M3 + Tesseract OCR | `8002` (internal only) |
| `qdrant` | Self-hosted Qdrant vector DB (persistent volume `qdrant_data`) | `127.0.0.1:6333` (local only) |

Supabase PostgreSQL stays external (your existing Supabase project in `eu-west-1`).

---

## 1. Launch EC2 Instance

- **Region:** `Europe (Ireland) eu-west-1` (matches your Supabase DB)
- **OS:** Ubuntu Server 24.04 LTS (64-bit x86)
- **Instance type:** `t3.medium` (2 vCPU, 4 GB RAM — recommended for `torch` + `BGE-M3` + Qdrant)
- **Storage:** `30 GiB gp3` EBS
- **Elastic IP:** Allocate and associate one so the IP never changes
- **Security Group (Inbound):**
  - `22` (SSH) → **My IP** only
  - `80` (HTTP) → `0.0.0.0/0`
  - `443` (HTTPS) → `0.0.0.0/0`
  - Do **NOT** open `8002` or `6333`.

---

## 2. Install Docker & Swap on EC2

SSH into your EC2 instance:

```bash
ssh -i path/to/your-key.pem ubuntu@<YOUR_ELASTIC_IP>
```

Install Docker Engine + Compose plugin + 4 GB swap:

```bash
sudo apt-get update && sudo apt-get install -y ca-certificates curl git
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
newgrp docker

# 4 GB swap (protects RAM while loading BGE-M3)
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
```

---

## 3. Clone Repo & Create `.env`

```bash
git clone https://github.com/kush10521/BIS-AI-AGENT.git
cd BIS-AI-AGENT
cp .env.example .env
nano .env
```

Set these key values (never commit `.env`):

```env
# Supabase (Session pooler URI from Connect -> Direct -> Session pooler)
SUPABASE_DATABASE_URL=postgresql://...

# Self-hosted Qdrant inside Docker Compose
QDRANT_URL=http://qdrant:6333
QDRANT_API_KEY=

# Optional LLM (leave blank for deterministic mode)
LLM_API_KEY=
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1

# Caddy site address:
#   - No domain yet: SITE_ADDRESS=:80
#   - With domain:   SITE_ADDRESS=yourdomain.com (enables auto HTTPS)
SITE_ADDRESS=:80
CORS_ORIGINS=http://<YOUR_ELASTIC_IP>
```

---

## 4. Build & Start Everything

```bash
docker compose up -d --build
docker compose ps
docker compose logs -f backend
```

Verify health:

```bash
curl http://127.0.0.1/api/health
```

Open `http://<YOUR_ELASTIC_IP>` (or `https://yourdomain.com`) in your browser.

---

## 5. One-Time Data Ingestion

Mount `./data` read-only into a one-off container run:

```bash
# Load Supabase PostgreSQL (SQL + curated CSVs are already in the repo)
docker compose run --rm -v "$(pwd)/data:/app/data:ro" \
  -w /app/ingestion backend python run_ingestion.py --skip-qdrant

# Load Qdrant (only after uploading qdrant_chunks.jsonl into ./data/curated/QDRANT_READY/)
docker compose run --rm -v "$(pwd)/data:/app/data:ro" \
  -w /app/ingestion backend python run_ingestion.py --skip-supabase

# Verify both stores
docker compose exec backend python /app/scripts/live_check.py
```

---

## 6. Future Updates

```bash
cd ~/BIS-AI-AGENT
git pull origin main
docker compose up -d --build
```

*(Named volumes `qdrant_data`, `audit_data`, `hf_cache`, `caddy_data`, and `caddy_config` persist automatically across rebuilds.)*

---

## Switching to Qdrant Cloud Later

1. Set `QDRANT_URL` and `QDRANT_API_KEY` in `.env` to your Qdrant Cloud cluster values.
2. Comment out the `qdrant:` service and `depends_on: [qdrant]` in `docker-compose.yml`.
3. Run `docker compose up -d`.
