"""FastAPI app: BIS intelligent assistant backend. 11 endpoints, nothing more.

Runs with or without an LLM key (deterministic mode) and fails fast with a
clear message when Supabase/Qdrant credentials are missing - a Phase-5
connection problem never touches earlier phases.
"""
import sys
import os
import time
from collections import defaultdict, deque
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

import config as cfg  # noqa: E402

from api import auth as supabase_auth  # noqa: E402
from api import routes_agent, routes_chat, routes_lookup, routes_search  # noqa: E402

_disable_docs = cfg.get("DISABLE_DOCS", "").strip().lower() in ("1", "true", "yes")
app = FastAPI(
    title="BIS SIH26107 Intelligent Assistant",
    description="Phase-5 backend: single LangGraph orchestrator over Supabase "
                "PostgreSQL + Qdrant Cloud. No frontend here.",
    version="1.0.0",
    docs_url=None if _disable_docs else "/docs",
    redoc_url=None if _disable_docs else "/redoc",
    openapi_url=None if _disable_docs else "/openapi.json")

_RATE_LIMIT = int(cfg.get("RATE_LIMIT_PER_MIN", "30") or "30")
_RATE_BUCKETS = defaultdict(deque)
_LIMITED_PREFIXES = ("/api/chat", "/api/agent/run", "/api/search", "/api/compliance/audit")
_PUBLIC_API_PATHS = {"/api/health", "/api/auth/config"}


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    if _RATE_LIMIT > 0 and request.method == "POST" and any(
        request.url.path.startswith(p) for p in _LIMITED_PREFIXES
    ):
        fwd = request.headers.get("x-forwarded-for", "")
        ip = (fwd.split(",")[0].strip() if fwd else "") or (
            request.client.host if request.client else "unknown"
        )
        now = time.monotonic()
        cutoff = now - 60.0
        if len(_RATE_BUCKETS) > 1000:
            stale = [k for k, v in _RATE_BUCKETS.items() if not v or v[-1] < cutoff]
            for k in stale:
                _RATE_BUCKETS.pop(k, None)
        bucket = _RATE_BUCKETS[ip]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= _RATE_LIMIT:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please wait a minute and try again."},
            )
        bucket.append(now)
    return await call_next(request)


@app.middleware("http")
async def auth_middleware(request: Request, call_next):
    path = request.url.path
    if (
        request.method == "OPTIONS"
        or not path.startswith("/api/")
        or path in _PUBLIC_API_PATHS
        or not supabase_auth.is_auth_required()
    ):
        return await call_next(request)

    auth_hdr = request.headers.get("authorization", "")
    token = auth_hdr[7:].strip() if auth_hdr.lower().startswith("bearer ") else ""
    try:
        request.state.user = supabase_auth.verify_supabase_token(token)
    except supabase_auth.AuthError as e:
        return JSONResponse(
            status_code=e.status_code,
            content={"detail": e.detail},
            headers={"X-Auth-Error": "1"} if e.status_code == 401 else None,
        )
    return await call_next(request)

_cors_raw = cfg.get("CORS_ORIGINS", "").strip()
_cors_origins = [o.strip().rstrip("/") for o in _cors_raw.split(",") if o.strip()] if _cors_raw else ["*"]

app.add_middleware(
    CORSMiddleware, allow_origins=_cors_origins, allow_methods=["*"],
    allow_headers=["*"])   # defaults to * locally; set CORS_ORIGINS in prod

app.include_router(routes_chat.router, prefix="/api")
app.include_router(routes_agent.router, prefix="/api")
app.include_router(routes_search.router, prefix="/api")
app.include_router(routes_lookup.router, prefix="/api")


@app.on_event("startup")
def _maybe_prewarm_embedder():
    """Optionally warm BGE-M3 in a daemon thread so users skip cold-load wait."""
    if cfg.get("PREWARM_EMBEDDER", "").strip().lower() not in ("1", "true", "yes"):
        return
    import threading

    def _warm():
        try:
            from retrieval.qdrant import _impl
            _impl().load_model()
        except Exception as e:
            sys.stderr.write("[prewarm] skipped (%s: %s)\n" % (type(e).__name__, str(e)[:120]))

    threading.Thread(target=_warm, daemon=True, name="bge-m3-prewarm").start()


@app.get("/api/auth/config")
def auth_config():
    """Public Supabase Auth config (anon key only, never service_role)."""
    return supabase_auth.supabase_auth_config()


@app.get("/api/health")
def health():
    """Liveness + dependency readiness, secrets-free."""
    out = {"status": "ok", "phase": 5,
           "llm": "configured" if cfg.llm_configured() else "deterministic-mode",
           "supabase": _probe("pg"), "qdrant": _probe("qd")}
    out["status"] = "ok" if (out["supabase"]["ok"] and out["qdrant"]["ok"]) \
        else "degraded"
    return out


def _probe(which):
    """Cheap connectivity probe; never raises, never prints secrets."""
    try:
        if which == "pg":
            from tools._shared import supabase
            conn = supabase().impl.conn   # psycopg2: execute lives on cursors
            cur = conn.cursor()
            cur.execute("SELECT 1")
            cur.fetchone()
            cur.close()
            return {"ok": True}
        from tools._shared import qdrant
        qdrant().impl.client.get_collections()
        return {"ok": True}
    except SystemExit as e:
        return {"ok": False, "reason": "credentials missing", "exit": e.code}
    except Exception as e:
        return {"ok": False, "reason": str(type(e).__name__)}
