# 🇮🇳 BIS Intelligent Assistant

> An AI-powered assistant and compliance agent for Indian Standards and BIS services, built for industries and consumers. Every answer is grounded in official BIS data and cited, and when the evidence is missing it says so instead of guessing.

**Live demo:** https://sih-2026107.vercel.app⁠

> ⚠️ Independent project. **Not an official Bureau of Indian Standards (BIS) service.** The "Compliance Readiness Score" is a readiness indicator, not an official BIS compliance score.

---

## ✨ Features

| Feature | What it does |
|---|---|
| 💬 **Ask BIS** | Evidence-cited Q&A on standards, products, QCOs, schemes, testing and labs |
| 🤖 **AI Agent** | Plans and runs multi-step tasks (find, verify, compare) with live progress and citations |
| ✅ **Compliance Readiness** | 6-step workflow: create audit → confirm product → upload documents → process → analyze → results. Gives a score, a PASS / GAP / UNKNOWN table, an evidence drawer, remediation steps, re-check and a Markdown report |
| 📚 **Standards** | Search IS numbers and view overview, QCO, scheme, tests and labs |
| 📦 **Products** | Product records with linked standards |
| 🔬 **Labs** | Recognized laboratory directory (state filter) with scope details |
| 🏅 **Hallmarking** | HUID explainer, official verification links, hallmarking centre directory |
| 🌐 **Bilingual** | English and हिन्दी (language is sent to the API as `language="hi"`) |

### Design principles

- **No fake data:** every list comes from a live backend call, and empty states say so honestly.
- **Source separation:** `OFFICIAL BIS SOURCE`, `AI-ASSISTED` and `USER EVIDENCE` badges are visually distinct everywhere.
- **Honest AI:** unknown answers return "Insufficient evidence." and never invented IS numbers, dates, labs or citations.
- **Works without an LLM:** deterministic mode still answers from the evidence. The LLM only rewords grounded answers.

## 🏗️ Architecture

```
React + Vite (Vercel)
        │  /api/*
        ▼
FastAPI backend (AWS EC2)
 ├─ Phase 6: Compliance API  → document extraction, requirement matching, scoring, reports
 └─ Phase 5: Chat + LangGraph agent (single orchestrator, 16 tools, guardrails, memory)
        │
        ├─ Supabase PostgreSQL → structured authority data (standards, products, labs, QCOs…)
        └─ Qdrant Cloud        → semantic evidence search (45,523 chunks, BGE-M3 embeddings)
```

The frontend holds no secrets and never talks to the database, Qdrant or the LLM directly.

### Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router, lucide-react (no UI or state library) |
| Backend | Python, FastAPI, Uvicorn, Pydantic |
| Agent | LangGraph, LangChain (OpenAI-compatible LLM, optional) |
| Embeddings | BGE-M3 (`transformers`, 1024-dim dense vectors) |
| Databases | Supabase PostgreSQL + Qdrant Cloud (collection `bis_knowledge`) |
| Documents | PyMuPDF, python-docx, openpyxl, pytesseract (OCR) |
| Hosting | Vercel (frontend), AWS EC2 (backend) |

### Knowledge base

Built from official BIS sources:

| Dataset | Records |
|---|---|
| Indian Standards | 1,760 |
| Products | 313 |
| Recognized laboratories | 446 |
| Hallmarking records | 2,244 |
| Notifications / gazettes | 1,184 |
| Tests | 295 |
| QCOs | 91 |
| FAQs | 126 |
| Certification schemes | 25 |

## 📁 Project Structure

```
BIS-AI-AGENT/
├── frontend/              # React + TypeScript app (pages, components, i18n, API client)
├── phase4/                # Supabase schema/loading + Qdrant embedding and retrieval
├── phase5/                # FastAPI chat API + LangGraph agent (tools, guardrails, memory)
├── phase6/                # Compliance readiness API, document processing, scoring, tests
├── BIS_SIH26107_DATA/     # Curated master data, source data and DB-ready files
├── requirements.txt       # Backend dependencies
└── *.csv / *.xlsx         # Extracted BIS datasets
```

## 🚀 Getting Started

### Prerequisites

- Python 3.10+ and Node.js 18+
- A Supabase PostgreSQL database and a Qdrant Cloud cluster
- *(Optional)* an OpenAI-compatible API key. Without one the app runs in deterministic mode.
- *(Optional)* Tesseract OCR for scanned documents

### 1. Clone

