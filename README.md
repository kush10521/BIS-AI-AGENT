# BIS Intelligent Assistant

> An AI-powered assistant and compliance-readiness agent for Indian Standards and BIS services, built for industries and consumers. Every answer is grounded in official BIS data with source citations; when evidence is missing, it says so instead of guessing.

**Live demo:** https://bisguide.live *(Sign in with Email/Password or Google)*

> **Note:** Independent project. **Not an official Bureau of Indian Standards (BIS) service.** The Compliance Readiness Score is a pre-audit readiness indicator, not an official BIS compliance score.

---

## Features

| Feature | What it does |
|---|---|
| **Ask BIS** | Evidence-cited Q&A on standards, products, QCOs, schemes, testing, and labs |
| **AI Agent** | Plans and runs multi-step tasks (find, verify, compare) with live progress and citations |
| **Compliance Readiness** | 6-step pre-audit workflow: create audit → confirm product → upload documents → process → analyze → results (PASS / GAP / UNKNOWN table, score, evidence drawer, remediation, re-check, Markdown report) |
| **Standards** | Search IS numbers and view overview, QCO, scheme, tests, and labs |
| **Products** | Product records linked to applicable standards |
| **Labs** | Recognized laboratory directory with state filter and scope details |
| **Hallmarking** | HUID explainer, verification links, and hallmarking centre directory |
| **Authentication** | Full login gate via **Supabase Auth** (Email/Password + **Google OAuth**) with JWT verification and auto token refresh |
| **Bilingual** | English and Hindi (`language="hi"`) |

### Key Highlights & Scale

