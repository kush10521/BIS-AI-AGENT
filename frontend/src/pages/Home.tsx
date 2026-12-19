import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search, Bot, MessageSquareText, BookMarked, Package, Award,
  FlaskConical, ShieldCheck, LayoutGrid, ArrowRight, Sparkles,
} from 'lucide-react'
import { useLang } from '../contexts/AppContext'

const SAMPLE_PROMPTS = [
  { en: 'IS 17631:2022', hi: 'IS 17631:2022', q: 'What is IS 17631:2022?', mode: 'ask' as const },
  { en: 'Electric kettle QCO', hi: 'इलेक्ट्रिक केतली QCO', q: 'Does an electric kettle require BIS certification?', mode: 'ask' as const },
  { en: 'Testing labs for toys', hi: 'खिलौनों की टेस्टिंग लैब', q: 'Find BIS-recognized laboratories that can test toys or helmets.', mode: 'agent' as const },
  { en: 'Pressure cooker rules', hi: 'प्रेशर कुकर नियम', q: 'What QCO applies to pressure cookers?', mode: 'ask' as const },
]

const STATS = [
  { value: '1,760', en: 'Standards', hi: 'मानक' },
  { value: '313', en: 'Products', hi: 'उत्पाद' },
  { value: '446', en: 'Labs', hi: 'प्रयोगशालाएँ' },
  { value: '91', en: 'QCOs', hi: 'क्यूसीओ' },
]

const Home: React.FC = () => {
  const { t, lang } = useLang()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [mode, setMode] = useState<'ask' | 'agent'>('ask')

  const goQuery = (text: string, target: 'ask' | 'agent') => {
    const trimmed = text.trim()
    if (!trimmed) return
    nav(target === 'ask' ? `/ask?q=${encodeURIComponent(trimmed)}` : `/agent?q=${encodeURIComponent(trimmed)}`)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    goQuery(q, mode)
  }

  const quick: { icon: React.ElementType; title: string; sub: string; to: string }[] = [
    { icon: BookMarked, title: t('qaFindStandard'), sub: t('qaFindStandardSub'), to: '/standards' },
    { icon: Package, title: t('qaCheckProduct'), sub: t('qaCheckProductSub'), to: '/products' },
    { icon: Award, title: t('qaCertification'), sub: t('qaCertificationSub'), to: '/standards' },
    { icon: FlaskConical, title: t('qaLabs'), sub: t('qaLabsSub'), to: '/labs' },
    { icon: ShieldCheck, title: t('qaCompliance'), sub: t('qaComplianceSub'), to: '/compliance' },
    { icon: LayoutGrid, title: t('qaServices'), sub: t('qaServicesSub'), to: '/services' },
  ]

  return (
    <div className="fade-in home-wrap">
      {/* Clean modern hero */}
      <section className="home-hero">
        <h1 className="home-title">
          {lang === 'hi'
            ? 'भारतीय मानक, प्रमाणित स्रोतों के साथ।'
            : <>Indian Standards, <span className="home-title-accent">answered with proof.</span></>}
        </h1>
        <p className="home-sub">
          {lang === 'hi'
            ? 'मानक, QCO, प्रमाणन योजनाएँ, परीक्षण प्रयोगशालाएँ और अनुपालन जाँच — सब एक जगह।'
            : 'Search standards, QCOs, schemes, recognized labs, and compliance readiness.'}
        </p>

        {/* Modernized search omnibar */}
        <form className="omnibar omnibar-hero" onSubmit={submit}>
          <div className="omnibar-input-row">
            <span className="omnibar-icon-badge" aria-hidden="true">
              {mode === 'ask' ? <Search size={17} /> : <Sparkles size={17} />}
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={
                mode === 'ask'
                  ? t('omnibarPlaceholder')
                  : (lang === 'hi' ? 'एआई एजेंट को कार्य दें…' : 'Describe a compliance or research task…')
              }
              aria-label={t('omnibarPlaceholder')}
            />
          </div>
          <div className="omnibar-actions">
            <div className="omnibar-mode omnibar-mode-pill" role="group" aria-label="Mode">
              <button type="button" className={mode === 'ask' ? 'active' : ''} onClick={() => setMode('ask')}>
                <MessageSquareText size={13} /> {t('ask')}
              </button>
              <button type="button" className={mode === 'agent' ? 'active' : ''} onClick={() => setMode('agent')}>
                <Bot size={13} /> {t('agentMode')}
              </button>
            </div>
            <button className="btn btn-primary omnibar-submit omnibar-go" type="submit" disabled={!q.trim()}>
              <span>{mode === 'ask' ? t('askBisBtn') : t('runAgent')}</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </form>

        {/* Quick prompt chips (replaces duplicate Ask/Agent buttons) */}
        <div className="home-chips">
          <span className="home-chips-label">{lang === 'hi' ? 'उदाहरण:' : 'Try:'}</span>
          {SAMPLE_PROMPTS.map((item) => (
            <button
              key={item.q}
              type="button"
              className="prompt-chip"
              onClick={() => goQuery(item.q, item.mode)}
            >
              {lang === 'hi' ? item.hi : item.en}
            </button>
          ))}
        </div>

        {/* Real knowledge-base stats strip */}
        <div className="home-stats" aria-label="Knowledge base coverage">
          {STATS.map((st, idx) => (
            <React.Fragment key={st.en}>
              {idx > 0 && <span className="home-stat-sep" aria-hidden="true" />}
              <span className="home-stat">
                <strong>{st.value}</strong> {lang === 'hi' ? st.hi : st.en}
              </span>
            </React.Fragment>
          ))}
        </div>
      </section>

      {/* All 6 Quick Actions kept intact */}
      <section className="home-qa">
        <div className="home-qa-head">
          <h2>{t('quickActions')}</h2>
        </div>
        <div className="qa-grid">
          {quick.map((qa) => (
            <button key={qa.title} className="bis-card hoverable qa-card" onClick={() => nav(qa.to)}>
              <span className="qa-icon">
                <qa.icon size={18} strokeWidth={1.9} />
              </span>
              <span className="qa-text">
                <span className="qa-title">{qa.title}</span>
                <span className="qa-sub">{qa.sub}</span>
              </span>
              <ArrowRight size={15} className="qa-arrow" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      {/* Subtle independent-project note */}
      <p className="home-note">
        {lang === 'hi'
          ? 'स्वतंत्र एआई सहायक · आधिकारिक बीआईएस पोर्टल नहीं।'
          : 'Independent AI assistant grounded in official BIS data · Not an official BIS portal.'}
      </p>
    </div>
  )
}

export default Home
