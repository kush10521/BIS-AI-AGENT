/* Centralized API client. The ONLY network layer — every call goes through
   the FastAPI backend (VITE_API_BASE_URL in prod, or /api dev proxy locally). */

const _envBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '')
export const API_BASE = _envBase ? (_envBase.endsWith('/api') ? _envBase : `${_envBase}/api`) : '/api'

export class ApiError extends Error {
  status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

let _authTokenProvider: () => string | null = () => null
let _onUnauthorized: (() => void) | null = null

export function setAuthTokenProvider(fn: () => string | null) {
  _authTokenProvider = fn
}

export function setUnauthorizedHandler(fn: (() => void) | null) {
  _onUnauthorized = fn
}

export function getAuthAccessToken(): string | null {
  try {
    return _authTokenProvider()
  } catch {
    return null
  }
}

export function getSessionId(): string {
  try {
    let sid = localStorage.getItem('bis_session_id')
    if (!sid) {
      sid = 'SESS-' + Math.random().toString(36).substring(2, 12) + Date.now().toString(36)
      localStorage.setItem('bis_session_id', sid)
    }
    return sid
  } catch {
    return 'SESS-local'
  }
}

export function saveAuditToken(auditId: string, token: string) {
  if (!auditId || !token) return
  try {
    const existing = JSON.parse(localStorage.getItem('bis_audit_tokens') || '{}')
    existing[auditId] = token
    localStorage.setItem('bis_audit_tokens', JSON.stringify(existing))
  } catch { /* ignore storage errors */ }
}

export function getAuditToken(auditId: string): string | null {
  if (!auditId) return null
  try {
    const existing = JSON.parse(localStorage.getItem('bis_audit_tokens') || '{}')
    return existing[auditId] || null
  } catch {
    return null
  }
}

export function getSavedAuditIds(): string[] {
  try {
    const existing = JSON.parse(localStorage.getItem('bis_audit_tokens') || '{}')
    return Object.keys(existing)
  } catch {
    return []
  }
}

async function request<T>(path: string, init?: RequestInit, timeoutMs = 120000): Promise<T> {
  const ctrl = new AbortController()
  const externalSignal = init?.signal
  let timedOut = false
  const onExternalAbort = () => ctrl.abort()
  if (externalSignal) {
    if (externalSignal.aborted) ctrl.abort()
    else externalSignal.addEventListener('abort', onExternalAbort, { once: true })
  }
  const timer = setTimeout(() => { timedOut = true; ctrl.abort() }, timeoutMs)

  const auditMatch = path.match(/\/compliance\/audit\/([a-zA-Z0-9\-]+)/)
  const auditToken = auditMatch ? getAuditToken(auditMatch[1]) : null

  const authHeaders: Record<string, string> = {
    'X-Session-ID': getSessionId(),
  }
  const accessToken = getAuthAccessToken()
  if (accessToken) {
    authHeaders['Authorization'] = `Bearer ${accessToken}`
  }
  if (auditToken) {
    authHeaders['X-Audit-Token'] = auditToken
  }

  try {
    const res = await fetch(API_BASE + path, {
      ...init,
      signal: ctrl.signal,
      headers: {
        ...authHeaders,
        ...(init?.headers || {}),
        ...(init?.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      },
    })
    if (!res.ok) {
      if (res.status === 401 && res.headers.get('x-auth-error') === '1' && _onUnauthorized) {
        _onUnauthorized()
      }
      let detail = ''
      try { const j = await res.json(); detail = j.detail || JSON.stringify(j).slice(0, 180) } catch { /* ignore */ }
      throw new ApiError(detail || `Request failed (${res.status})`, res.status)
    }
    return (await res.json()) as T
  } catch (e: any) {
    if (e.name === 'AbortError') {
      throw new ApiError(timedOut ? 'The request timed out. Please try again.' : 'Search cancelled.', 0)
    }
    if (e instanceof ApiError) throw e
    throw new ApiError('BIS Assistant service is temporarily unavailable.', 0)
  } finally {
    clearTimeout(timer)
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort)
  }
}

export const get = <T>(path: string, timeoutMs?: number) => request<T>(path, { method: 'GET' }, timeoutMs)
export const post = <T>(path: string, body?: any, timeoutMs?: number, signal?: AbortSignal) =>
  request<T>(path, { method: 'POST', body: body !== undefined ? JSON.stringify(body) : undefined, signal }, timeoutMs)
export const postForm = <T>(path: string, form: FormData, timeoutMs?: number) =>
  request<T>(path, { method: 'POST', body: form }, timeoutMs)

export function qs(params: Record<string, string | number | undefined | null>): string {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') u.set(k, String(v))
  }
  const s = u.toString()
  return s ? `?${s}` : ''
}