```bash
git clone https://github.com/kush10521/BIS-AI-AGENT.git
cd BIS-AI-AGENT
```

### 2. Configure environment

Create `phase4/.env` and `phase5/.env` (never commit them):

```env
# Databases
SUPABASE_DATABASE_URL=postgresql://...
QDRANT_URL=https://your-cluster.qdrant.io
QDRANT_API_KEY=your_qdrant_key

# LLM (optional)
LLM_API_KEY=your_key
LLM_MODEL=gpt-4o-mini
LLM_BASE_URL=https://api.openai.com/v1

# Production CORS (comma-separated, defaults to * locally)
CORS_ORIGINS=https://your-app-link.vercel.app
```

### 3. Load the data (one time)

```bash
pip install -r requirements.txt
cd phase4
python run_phase4.py            # schema → load → embed → upsert → validate
python run_phase4.py --check    # offline sanity check, no credentials needed
```

> The first run downloads BGE-M3 (~2.3 GB). Embedding is resumable, so an interrupted run picks up where it stopped.

### 4. Run the backend

```bash
cd phase6
python -W ignore -m uvicorn compliance_api.app:app --host 127.0.0.1 --port 8002
```

This mounts the Phase 5 chat and agent API plus the Phase 6 compliance API on one port. Verify at `http://127.0.0.1:8002/api/health`.

### 5. Run the frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api → 127.0.0.1:8002)
npm run build      # production build → dist/
```

In production, set `VITE_API_BASE_URL` to your backend's `/api` URL.

## 🔌 API Overview

**Chat, agent and lookup**

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/chat` | Conversational BIS assistance |
| POST | `/api/agent/run` | Agent workflow (plan, tools, evidence, citations) |
| POST | `/api/search` | Direct semantic evidence search |
| GET | `/api/standards/{is_number}` | Standard details |
| GET | `/api/products/{product_id}` | Product details |
| GET | `/api/qco/{is_number}` · `/api/schemes/{is_number}` · `/api/tests/{is_number}` · `/api/labs/{is_number}` | Related records |
| GET | `/api/evidence/{document_id}` | Source document evidence |
| GET | `/api/health` | Liveness and dependency status |

**Compliance workflow** (`/api/compliance`)

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/audit` | Create an audit |
| POST | `/audit/{id}/upload` | Upload evidence documents |
| POST | `/audit/{id}/process` | Extract and classify documents |
| POST | `/audit/{id}/analyze` | Match requirements and score |
| GET | `/audit/{id}/result` · `/report` | Results and Markdown report |
| POST | `/audit/{id}/recheck` | Re-run after fixing gaps |
| GET | `/audits` | List audits |

**Frontend support** (`/api/fe`): `standards/search`, `products/search`, `labs`, `hallmarking/centres`, `qcos`, `schemes`, `manuals`

## 🧠 How the Agent Works

One LangGraph orchestrator handles every request. The standards, verification, compliance and comparison "specialists" are routing policies inside the same graph, with shared state, memory, tools and guardrails.

```
understand_query → SIMPLE: quick_lookup → collect_evidence → synthesize → cite → finalize
                 → AGENT:  create_plan → route → execute_tool (max 8 steps)
                           → collect_evidence → synthesize → cite → finalize
```

**Guardrails:** no invented IS numbers, statuses, dates, labs or tests; citations are validated against the evidence set; `UNKNOWN` is forced when evidence is absent; conflicting sources are preserved, never silently resolved.

## ✅ Testing

```bash
python phase5/run_phase5.py --check   # offline: graph compile and tool registry
python phase5/run_phase5.py           # full evaluation suite (12 spec queries)
cd phase6 && python -m unittest discover tests
```

Database-dependent tests are skipped, not failed, when credentials are missing.

## ☁️ Deployment

- **Frontend:** connect the `frontend/` folder to Vercel. Pushes to `main` deploy automatically.
- **Backend:** run Uvicorn on an AWS EC2 instance behind an HTTPS reverse proxy (Caddy or Nginx). Attach an **Elastic IP** so the address doesn't change, and set `CORS_ORIGINS` to your frontend URL.

## 🗺️ Roadmap

- [ ] More Indian languages
- [ ] Voice input
- [ ] Persistent agent memory across sessions

## 📄 License

Add a license of your choice, e.g. MIT, in a `LICENSE` file.

## 👤 Author

**Kush**
GitHub: [@kush10521](https://github.com/kush10521)
