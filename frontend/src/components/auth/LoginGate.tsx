/* Full-app login gate rendered when AUTH_REQUIRED=1 and no user session exists. */
import React, { useState } from 'react'
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, ShieldCheck } from 'lucide-react'
import { useAuth } from '../../contexts/AuthContext'
import { useLang } from '../../contexts/AppContext'

const GOOGLE_ICON = (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flexShrink: 0 }}>
    <path fill="#4285F4" d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.44 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.27v3.11A12 12 0 0 0 12 24z" />
    <path fill="#FBBC05" d="M5.28 14.3A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.38-2.3V6.59H1.27A12 12 0 0 0 0 12c0 1.94.46 3.77 1.27 5.41l4.01-3.11z" />
    <path fill="#EA4335" d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.59L5.28 9.7c.95-2.84 3.6-4.95 6.72-4.95z" />
  </svg>
)

export const LoginGate: React.FC = () => {
  const { signIn, signUp, signInWithGoogle, oauthError, clearOauthError, configured } = useAuth()
  const { lang, setLang } = useLang()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')

  const hi = lang === 'hi'

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setInfo('')
    clearOauthError()
    if (!email.trim() || !password) {
      setError(hi ? 'कृपया ईमेल और पासवर्ड दर्ज करें।' : 'Please enter your email and password.')
      return
    }
    if (mode === 'signup' && password.length < 6) {
      setError(hi ? 'पासवर्ड कम से कम 6 अक्षरों का होना चाहिए।' : 'Password must be at least 6 characters.')
      return
    }
    setBusy(true)
    const res = mode === 'signin' ? await signIn(email, password) : await signUp(email, password)
    setBusy(false)
    if (!res.ok) {
      setError(res.error || (hi ? 'कुछ गलत हो गया।' : 'Something went wrong.'))
    } else if (res.message) {
      const msg = hi
        ? (res.message.includes('confirm your email')
            ? 'खाता बन गया! कृपया ईमेल की पुष्टि करें और फिर साइन इन करें।'
            : 'खाता सफलतापूर्वक बन गया! आगे बढ़ने के लिए कृपया अपने ईमेल और पासवर्ड से साइन इन करें।')
        : res.message
      setInfo(msg)
      setMode('signin')
      setPassword('')
    }
  }

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px 16px',
      background: 'radial-gradient(circle at top, rgba(11,59,96,0.08), transparent 55%), var(--bg-app, #f8fafc)',
      position: 'relative',
    }}>
      <div style={{ position: 'absolute', top: 18, right: 20 }}>
        <div className="omnibar-mode nav-lang" role="group" aria-label="Language">
          <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>EN</button>
          <button type="button" className={lang === 'hi' ? 'active' : ''} onClick={() => setLang('hi')}>हिन्दी</button>
        </div>
      </div>

      <div style={{
        width: '100%',
        maxWidth: 420,
        background: 'var(--bg-surface, #fff)',
        border: '1px solid var(--border-default, #e2e8f0)',
        borderRadius: 16,
        boxShadow: '0 18px 45px rgba(15, 23, 42, 0.08)',
        padding: '32px 28px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 22 }}>
          <svg width="40" height="44" viewBox="0 0 44 48" aria-label="BIS" role="img" style={{ flexShrink: 0 }}>
            <circle cx="22" cy="24" r="20" fill="none" stroke="var(--primary-navy)" strokeWidth="2.6" />
            <text x="22" y="21.5" textAnchor="middle" fontFamily="var(--font-heading)" fontWeight="800" fontSize="12.5" fill="var(--primary-navy)">BIS</text>
            <text x="22" y="33" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="600" fontSize="6.2" fill="var(--primary-navy)">मानक</text>
            <path d="M8 38 L36 38" stroke="var(--primary-navy)" strokeWidth="1.4" />
            <path d="M14 41.5 L30 41.5" stroke="var(--primary-navy)" strokeWidth="1" />
          </svg>
          <div>
            <h1 style={{
              margin: 0,
              fontFamily: 'var(--font-heading)',
              fontSize: '1.25rem',
              fontWeight: 800,
              color: 'var(--primary-navy-dark)',
              lineHeight: 1.2,
            }}>
              {hi ? 'बीएसएस इंटेलिजेंट असिस्टेंट' : 'BIS Intelligent Assistant'}
            </h1>
            <p className="muted" style={{ margin: '2px 0 0', fontSize: '0.78rem' }}>
              {hi ? 'भारतीय मानकों के लिए प्रमाणित एआई सहायक' : 'Evidence-backed Indian Standards workspace'}
            </p>
          </div>
        </div>

        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: 6,
          padding: 4,
          background: '#f1f5f9',
          borderRadius: 10,
          marginBottom: 20,
        }}>
          <button
            type="button"
            onClick={() => { setMode('signin'); setError(''); setInfo(''); clearOauthError() }}
            style={{
              border: 'none',
              borderRadius: 7,
              padding: '8px 10px',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              background: mode === 'signin' ? '#fff' : 'transparent',
              color: mode === 'signin' ? 'var(--primary-navy-dark)' : 'var(--text-secondary)',
              boxShadow: mode === 'signin' ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
            }}
          >
            {hi ? 'साइन इन' : 'Sign In'}
          </button>
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); setInfo(''); clearOauthError() }}
            style={{
              border: 'none',
              borderRadius: 7,
              padding: '8px 10px',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              background: mode === 'signup' ? '#fff' : 'transparent',
              color: mode === 'signup' ? 'var(--primary-navy-dark)' : 'var(--text-secondary)',
              boxShadow: mode === 'signup' ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
            }}
          >
            {hi ? 'नया खाता' : 'Create Account'}
          </button>
        </div>

        {!configured && (
          <div style={{
            display: 'flex', gap: 8, alignItems: 'flex-start',
            padding: '10px 12px', borderRadius: 10, marginBottom: 14,
            background: '#fef3c7', color: '#92400e', fontSize: '0.8rem',
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              {hi
                ? 'सर्वर पर Supabase Auth कॉन्फ़िगर नहीं है।'
                : 'Supabase Auth is not configured on the server yet (set SUPABASE_URL and SUPABASE_ANON_KEY in .env).'}
            </span>
          </div>
        )}

        {(error || oauthError) && (
          <div role="alert" style={{
            display: 'flex', gap: 8, alignItems: 'flex-start',
            padding: '10px 12px', borderRadius: 10, marginBottom: 14,
            background: '#fee2e2', color: '#991b1b', fontSize: '0.82rem',
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{error || oauthError}</span>
          </div>
        )}

        {info && (
          <div role="status" style={{
            display: 'flex', gap: 8, alignItems: 'flex-start',
            padding: '10px 12px', borderRadius: 10, marginBottom: 14,
            background: '#dcfce7', color: '#166534', fontSize: '0.82rem',
          }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{info}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {hi ? 'ईमेल पता' : 'Email address'}
            </span>
            <div style={{ position: 'relative' }}>
              <Mail size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px 10px 38px',
                  borderRadius: 10,
                  border: '1px solid var(--border-default, #cbd5e1)',
                  fontSize: '0.9rem',
                  outline: 'none',
                  background: '#fff',
                  color: '#0f172a',
                }}
              />
            </div>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              {hi ? 'पासवर्ड' : 'Password'}
            </span>
            <div style={{ position: 'relative' }}>
              <Lock size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type={showPw ? 'text' : 'password'}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? (hi ? 'कम से कम 6 अक्षर' : 'At least 6 characters') : '••••••••'}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 40px 10px 38px',
                  borderRadius: 10,
                  border: '1px solid var(--border-default, #cbd5e1)',
                  fontSize: '0.9rem',
                  outline: 'none',
                  background: '#fff',
                  color: '#0f172a',
                }}
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'transparent',
                  border: 'none',
                  padding: 4,
                  cursor: 'pointer',
                  color: 'var(--text-muted)',
                  display: 'flex',
                }}
              >
                {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <button
            type="submit"
            disabled={busy || !configured}
            className="btn btn-primary"
            style={{
              marginTop: 4,
              width: '100%',
              justifyContent: 'center',
              padding: '11px 16px',
              borderRadius: 10,
              fontSize: '0.92rem',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {busy && <Loader2 size={16} style={{ animation: 'spin 0.8s linear infinite' }} />}
            {mode === 'signin'
              ? (hi ? 'साइन इन करें' : 'Sign In')
              : (hi ? 'खाता बनाएँ' : 'Create Account')}
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '18px 0 14px' }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border-default, #e2e8f0)' }} />
          <span className="muted" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
            {hi ? 'या' : 'OR'}
          </span>
          <div style={{ flex: 1, height: 1, background: 'var(--border-default, #e2e8f0)' }} />
        </div>

        <button
          type="button"
          disabled={busy || !configured}
          onClick={signInWithGoogle}
          style={{
            width: '100%',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            padding: '10px 16px',
            borderRadius: 10,
            border: '1px solid var(--border-default, #cbd5e1)',
            background: '#fff',
            color: '#0f172a',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: busy || !configured ? 'not-allowed' : 'pointer',
            opacity: busy || !configured ? 0.65 : 1,
            transition: 'background 0.15s ease',
          }}
        >
          {GOOGLE_ICON}
          <span>{hi ? 'Google के साथ जारी रखें' : 'Continue with Google'}</span>
        </button>

        <div style={{
          marginTop: 20,
          paddingTop: 14,
          borderTop: '1px solid var(--border-default, #e2e8f0)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: '0.73rem',
          color: 'var(--text-muted)',
        }}>
          <ShieldCheck size={15} style={{ color: 'var(--primary-navy)', flexShrink: 0 }} />
          <span>
            {hi
              ? 'यह एक स्वतंत्र एआई सहायक प्रोजेक्ट है, आधिकारिक बीआईएस पोर्टल नहीं।'
              : 'Independent AI project powered by Supabase Auth — not an official BIS portal.'}
          </span>
        </div>
      </div>
    </div>
  )
}
