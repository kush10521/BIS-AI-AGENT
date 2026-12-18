# Architecture & Request Flow

This document describes how a user query flows through the BIS Intelligent Assistant from the React frontend through FastAPI, LangGraph, hybrid retrieval, reranking, and citation guardrails.

---

## 1. System Overview

```mermaid
flowchart TD
    Q["User Query\n(English / Hindi)"] --> FE["frontend/src/api/client.ts\n(/api/*)"]
    FE --> APP["backend/services/compliance_api/app.py\n(mounts backend/api/main.py + /api/compliance + /api/fe)"]

    APP -->|POST /api/chat or /api/agent/run| ORCH["backend/agent/orchestrator.py"]
    APP -->|POST /api/search| QD_ONLY["backend/retrieval/qdrant.py"]
    APP -->|GET /api/standards, /products, /qco, /schemes, /tests, /labs| PG_ONLY["backend/retrieval/supabase.py"]
    APP -->|/api/compliance/*| COMP["backend/services/compliance_agent/pipeline.py"]

    ORCH --> GRAPH["backend/agent/graph.py\n(Single LangGraph Orchestrator)"]
    GRAPH --> RET["backend/retrieval/hybrid.py\n(Structured SQL + Semantic Vector + Rerank)"]
    RET --> PG["Supabase PostgreSQL\n(schema: bis)"]
    RET --> QD["Qdrant Cloud\n(collection: bis_knowledge, BGE-M3)"]
    GRAPH --> GR["backend/agent/guardrails.py\n(Citation Validation & UNKNOWN Enforcement)"]
    GR --> RESP["Structured JSON Response\n(answer + citations + evidence + provenance)"]
```

---

## 2. Entrypoint & FastAPI Assembly

- **Combined runtime app:** `backend/services/compliance_api/app.py` imports the core FastAPI instance from `backend/api/main.py` and includes:
  - Core routes (`backend/api/routes_chat.py`, `routes_agent.py`, `routes_lookup.py`, `routes_search.py`, plus `/api/health`)
  - Compliance routes (`backend/services/compliance_api/routes.py`, prefix `/api/compliance`)
  - Frontend directory routes (`backend/services/compliance_api/fe_support.py`, prefix `/api/fe`)
- **Total mounted endpoints:** 29 OpenAPI paths.
- **CORS:** Configured via `CORS_ORIGINS` (defaults to `*` locally).

---

## 3. LangGraph Request Flow (`backend/agent/graph.py`)

Every chat or agent query enters **one** LangGraph state graph. Specialized roles (`standards`, `verification`, `compliance`, `comparison`) are routing policies under `backend/agent/nodes/`, sharing state (`state.py`), memory (`memory.py`), tools (`backend/tools/`), and guardrails (`guardrails.py`).

```mermaid
flowchart TD
    S([START]) --> UQ["understand_query\n(deterministic intent, entities, task classification)"]
    UQ -->|SIMPLE mode| QL["quick_lookup\n(direct Supabase / Qdrant lookup)"]
    UQ -->|AGENT mode| CP["create_plan\n(deterministic plan template)"]
    CP --> RSN["route_specialized_node\n(standards / verification / compliance / comparison policy)"]
    RSN --> ET["execute_tool\n(bounded loop: MAX_AGENT_STEPS = 8)"]
    ET -->|more steps| ET
    ET -->|done or limit reached| CE["collect_evidence"]
    QL --> CE
    CE --> SA["synthesize_answer\n(deterministic synthesis; optional LLM rewording only)"]
    SA --> VC["validate_citations\n(guardrails.py)"]
    VC --> FIN["finalize\n(memory update + response envelope)"]
    FIN --> E([END])
```

### Key Graph Nodes

| Node | Module | Role |
|---|---|---|
| `understand_query` | `backend/intelligence/query_understanding.py` | Deterministic entity extraction (IS numbers, product text), intent/task classification, and `SIMPLE` vs `AGENT` routing |
| `quick_lookup` | `backend/agent/graph.py` | Fast path for single-fact lookups |
| `create_plan` | `backend/agent/planner.py` | Generates an ordered tool plan without an LLM call |
| `route_specialized_node` | `backend/agent/nodes/` | Applies domain routing policy (`standards`, `verification`, `compliance`, `comparison`) |
| `execute_tool` | `backend/agent/executor.py` | Calls registered tools from `backend/tools/` (capped at `MAX_AGENT_STEPS = 8`) |
| `collect_evidence` | `backend/agent/graph.py` | Aggregates structured bundles + semantic evidence chunks |
| `synthesize_answer` | `backend/intelligence/response_builder.py` | Builds a grounded answer deterministically; if `LLM_API_KEY` / `OPENAI_API_KEY` is configured, the LLM only rewords the grounded content |
| `validate_citations` | `backend/agent/guardrails.py` | Verifies citations and IS numbers against retrieved evidence |
| `finalize` | `backend/agent/graph.py` | Records conversation memory (`MEMORY_TURNS`) and returns the API payload |

