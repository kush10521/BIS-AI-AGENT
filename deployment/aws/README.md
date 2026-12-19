# AWS Single-EC2 Deployment (Option B)

Hosts both the React + Vite frontend (`frontend/dist/` served by Caddy) and the FastAPI backend (`backend/services/compliance_api/app.py` via Uvicorn + `systemd`) on one Ubuntu EC2 instance, using same-origin `/api/*` routing (no CORS hassle).

Supabase PostgreSQL and Qdrant Cloud remain external.

---

## 1. Launch EC2 Instance

- **OS:** Ubuntu Server 24.04 LTS (64-bit x86)
- **Instance type:** `t3.medium` recommended (2 vCPU, 4 GB RAM for `torch` + `BAAI/bge-m3`). `t3.small` works with the 4 GB swap created by `setup_ec2.sh`, though embedding is slower.
- **Storage:** 25–30 GB gp3 EBS
- **Elastic IP:** Allocate and attach one so the IP never changes.
- **Security Group (Inbound):**
  - `22` (SSH) → **My IP** only
  - `80` (HTTP) → `0.0.0.0/0`
  - `443` (HTTPS) → `0.0.0.0/0`
  - Keep `8002` **closed** publicly.

---

## 2. Clone & Bootstrap

SSH into EC2 as `ubuntu`:

```bash
git clone https://github.com/kush10521/BIS-AI-AGENT.git
cd BIS-AI-AGENT
bash deployment/aws/setup_ec2.sh
```

`setup_ec2.sh` installs Python, Tesseract OCR, 4 GB swap (if missing), Node.js 20, CPU-only PyTorch + `requirements.txt`, builds `frontend/dist/` into `/var/www/bis-frontend`, installs Caddy, and installs `bis-backend.service`.

---

## 3. Configure `.env` (Never Commit)

```bash
nano /home/ubuntu/BIS-AI-AGENT/.env
```

Fill in:
- `SUPABASE_DATABASE_URL`
- `QDRANT_URL`
- `QDRANT_API_KEY`
- Optional: `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `ADMIN_API_KEY`
- `CORS_ORIGINS=https://yourdomain.com` (or `http://<ELASTIC_IP>` while testing without a domain)

Test connectivity and offline checks:

```bash
source .venv/bin/activate
python scripts/live_check.py
python tests/runners/run_phase5.py --check
```

---

## 4. Configure Caddy & Start Services

Copy the template:

```bash
sudo cp /home/ubuntu/BIS-AI-AGENT/deployment/aws/Caddyfile /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile
```

- **With a domain (recommended):** point your domain's DNS `A` record to the EC2 Elastic IP, replace `yourdomain.com` with your domain. Caddy obtains HTTPS automatically.
- **Without a domain yet:** replace `yourdomain.com` with `:80` to test at `http://<ELASTIC_IP>`.

Start both services:

```bash
sudo systemctl enable --now bis-backend
sudo systemctl enable --now caddy
sudo systemctl reload caddy
```

Verify:

```bash
sudo systemctl status bis-backend
curl http://127.0.0.1:8002/api/health
```

*(Open `https://yourdomain.com` or `http://<ELASTIC_IP>` in your browser.)*

---

## 5. Future Redeploys

```bash
bash /home/ubuntu/BIS-AI-AGENT/deployment/aws/deploy.sh
```

---

## Troubleshooting

- **Backend logs:** `sudo journalctl -u bis-backend -f`
- **Caddy logs:** `sudo journalctl -u caddy -f`
- **Check Caddy config:** `sudo caddy validate --config /etc/caddy/Caddyfile`
- **First semantic query is slow:** BGE-M3 (~2.3 GB) downloads once into `ingestion/.hf_cache` on first use.
- **Uploaded audit docs:** Saved locally in `backend/data/audits/` — consider periodic EBS snapshots or migrating to S3 if you scale later.
- **Billing protection:** Set an AWS Budgets alert (e.g., $10/$20) in AWS Billing.
