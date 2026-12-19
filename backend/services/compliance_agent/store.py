"""Audit context store: one JSON file per audit, simple index (spec 27/29).

Local storage only. No Postgres tables, no cloud. User documents live under
phase6/data/audits/<audit_id>/ and NEVER enter the BIS Qdrant collection.
"""
import hashlib
import hmac
import json
import os
import re
import secrets
import time
import uuid

import config as cfg


def _audit_dir(audit_id):
    d = os.path.join(cfg.UPLOADS_DIR, audit_id)
    os.makedirs(d, exist_ok=True)
    return d


def _path(audit_id):
    return os.path.join(_audit_dir(audit_id), "audit_context.json")


def _safe_id(audit_id):
    """audit ids are uuid4 hex we generate; sanitize anyway (defense in depth)."""
    return re.sub(r"[^a-zA-Z0-9\-]", "", str(audit_id))[:40]


def new_audit(product_text, session_id=""):
    """Creates the audit context (spec section 29 shape) with secure access token."""
    audit_id = "AUD-%s" % uuid.uuid4().hex[:12]
    access_token = secrets.token_urlsafe(32)
    token_hash = hashlib.sha256(access_token.encode("utf-8")).hexdigest()
    ctx = {"audit_id": audit_id,
           "token_hash": token_hash,
           "session_id": str(session_id or "")[:80],
           "product_text": product_text[:400],
           "created_at": time.strftime("%Y-%m-%d %H:%M:%S"),
           "status": "CREATED",
           "product": None, "bis_context": {},
           "documents": [], "evidence": [],
           "requirements": [], "results": [],
           "score": {}, "gaps": [], "remediation": [],
           "bis_sources": [], "report_md": ""}
    save(ctx)
    ctx["access_token"] = access_token
    return ctx


def verify_token(ctx, token):
    """Verifies that the provided token matches the audit's token_hash."""
    if not ctx:
        return False
    expected_hash = ctx.get("token_hash")
    if not expected_hash:
        # Fail closed: audits missing a token hash cannot be accessed without admin key.
        return False
    if not token:
        return False
    actual_hash = hashlib.sha256(str(token).strip().encode("utf-8")).hexdigest()
    return hmac.compare_digest(actual_hash, expected_hash)


def load(audit_id):
    p = _path(_safe_id(audit_id))
    if not os.path.exists(p):
        return None
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def save(ctx):
    audit_id = _safe_id(ctx.get("audit_id"))
    ctx["audit_id"] = audit_id
    to_save = dict(ctx)
    to_save.pop("access_token", None)  # Plaintext token is NEVER persisted
    with open(_path(audit_id), "w", encoding="utf-8") as f:
        json.dump(to_save, f, indent=1, ensure_ascii=False)
    return audit_id


def list_audits(session_id=None, audit_ids=None):
    """List audits, restricted to session_id or explicit audit_ids when provided."""
    out = []
    if not os.path.isdir(cfg.UPLOADS_DIR):
        return out
    allowed_ids = set(audit_ids) if audit_ids else None
    for name in sorted(os.listdir(cfg.UPLOADS_DIR)):
        if allowed_ids is not None and name not in allowed_ids:
            continue
        p = os.path.join(cfg.UPLOADS_DIR, name, "audit_context.json")
        if os.path.exists(p):
            try:
                with open(p, encoding="utf-8") as f:
                    ctx = json.load(f)
                if session_id and ctx.get("session_id") != session_id:
                    continue
                out.append({"audit_id": ctx.get("audit_id"),
                            "product_text": ctx.get("product_text"),
                            "status": ctx.get("status"),
                            "documents": len(ctx.get("documents", [])),
                            "score": ctx.get("score", {}).get("score")})
            except Exception:
                continue
    return out


def uploads_dir(audit_id):
    return _audit_dir(_safe_id(audit_id))


def sanitize_filename(name):
    """Strip path/dangerous chars, keep extension, cap length."""
    name = os.path.basename(str(name or "upload"))
    name = re.sub(r"[^A-Za-z0-9._ ()\-]", "_", name)
    return name[:80] or "upload"


def validate_upload(filename, size_bytes):
    """Basic upload safety (spec 35): extension allowlist + size limit."""
    ext = os.path.splitext(filename)[1].lower()
    if ext not in cfg.ALLOWED_EXTENSIONS:
        return "unsupported file type: %s (allowed: %s)" % (
            ext, ", ".join(sorted(cfg.ALLOWED_EXTENSIONS)))
    if size_bytes > cfg.MAX_FILE_MB * 1024 * 1024:
        return "file too large (limit %d MB)" % cfg.MAX_FILE_MB
    return ""