- **142,180 structured rows** across **49 PostgreSQL tables** (1,760 IS standards, 313 products, 446 recognized labs, 91 QCOs, schemes, manuals, hallmarking, FMCS, notifications, legal records)
- **45,523 dense vectors** in Qdrant Cloud (`BAAI/bge-m3`, 1024-dim Cosine) embedded via Colab T4 GPU
- **Production-deployed:** Docker Compose (React/Vite + FastAPI + Caddy) on AWS EC2 behind automatic Let's Encrypt **HTTPS** at **`https://bisguide.live`**
- **Automated CI/CD:** GitHub Actions runs Python syntax + Vite TypeScript builds, deploys via SSH to EC2, and verifies `/api/health` on every push to `main`
- **Performance optimizations:** Background `BGE-M3` pre-warming, dynamic INT8 CPU quantization, in-memory query vector caching (269× faster repeat retrieval: `45.73s → 0.17s`), and Groq `openai/gpt-oss-20b` (`3.29s` vs `22.91s` on 120B)
- **Security hardening:** Fail-closed JWT middleware (`401` on all protected `/api/*` routes), per-IP rate limiting, streaming upload size bounds (`HTTP 413`), race-safe temp files, disabled prod Swagger docs, and Caddy security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`, `Permissions-Policy`, `-Server`)

### Design Principles

- **No fake data:** lists come from live backend calls; empty states report honestly.
- **Source separation:** `OFFICIAL BIS SOURCE`, `AI-ASSISTED`, and `USER EVIDENCE` badges are visually distinct.
- **Honest AI:** missing evidence returns `UNKNOWN` / "Insufficient evidence." — never invented IS numbers, dates, labs, or citations.
- **Deterministic fallback:** works without an LLM key; the optional LLM only rewords grounded evidence.

---

## Architecture

```mermaid
flowchart LR
    U[User Browser] -->|HTTPS| CADDY["Caddy Reverse Proxy\nAutomatic Let's Encrypt SSL (bisguide.live)"]
    CADDY --> FE["frontend/\nReact 18 + TypeScript + Vite SPA"]
    CADDY -->|/api/*| API["backend/services/compliance_api/app.py\nFastAPI + Uvicorn (Docker on AWS EC2)"]
    API --> AUTH["backend/api/auth.py\nSupabase Auth JWT Verification"]
    AUTH -.OAuth / Email.-> SA["Supabase Auth\n(Email + Google OAuth)"]
    API --> P5["backend/api/\nChat, Agent, Search, Lookup"]
    API --> P6["backend/services/\nCompliance & /api/fe Routes"]
    P5 --> LG["backend/agent/\nLangGraph Orchestrator (max 8 steps)"]
    LG --> TR["backend/tools/\n17 Core + 13 Compliance Tools"]
    P6 --> DP["backend/services/documents/\nPDF / DOCX / XLSX / TXT + OCR"]
    TR --> RET["backend/retrieval/\nHybrid Retriever + Reranker"]
    RET --> PG["Supabase PostgreSQL\nbis schema (142,180 rows)"]
    RET --> QD["Qdrant Cloud\nbis_knowledge (45,523 BGE-M3 vectors)"]
    P5 -.optional.-> LLM["Groq / OpenAI-compatible LLM\n(openai/gpt-oss-20b)"]
```

For the detailed request flow (API → LangGraph nodes → retrieval → reranking → citations & guardrails), see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Project Structure

```text
BIS-AI-AGENT-main/
├── .github/workflows/          # GitHub Actions CI/CD (build check + EC2 auto-deploy)
├── deployment/
│   ├── docker/                 # Dockerfile.backend, Dockerfile.frontend, Caddyfile
│   └── aws/                    # EC2 setup & deployment helpers
├── frontend/                   # React 18 + TypeScript + Vite SPA
├── backend/
│   ├── api/                    # FastAPI app, Supabase auth middleware, chat/agent/search/lookup routes
│   ├── agent/                  # LangGraph orchestrator, planner, executor, memory, guardrails, nodes/
│   ├── retrieval/              # Hybrid retriever, Supabase/Qdrant facades, reranker, evidence
│   ├── intelligence/           # Query understanding, intent, entities, response builder
│   ├── tools/                  # Tool registry & 17 core BIS tools
│   ├── schemas/                # Core Pydantic schemas
│   ├── config.py               # Core backend config & .env loader
│   ├── services/               # Compliance readiness layer & combined FastAPI entrypoint
│   │   ├── compliance/         # Requirements, matching, decision, scoring, remediation, report
│   │   ├── compliance_agent/   # Audit pipeline, local audit store, 13 compliance tools
│   │   ├── compliance_api/     # Combined FastAPI app (app.py), /api/compliance, /api/fe
│   │   ├── documents/          # PDF/DOCX/XLSX/TXT extraction, OCR fallback, classification
│   │   ├── compliance_schemas.py
│   │   └── config.py           # Compliance config (re-exports backend/config.py)
│   └── data/audits/            # Runtime uploaded audit files (gitignored)
├── ingestion/
│   ├── loaders/                # Supabase PostgreSQL & Qdrant Cloud loaders/validators
│   ├── retrieval_core/         # Base Postgres, Qdrant, and hybrid retrievers
│   ├── sql/                    # schema.sql, indexes.sql, validation.sql
│   ├── pipeline_scripts/       # Historical Phase 1–3 data-build scripts (legacy paths noted below)
│   ├── validation/             # expected_counts.py
│   ├── config.py               # Ingestion config & DATA_DIR default (data/curated)
│   └── run_ingestion.py        # One-time DB & vector ingestion orchestrator
├── data/
│   ├── curated/                # Curated master, DB-ready, analysis, relationship files
│   ├── raw/
│   │   ├── root_exports/       # Extracted BIS CSV/XLSX files
│   │   └── samples/            # Sample .txt demo upload files
│   └── processed/              # Placeholder for generated outputs
├── tests/
│   ├── evaluation/             # Chat, agent, tool, memory eval suite + test_queries.json
│   ├── compliance/             # Compliance & document-processing test suite + fixtures builder
│   └── runners/                # run_phase5.py, run_phase6.py
├── scripts/                    # live_check.py, live_check2.py (DB/Qdrant connectivity probes)
├── docs/
│   ├── ARCHITECTURE.md         # End-to-end request flow and subsystem design
│   ├── frontend/               # API mapping, button matrix, integration report, frontend README
│   └── archive_notes/          # Original phase4/5/6 READMEs
├── archive/
│   ├── duplicate_data/         # Byte-identical duplicate Excel files (nothing deleted)
│   ├── phase_requirements/     # Legacy per-phase requirements.txt files
│   └── misc/                   # Legacy per-phase .gitignore files & build cache
├── requirements.txt            # Consolidated Python backend dependencies
├── .env.example                # Environment variable template (names only)
└── .gitignore                  # Ignores generated dumps, node_modules, venv, .env, caches, logs
```

---

## Setup & Run Instructions

### Prerequisites

- Python 3.10+ and Node.js 18+
- Supabase PostgreSQL database and Qdrant Cloud cluster (optional for offline checks)
- *(Optional)* OpenAI-compatible API key (runs in deterministic mode if unset)
- *(Optional)* Tesseract OCR binary for scanned PDFs/images

### 1. Environment Variables

Copy `.env.example` to `.env` (or `ingestion/.env` / `backend/.env`) and fill in values locally. **Never commit `.env` files.**

| Variable | Purpose |
|---|---|
| `SUPABASE_DATABASE_URL` | PostgreSQL connection string for structured BIS data |
| `QDRANT_URL` | Qdrant Cloud cluster URL |
| `QDRANT_API_KEY` | Qdrant API key |
| `QDRANT_COLLECTION` | Vector collection name (default: `bis_knowledge`) |
| `QDRANT_LIMIT` | Semantic top-k candidates |
| `QDRANT_TIMEOUT` | Qdrant request timeout in seconds |
| `QDRANT_PREFER_GRPC` | Use gRPC for Qdrant (`1` or `0`) |
| `EMBEDDING_MODEL` | Embedding model name (default: `BAAI/bge-m3`) |
| `EMBEDDING_DEVICE` | Optional device override (`cpu` / `cuda`) |
| `EMBEDDING_MAX_SEQ` | Max token length for embeddings |
| `EMBEDDING_BATCH` | Batch size for encoding |
| `EMBEDDING_SHARD` | Shard size for cache/upsert |
| `UPSERT_BATCH` | Points per Qdrant upsert request |
| `PHASE3_DATA_DIR` | Optional override for `data/curated` |
| `LLM_API_KEY` / `OPENAI_API_KEY` | Optional LLM API key |
| `LLM_MODEL` | LLM model name (default: `gpt-4o-mini`) |
| `LLM_BASE_URL` | OpenAI-compatible API base URL |
| `LLM_TEMPERATURE` | Sampling temperature |
| `MEMORY_TURNS` | In-process conversation memory window |
| `CACHE_TTL` | Lookup cache TTL in seconds |
| `RERANK_TOP` | Max reranked evidence items returned |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins |
| `ADMIN_API_KEY` | Optional admin key for compliance routes |
| `AUTH_REQUIRED` | Set to `1` to enforce Supabase Auth across `/api/*` and UI login gate |
| `SUPABASE_URL` | Supabase project URL for Auth REST verification |
| `SUPABASE_ANON_KEY` | Public Supabase `anon` / publishable key *(never `service_role`)* |
| `AUTH_CACHE_TTL` | In-memory auth token verification cache TTL in seconds (default: `60`) |
| `TESSERACT_CMD` | Optional path to Tesseract binary |
| `VITE_API_BASE_URL` | Frontend env var: backend `/api` base URL (empty for same-origin Caddy proxy) |

### 2. Install Backend Dependencies

```bash
pip install -r requirements.txt
```

### 3. Run the Backend

Combined server (Chat + Agent + Compliance + `/api/fe`):

```bash
cd backend/services
uvicorn compliance_api.app:app --host 127.0.0.1 --port 8002
```

Verify: `http://127.0.0.1:8002/api/health`

*(Chat & agent only: `cd backend && uvicorn api.main:app --host 127.0.0.1 --port 8001`)*

### 4. Run the Frontend

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173 (proxies /api -> 127.0.0.1:8002)
npm run build    # production build -> dist/
```

---

## Running Ingestion

Load the curated BIS dataset (`data/curated/`) into Supabase PostgreSQL and Qdrant Cloud:

```bash
cd ingestion
python run_ingestion.py                 # full pipeline: schema -> load -> embed -> upsert -> validate
python run_ingestion.py --skip-supabase # Qdrant only
python run_ingestion.py --skip-qdrant   # Supabase only
python run_ingestion.py --smoke-only    # retrieval smoke tests
python run_ingestion.py --check         # offline check (requires qdrant_chunks.jsonl)
```

> The first Qdrant embedding run downloads `BAAI/bge-m3` (~2.3 GB) into `ingestion/.hf_cache` (or `HF_HOME`).
>
> **Note on `ingestion/pipeline_scripts/`:** The historical Phase 1–3 build scripts (`p1_*.py`, `p2_*.py`, `p3_*.py`) retain their original sandbox path constants (`/sessions/...`) and are kept for provenance/reference rather than direct local execution.

---

## Checks & Tests

```bash
# Offline core backend check (compile, 17 tools, LangGraph compile, query understanding)
python tests/runners/run_phase5.py --check

# Full evaluation suite (DB-dependent tests skip if credentials are missing)
python tests/runners/run_phase5.py

# Compliance fixtures & tests
python tests/compliance/make_fixtures.py
python tests/compliance/test_documents.py
python tests/compliance/test_compliance.py

# Live DB/Qdrant connectivity probes (requires .env)
python scripts/live_check.py
python scripts/live_check2.py
```

---

## Deployment & CI/CD

### Production Architecture (`https://bisguide.live`)
- **Single-EC2 Docker Compose** (`docker-compose.yml`): runs `bis-backend` (FastAPI + Uvicorn + pre-warmed INT8 `BGE-M3`) and `bis-web` (built React/Vite SPA served by **Caddy** with automatic **Let's Encrypt HTTPS** and `/api/*` reverse proxy).
- **External managed services:** **Supabase** (PostgreSQL + Auth/Google OAuth), **Qdrant Cloud** (`bis_knowledge`), and **Groq** (`openai/gpt-oss-20b`).
- **Domain & SSL:** Configured via `SITE_ADDRESS` and `CORS_ORIGINS` in `.env` on EC2; Caddy automatically issues and renews TLS certificates on ports `80`/`443`.
- **GitHub Actions CI/CD** (`.github/workflows/deploy.yml`): on every push to `main`, runs `python -m compileall` and `npm ci && npm run build`, then SSHes into EC2 (via `EC2_HOST`, `EC2_USER`, `EC2_SSH_KEY` secrets), pulls `main`, runs `docker compose up -d --build`, prunes dangling images, and probes `https://bisguide.live/api/health`.

### Manual EC2 Update

```bash
cd ~/BIS-AI-AGENT && git pull --ff-only origin main && docker compose up -d --build
```

---

## Author

**Kush** — GitHub: [@kush10521](https://github.com/kush10521)
