/* Supabase Auth context using GoTrue REST API directly (zero extra npm deps).
 * Reads public config from GET /api/auth/config so toggling AUTH_REQUIRED=1
 * on EC2 works with just a backend restart (no frontend rebuild needed). */
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { API_BASE, setAuthTokenProvider, setUnauthorizedHandler } from '../api/client'

const SESSION_KEY = 'bis_auth_session'

export interface AuthUser {
  id: string
  email: string
}

interface StoredSession {
  access_token: string
  refresh_token: string
  expires_at: number
  user: AuthUser
}

interface AuthConfig {
  auth_required: boolean
  supabase_url: string
  supabase_anon_key: string
}

export interface AuthResult {
  ok: boolean
  error?: string
  message?: string
}

interface AuthCtx {
  ready: boolean
  authRequired: boolean
  configured: boolean
  user: AuthUser | null
  oauthError: string
  clearOauthError: () => void
  signIn: (email: string, password: string) => Promise<AuthResult>
  signUp: (email: string, password: string) => Promise<AuthResult>
  signInWithGoogle: () => void
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthCtx>({
  ready: false,
  authRequired: false,
  configured: false,
  user: null,
  oauthError: '',
  clearOauthError: () => {},
  signIn: async () => ({ ok: false, error: 'Auth not ready' }),
  signUp: async () => ({ ok: false, error: 'Auth not ready' }),
  signInWithGoogle: () => {},
  signOut: async () => {},
})

function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredSession
    if (!parsed?.access_token || !parsed?.user?.id) return null
    return parsed
  } catch {
    return null
  }
}

function saveSession(session: StoredSession | null) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    /* ignore storage errors */
  }
}

function parseSupabaseSession(data: any): StoredSession | null {
  const token = data?.access_token
  const userId = data?.user?.id
  if (!token || !userId) return null
  const expiresIn = Number(data?.expires_in || 3600)
  return {
    access_token: String(token),
    refresh_token: String(data?.refresh_token || ''),
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user: {
      id: String(userId),
      email: String(data?.user?.email || ''),
    },
  }
}

