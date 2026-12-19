import React, { useMemo } from 'react'

const SECTION_LABELS = [
  'Applicable Indian Standard',
  'Products',
  'Quality Control Orders',
  'Certification schemes',
  'Product Manual',
  'Required tests',
  'Recognized laboratories',
  'Supporting evidence',
]

const SECTION_RE = new RegExp(
  `(?=(?:${SECTION_LABELS.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?:\\s*\\([^)]*\\))?:)`,
  'g',
)

interface Section {
  label: string
  meta?: string
  body: string
}

function parseAnswer(text: string): Section[] | null {
  const cleaned = (text || '').trim()
  if (!cleaned) return null
  const parts = cleaned.split(SECTION_RE).map((s) => s.trim()).filter(Boolean)
  const sections: Section[] = []
  for (const part of parts) {
    const m = part.match(/^([A-Za-z ]+?)(\s*\([^)]*\))?:\s*([\s\S]+)$/)
    if (!m || !SECTION_LABELS.some((l) => l.toLowerCase() === m[1].trim().toLowerCase())) {
      return null // Freeform LLM text — fall back to clean paragraphs
    }
    sections.push({
      label: m[1].trim(),
      meta: m[2]?.trim(),
      body: m[3].trim().replace(/\.\s*$/, ''),
    })
  }
  return sections.length >= 2 ? sections : null
}

function dedupeItems(raw: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw.split(';')) {
    const s = item.trim().replace(/\.$/, '')
    if (!s) continue
    const key = s.toLowerCase().replace(/\s+/g, ' ')
    if (seen.has(key)) continue
    seen.add(key)
    out.push(s)
  }
  return out
}

const CHIP_SECTIONS = new Set(['Products', 'Required tests', 'Certification schemes'])

export const FormattedAnswer: React.FC<{ text: string }> = ({ text }) => {
  const sections = useMemo(() => parseAnswer(text), [text])

  if (!sections) {
    const paras = (text || '').split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    return (
      <div className="answer-prose">
        {paras.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
    )
  }

  return (
    <div className="answer-sections">
      {sections.map((sec, idx) => {
        const isChips = CHIP_SECTIONS.has(sec.label) && sec.body.includes(';')
        const isLabs = sec.label === 'Recognized laboratories' && sec.body.includes(';')
        const isHighlight = sec.label === 'Applicable Indian Standard'
        const items = (isChips || isLabs) ? dedupeItems(sec.body) : []

        return (
          <div key={idx} className={`answer-row${isHighlight ? ' answer-row-highlight' : ''}`}>
            <div className="answer-label">
              {sec.label}
              {sec.meta && <span className="answer-meta"> {sec.meta}</span>}
            </div>
            <div className="answer-value">
              {isChips && items.length > 0 ? (
                <div className="chip-list">
                  {items.map((item, j) => (
                    <span key={j} className="chip">{item}</span>
                  ))}
                </div>
              ) : isLabs && items.length > 0 ? (
                <ul className="answer-list">
                  {items.map((item, j) => (
                    <li key={j}>{item}</li>
                  ))}
                </ul>
              ) : (
                <span>{sec.body}</span>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