---

## 4. Retrieval Pipeline (`backend/retrieval/`)

`HybridRetriever.retrieve()` merges authoritative structured records with semantic evidence chunks, then applies a deterministic reranker. **Raw database dumps are never passed directly to the LLM.**

1. **Structured SQL retrieval (`supabase.py` → `ingestion/retrieval_core/postgres_retriever.py`):**
   - Queries Supabase PostgreSQL schema `bis` (`is_master`, products, QCOs, schemes, tests, labs, manuals, notifications).
   - Uses an in-process TTL cache (`CACHE_TTL`, default `300s`).
   - Returns authoritative standard bundles first so resolved `canonical_is_number` values can anchor semantic search.
2. **Dense vector search (`qdrant.py` → `ingestion/retrieval_core/qdrant_retriever.py`):**
   - Embeds the query with `BAAI/bge-m3` (1024-dim dense vectors via `transformers`, CLS pooling).
   - Performs a general semantic pass against Qdrant collection `bis_knowledge`, plus focused passes filtered by up to 2 resolved `canonical_is_number` values (3 chunks each).
   - Deduplicates by `chunk_id`.
3. **Keyword overlap & deterministic reranking (`reranker.py`):**
   - Starts from each chunk's Qdrant similarity score (no separate BM25 service or ML reranker).
   - Adds bounded deterministic bonuses:
     - Exact IS match with resolved standards: `+0.35`
     - Document type authority weight (e.g., `IS_STANDARD`: `+0.30`, `PRODUCT_MANUAL`: `+0.25`, `QCO`: `+0.22`, `SCHEME` / `TEST_METHOD`: `+0.18`)
     - Query keyword overlap in document title: `+0.04`
     - Official URL domain (`bis.gov`, `indiacode`, `egazette`): `+0.05`
     - Clause present: `+0.03`, effective date/version present: `+0.02`, page present: `+0.01`
     - Short stub penalty (`< 60` chars): `-0.02`
   - Sorts descending, clamps score to `1.0`, and caps at `RERANK_TOP` (default `6`).

---

## 5. Grounding, Citations & Guardrails (`backend/agent/guardrails.py`)

Before returning a response:

- **`citations_from_evidence()`:** Constructs citations strictly from retrieved evidence items (`document_id`, `title`, `page`, `clause`, `source_url`).
- **`validate_citations()`:** Flags any citation missing an identifier or not present in the retrieved evidence set.
- **`screen_answer()`:**
  - Extracts every `IS <number>` mentioned in the generated text and flags any number absent from resolved bundles/evidence.
  - Forces `UNKNOWN` / "Insufficient evidence." when grounded evidence is absent.
  - Appends unresolved source conflicts instead of silently picking a side.

---

## 6. Compliance Readiness Pipeline (`backend/services/`)

The pre-audit workflow runs beside the chat/agent API and registers 13 additional tools into the shared tool registry (`backend/tools/registry.py`):

1. **Audit creation & upload (`compliance_agent/store.py`):** Stores user files locally under `backend/data/audits/<audit_id>/` (never inserted into the official BIS Qdrant collection).
2. **Document processing (`documents/`):** Extracts text via PyMuPDF, `python-docx`, `openpyxl`, or plain text with optional Tesseract OCR fallback; classifies document type (keyword rules first, LLM only when ambiguous); extracts evidence fields with page citations via regex.
3. **Requirement lookup (`compliance/requirements.py`):** Pulls official BIS requirements via the shared core tools (`find_product`, `get_standard`, `get_qco`, `get_scheme`, `get_product_manual`, `get_tests`, `find_labs`).
4. **Matching, decision & scoring (`compliance/`):** Evaluates `PASS` / `GAP` / `UNKNOWN` per requirement, computes the readiness score, builds remediation steps, generates Markdown reports, and supports re-check after uploading updated documents.

---

## 7. Cross-Layer Loader Mechanics

To avoid module-name collisions while keeping behavior unchanged, `backend/retrieval/_phase4_loader.py` loads `ingestion/config.py`, `ingestion/loaders/{supabase,qdrant}/connect.py`, and `ingestion/retrieval_core/{postgres,qdrant}_retriever.py` by file path under distinct aliases, binding `ingestion/config.py` during module execution. Similarly, `backend/services/config.py` loads `backend/config.py` under the alias `phase5_config` and re-exports runtime knobs.