function extractAuthError(data: any, fallback: string): string {
  return (
    data?.msg ||
    data?.error_description ||
    data?.error?.message ||
    (typeof data?.error === 'string' ? data.error : '') ||
    fallback
  )
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ready, setReady] = useState(false)
  const [config, setConfig] = useState<AuthConfig>({
    auth_required: false,
    supabase_url: '',
    supabase_anon_key: '',
  })
  const [session, setSession] = useState<StoredSession | null>(null)
  const [oauthError, setOauthError] = useState('')
  const sessionRef = useRef<StoredSession | null>(null)
  const configRef = useRef<AuthConfig>(config)

  const clearOauthError = useCallback(() => setOauthError(''), [])

  sessionRef.current = session
  configRef.current = config

  const updateSession = useCallback((next: StoredSession | null) => {
    sessionRef.current = next
    setSession(next)
    saveSession(next)
  }, [])

  const refreshWithToken = useCallback(async (cfg: AuthConfig, refreshToken: string): Promise<StoredSession | null> => {
    if (!cfg.supabase_url || !cfg.supabase_anon_key || !refreshToken) return null
    try {
      const res = await fetch(`${cfg.supabase_url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: cfg.supabase_anon_key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      if (!res.ok) return null
      const data = await res.json()
      return parseSupabaseSession(data)
    } catch {
      return null
    }
  }, [])

  useEffect(() => {
    setAuthTokenProvider(() => sessionRef.current?.access_token || null)
    setUnauthorizedHandler(() => {
      updateSession(null)
    })
    return () => {
      setAuthTokenProvider(() => null)
      setUnauthorizedHandler(null)
    }
  }, [updateSession])

  useEffect(() => {
    let cancelled = false
    async function init() {
      let fetchedCfg: AuthConfig = {
        auth_required: false,
        supabase_url: '',
        supabase_anon_key: '',
      }
      try {
        const res = await fetch(`${API_BASE}/auth/config`)
        if (res.ok) {
          const data = await res.json()
          fetchedCfg = {
            auth_required: Boolean(data?.auth_required),
            supabase_url: String(data?.supabase_url || '').replace(/\/+$/, ''),
            supabase_anon_key: String(data?.supabase_anon_key || ''),
          }
        }
      } catch {
        /* If config endpoint is unreachable, let app show its normal degraded state */
      }

      if (cancelled) return
      setConfig(fetchedCfg)
      configRef.current = fetchedCfg

      if (!fetchedCfg.auth_required) {
        updateSession(null)
        setReady(true)
        return
      }

      // Handle Google OAuth redirect callback (#access_token=... or ?error=...)
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
      const searchParams = new URLSearchParams(window.location.search)
      const cbError = hashParams.get('error_description') || searchParams.get('error_description') || hashParams.get('error') || searchParams.get('error')
      const cbAccessToken = hashParams.get('access_token')
      const cbRefreshToken = hashParams.get('refresh_token') || ''
      const cbExpiresIn = Number(hashParams.get('expires_in') || 3600)

      if (cbError) {
        window.history.replaceState(null, '', window.location.pathname)
        if (!cancelled) {
          setOauthError(cbError.replace(/\+/g, ' '))
          updateSession(null)
          setReady(true)
        }
        return
      }

      if (cbAccessToken && fetchedCfg.supabase_url && fetchedCfg.supabase_anon_key) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
        try {
          const userRes = await fetch(`${fetchedCfg.supabase_url}/auth/v1/user`, {
            headers: {
              apikey: fetchedCfg.supabase_anon_key,
              Authorization: `Bearer ${cbAccessToken}`,
            },
          })
          if (userRes.ok) {
            const userData = await userRes.json()
            if (userData?.id && !cancelled) {
              updateSession({
                access_token: cbAccessToken,
                refresh_token: cbRefreshToken,
                expires_at: Math.floor(Date.now() / 1000) + (Number.isFinite(cbExpiresIn) ? cbExpiresIn : 3600),
                user: {
                  id: String(userData.id),
                  email: String(userData.email || ''),
                },
              })
              setReady(true)
              return
            }
          }
          if (!cancelled) setOauthError('Google sign-in could not be verified. Please try again.')
        } catch {
          if (!cancelled) setOauthError('Unable to verify Google sign-in right now. Please try again.')
        }
        if (!cancelled) {
          updateSession(null)
          setReady(true)
        }
        return
      }

      const saved = loadSession()
      if (!saved || !fetchedCfg.supabase_url || !fetchedCfg.supabase_anon_key) {
        updateSession(null)
        setReady(true)
        return
      }

      const nowSec = Math.floor(Date.now() / 1000)
      if (saved.expires_at > nowSec + 60) {
        try {
          const verifyRes = await fetch(`${fetchedCfg.supabase_url}/auth/v1/user`, {
            headers: {
              apikey: fetchedCfg.supabase_anon_key,
              Authorization: `Bearer ${saved.access_token}`,
            },
          })
          if (verifyRes.ok) {
            if (!cancelled) {
              updateSession(saved)
              setReady(true)
            }
            return
          }
        } catch {
          if (!cancelled) {
            updateSession(saved)
            setReady(true)
          }
          return
        }
      }

      const refreshed = await refreshWithToken(fetchedCfg, saved.refresh_token)
      if (!cancelled) {
        updateSession(refreshed)
        setReady(true)
      }
    }

    init()
    return () => {
      cancelled = true
    }
  }, [refreshWithToken, updateSession])

  // Proactively refresh Supabase token 2 minutes before expiry
  useEffect(() => {
    if (!config.auth_required || !session?.refresh_token) return
    const nowSec = Math.floor(Date.now() / 1000)
    const waitMs = Math.max(15000, (session.expires_at - nowSec - 120) * 1000)
    const timer = setTimeout(async () => {
      const next = await refreshWithToken(configRef.current, session.refresh_token)
      if (next) updateSession(next)
      else updateSession(null)
    }, waitMs)
    return () => clearTimeout(timer)
  }, [config.auth_required, session, refreshWithToken, updateSession])

  const signIn = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const cfg = configRef.current
    if (!cfg.supabase_url || !cfg.supabase_anon_key) {
      return { ok: false, error: 'Authentication is not configured on the server yet.' }
    }
    try {
      const res = await fetch(`${cfg.supabase_url}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: {
          apikey: cfg.supabase_anon_key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: email.trim(), password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        return { ok: false, error: extractAuthError(data, 'Invalid email or password.') }
      }
      const next = parseSupabaseSession(data)
      if (!next) {
        return { ok: false, error: 'Sign-in succeeded but no session token was returned.' }
      }
      updateSession(next)
      return { ok: true }
    } catch {
      return { ok: false, error: 'Unable to reach authentication service. Please try again.' }
    }
  }, [updateSession])

  const signUp = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const cfg = configRef.current
    if (!cfg.supabase_url || !cfg.supabase_anon_key) {
      return { ok: false, error: 'Authentication is not configured on the server yet.' }
    }
    try {
      const res = await fetch(`${cfg.supabase_url}/auth/v1/signup`, {
        method: 'POST',
        headers: {
          apikey: cfg.supabase_anon_key,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: email.trim(), password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        return { ok: false, error: extractAuthError(data, 'Unable to create account.') }
      }
      const createdSession = parseSupabaseSession(data)
      if (createdSession) {
        // Do NOT auto-login after account creation; require explicit sign-in.
        try {
          await fetch(`${cfg.supabase_url}/auth/v1/logout`, {
            method: 'POST',
            headers: {
              apikey: cfg.supabase_anon_key,
              Authorization: `Bearer ${createdSession.access_token}`,
            },
          })
        } catch {
          /* ignore logout cleanup failure */
        }
        return {
          ok: true,
          message: 'Account created! Please sign in with your email and password to continue.',
        }
      }
      return {
        ok: true,
        message: 'Account created! Please check your email to confirm your account, then sign in.',
      }
    } catch {
      return { ok: false, error: 'Unable to reach authentication service. Please try again.' }
    }
  }, [])

  const signInWithGoogle = useCallback(() => {
    const cfg = configRef.current
    if (!cfg.supabase_url) {
      setOauthError('Authentication is not configured on the server yet.')
      return
    }
    setOauthError('')
    const redirectTo = encodeURIComponent(window.location.origin)
    window.location.assign(`${cfg.supabase_url}/auth/v1/authorize?provider=google&redirect_to=${redirectTo}`)
  }, [])

  const signOut = useCallback(async () => {
    const cfg = configRef.current
    const current = sessionRef.current
    updateSession(null)
    if (cfg.supabase_url && cfg.supabase_anon_key && current?.access_token) {
      try {
        await fetch(`${cfg.supabase_url}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: cfg.supabase_anon_key,
            Authorization: `Bearer ${current.access_token}`,
          },
        })
      } catch {
        /* local session is already cleared */
      }
    }
  }, [updateSession])

  const configured = Boolean(config.supabase_url && config.supabase_anon_key)

  return (
    <AuthContext.Provider
      value={{
        ready,
        authRequired: config.auth_required,
        configured,
        user: session?.user || null,
        oauthError,
        clearOauthError,
        signIn,
        signUp,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
