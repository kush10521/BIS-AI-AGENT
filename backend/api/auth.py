"""Supabase Auth JWT verification helper (zero extra dependencies).

Verifies user access tokens via Supabase Auth's GET /auth/v1/user endpoint so
it works with both legacy HS256 and newer ES256/RS256 Supabase signing keys,
and immediately honors revoked/deleted sessions. Results are cached briefly
in-memory (keyed by SHA-256 of the token) to avoid cross-region round trips.
"""
import hashlib
import threading
import time

import requests

import config as cfg

_CACHE = {}
_CACHE_LOCK = threading.Lock()
_CACHE_MAX = 512


class AuthError(Exception):
    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def is_auth_required() -> bool:
    return cfg.get("AUTH_REQUIRED", "").strip().lower() in ("1", "true", "yes")


def supabase_auth_config() -> dict:
    """Public client configuration returned by GET /api/auth/config."""
    url = cfg.get("SUPABASE_URL", "").strip().rstrip("/")
    anon_key = cfg.get("SUPABASE_ANON_KEY", "").strip()
    return {
        "auth_required": is_auth_required(),
        "supabase_url": url,
        "supabase_anon_key": anon_key,
    }


def _cache_ttl() -> float:
    try:
        return max(0.0, float(cfg.get("AUTH_CACHE_TTL", "60") or "60"))
    except ValueError:
        return 60.0


def verify_supabase_token(token: str) -> dict:
    """Validate a Supabase Auth Bearer JWT and return minimal user info."""
    if not token or len(token) < 20:
        raise AuthError(401, "Authentication required. Please sign in.")

    url = cfg.get("SUPABASE_URL", "").strip().rstrip("/")
    anon_key = cfg.get("SUPABASE_ANON_KEY", "").strip()
    if not url or not anon_key:
        raise AuthError(503, "Authentication is enabled but Supabase Auth is not configured.")

    ttl = _cache_ttl()
    key = hashlib.sha256(token.encode("utf-8")).hexdigest()
    now = time.monotonic()

    if ttl > 0:
        with _CACHE_LOCK:
            hit = _CACHE.get(key)
            if hit and hit[0] > now:
                return hit[1]

    try:
        resp = requests.get(
            f"{url}/auth/v1/user",
            headers={
                "apikey": anon_key,
                "Authorization": f"Bearer {token}",
            },
            timeout=10,
        )
    except requests.RequestException:
        raise AuthError(503, "Authentication service is temporarily unavailable.")

    if resp.status_code in (401, 403):
        raise AuthError(401, "Session expired or invalid. Please sign in again.")
    if not resp.ok:
        raise AuthError(502, "Unable to verify authentication session.")

    data = resp.json() if resp.content else {}
    user = {
        "id": str(data.get("id") or ""),
        "email": str(data.get("email") or ""),
        "role": str(data.get("role") or "authenticated"),
    }
    if not user["id"]:
        raise AuthError(401, "Invalid authentication session.")

    if ttl > 0:
        with _CACHE_LOCK:
            if len(_CACHE) >= _CACHE_MAX:
                expired = [k for k, v in _CACHE.items() if v[0] <= now]
                for k in expired:
                    _CACHE.pop(k, None)
                if len(_CACHE) >= _CACHE_MAX:
                    _CACHE.pop(next(iter(_CACHE)), None)
            _CACHE[key] = (now + ttl, user)

    return user
