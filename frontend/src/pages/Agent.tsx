import React, { useEffect, useRef, useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { Bot, Play, CheckCircle2, Loader2, ShieldCheck, Package, Award, FlaskConical, ListChecks, FileText, GitCompareArrows, BookMarked, Copy, Square } from 'lucide-react'
import { agentApi } from '../api'
import { useLang, useToast } from '../contexts/AppContext'
import { PageHeader, StatusBadge, SourceCard, ErrorState } from '../components/common'
import { FormattedAnswer } from '../components/common/FormattedAnswer'
import type { AgentRunResponse } from '../types/api'
import type { TKey } from '../i18n'

/* friendly progress labels — no internal terminology shown to users */
const PHASES_EN = ['Understanding request', 'Resolving product', 'Finding standard', 'Checking QCO', 'Checking scheme', 'Finding requirements', 'Preparing answer']
const PHASES_HI = ['अनुरोध समझना', 'उत्पाद पहचानना', 'मानक खोजना', 'क्यूसीओ जाँचना', 'योजना जाँचना', 'आवश्यकताएँ खोजना', 'उत्तर तैयार करना']

const TEMPLATES: { key: TKey; icon: React.ElementType; prompt: string }[] = [
  { key: 'tplResearch', icon: BookMarked, prompt: 'Research the standard IS 17631: title, scope, status, applicable products and QCO.' },
  { key: 'tplProduct', icon: Package, prompt: 'Check the BIS requirements for electric kettles: applicable standard, QCO and scheme.' },
  { key: 'tplCertPath', icon: Award, prompt: 'Find the certification path for pressure cookers: standard, QCO, scheme and what is mandatory.' },
  { key: 'tplFindLabs', icon: FlaskConical, prompt: 'Find BIS-recognized laboratories that can test toys or helmets.' },
  { key: 'tplChecklist', icon: ListChecks, prompt: 'Prepare a compliance checklist for cement under BIS standards with tests and documents needed.' },
  { key: 'tplDocs', icon: FileText, prompt: 'Analyze which documents I need for BIS ISI Mark certification.' },
  { key: 'tplCompare', icon: GitCompareArrows, prompt: 'Compare IS 17631 and IS 2347: scope, products and requirements.' },
]

const Agent: React.FC = () => {
  const { t, lang } = useLang()
  const { push } = useToast()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const [task, setTask] = useState('')
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const [result, setResult] = useState<AgentRunResponse | null>(null)
  const [error, setError] = useState('')
  const [convId] = useState(() => `agent-${Date.now().toString(36)}`)
  const abortRef = useRef<AbortController | null>(null)
  const phases = lang === 'hi' ? PHASES_HI : PHASES_EN

  useEffect(() => () => { abortRef.current?.abort() }, [])

  useEffect(() => {
    if (!busy) { setElapsed(0); return }
    const start = Date.now()
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(id)
  }, [busy])

  const cancel = () => {
    abortRef.current?.abort()
    abortRef.current = null
  }

  const run = async (text: string) => {
    const q = text.trim()
    if (!q || busy) return
    const ctrl = new AbortController()
    abortRef.current = ctrl
    setBusy(true); setError(''); setResult(null); setPhase(0)
    const timer = setInterval(() => setPhase((p) => Math.min(p + 1, phases.length - 1)), 2600)
    try {
      const res = await agentApi.run(q, convId, lang, ctrl.signal)
      setResult(res)
      if (res.status && res.status !== 'COMPLETED' && res.status !== 'UNKNOWN') {
        push('warning', `Task finished with status: ${res.status}`)
      }
    } catch (e: any) {
      setError(e.message || t('tryAgain'))
    } finally {
      clearInterval(timer)
      abortRef.current = null
      setBusy(false)
    }
  }

  useEffect(() => { const q = params.get('q'); if (q) run(q) /* eslint-disable-next-line */ }, [])

  const isNumber = (result?.entities?.is_number || (result?.entities as any)?.resolved_is?.match(/\d+/)?.[0]) as string | undefined

  return (
    <div className="fade-in">
      <PageHeader crumb="AI AGENT" title={t('agentTitle')} sub={t('agentSub')} />

      <div className="bis-card card-accent-agent" style={{ padding: 20 }}>
        <label htmlFor="agent-task" className="muted" style={{ fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase' }}>
          {t('agentPlaceholder')}
        </label>
        <div className="omnibar" style={{ marginTop: 10, boxShadow: 'var(--shadow-sm)' }}>
          <Bot size={19} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
          <input id="agent-task" value={task} onChange={(e) => setTask(e.target.value)}
            placeholder={t('agentPlaceholder')} disabled={busy}
            onKeyDown={(e) => { if (e.key === 'Enter') run(task) }} />
          <button className="btn btn-accent" onClick={() => run(task)} disabled={busy || !task.trim()}>
            {busy ? <Loader2 size={15} className="spin" /> : <Play size={15} />} {t('runAgentBtn')}
          </button>
        </div>
        <style>{`.spin { animation: spin 0.8s linear infinite; }`}</style>
      </div>

      {/* templates */}
      <div className="bis-card" style={{ padding: 20, marginTop: 14 }}>
        <div className="muted" style={{ fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>
          {t('agentTemplates')}
        </div>
        <div className="agent-tpl-grid">
          {TEMPLATES.map((tpl) => (
            <button key={tpl.key} className="btn btn-secondary" style={{ justifyContent: 'flex-start', textAlign: 'left' }}
              disabled={busy} onClick={() => { setTask(tpl.prompt); run(tpl.prompt) }}>
              <tpl.icon size={14} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
              <span className="small">{t(tpl.key)}</span>
            </button>
          ))}
        </div>
      </div>

      {/* progress */}
      {busy && (
        <div className="bis-card card-accent-agent" style={{ padding: 20, marginTop: 14 }} aria-live="polite">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Loader2 size={15} style={{ animation: 'spin 0.8s linear infinite', color: 'var(--accent-cyan)' }} />
              <strong className="small" style={{ color: 'var(--aiagent-text)' }}>
                {t('agentWorking')}{elapsed > 0 ? ` (${elapsed}s)` : ''}
              </strong>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={cancel}>
              <Square size={12} /> {lang === 'hi' ? 'रोकें' : 'Cancel'}
            </button>
          </div>
          {phases.map((p, i) => (
            <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 0', opacity: i <= phase ? 1 : 0.4 }}>
              {i < phase
                ? <CheckCircle2 size={14} style={{ color: 'var(--status-pass)' }} />
                : i === phase
                  ? <Loader2 size={14} style={{ animation: 'spin 0.8s linear infinite', color: 'var(--accent-cyan)' }} />
                  : <span style={{ width: 14, height: 14, borderRadius: 9999, border: '1.5px solid var(--border-muted)', display: 'inline-block' }} />}
              <span className="small">{p} {i < phase ? '✓' : ''}</span>
            </div>
          ))}
        </div>
      )}

      {/* error */}
      {error && <div style={{ marginTop: 14 }}><ErrorState message={error} onRetry={() => run(task)} retryLabel={t('retry')} /></div>}

      {/* result */}
      {result && (
        <div className="fade-in" style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="bis-card card-accent-pass" style={{ padding: 0 }}>
            <div className="card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CheckCircle2 size={17} style={{ color: 'var(--status-pass)' }} />
                <h3 style={{ fontSize: '1rem' }}>{t('taskCompleted')}</h3>
                <StatusBadge kind="ai" label="AI-ASSISTED" />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="muted" style={{ fontSize: '0.75rem' }}>
                  {result.tools_used?.length || 0} steps · {Math.round((result.confidence || 0) * 100)}% {t('confidenceLabel').toLowerCase()}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '3px 7px' }}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(result.answer)
                      push('success', 'Summary copied')
                    } catch {
                      push('error', 'Copy failed')
                    }
                  }}
                  aria-label="Copy summary"
                >
                  <Copy size={13} />
                </button>
              </div>
            </div>
            <div className="card-body">
              <div className="muted" style={{ fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 6 }}>{t('summary')}</div>
              <FormattedAnswer text={result.answer} />

              <div className="link-row" style={{ marginTop: 16 }}>
                {isNumber && (
                  <>
                    <button className="btn btn-secondary btn-sm" onClick={() => nav(`/standards/${isNumber}`)}>
                      <ShieldCheck size={13} /> {t('viewStandard')}
                    </button>
                    <button className="btn btn-secondary btn-sm" onClick={() => nav(`/compliance?product=${encodeURIComponent(task)}`)}>
                      {t('startCompliance')}
                    </button>
                  </>
                )}
                <button className="btn btn-secondary btn-sm" onClick={() => nav('/ask')}>
                  {t('askFollowUp')}
                </button>
              </div>
            </div>
          </div>

          {result.citations?.length > 0 && (
            <div className="bis-card" style={{ padding: 20 }}>
              <div className="muted" style={{ fontSize: '0.6875rem', fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', marginBottom: 10 }}>{t('sources')}</div>
              <div className="agent-cite-grid">
                {result.citations.slice(0, 6).map((c, i) => (
                  <SourceCard key={i} title={c.title || c.document_id} clause={c.clause} page={c.page} url={c.source_url} />
                ))}
              </div>
            </div>
          )}

          {result.unresolved_items?.length > 0 && (
            <div className="bis-card" style={{ padding: '14px 18px', borderLeft: '4px solid #D97706' }}>
              <strong className="small" style={{ color: 'var(--status-gap)' }}>{t('nextSteps')}</strong>
              <ul className="small" style={{ marginTop: 6, paddingLeft: 18, color: 'var(--text-secondary)' }}>
                {result.unresolved_items.slice(0, 4).map((u: any, i: number) => <li key={i}>{String(u).slice(0, 160)}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default Agent
