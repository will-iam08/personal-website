import { useEffect, useRef } from 'react'
import type { Locale, Project } from '@/types/portfolio'
import { prefersReducedMotion } from './detect'
import { month } from './Showcase'
import { T } from './strings'

/**
 * Focused project view (lazy chunk, opened from the showcase): timeline, key numbers counting up, stack, repo link.
 * Every entry comes from src/content (period, repo facts read from GitHub, metrics, stack, links); nothing is invented.
 * Esc, the close button or a click outside closes it; focus moves into the dialog and back to the opener.
 */

const strip = (s: string) => s.replace(/`/g, '')
const linkHref = (href: string) => (href.startsWith('/') || href.startsWith('http') ? href : `https://${href}`)

/** Count every number inside a metric value up from 0 (e.g. "90–100%", "320+ / 120+", "128×64"); text stays as is. */
function Counter({ value }: { value: string }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || prefersReducedMotion()) return
    const parts = value.split(/(\d+(?:\.\d+)?)/)
    if (parts.length < 2) return
    const t0 = performance.now()
    const D = 1400
    let raf = 0
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / D)
      const e = 1 - Math.pow(1 - k, 4)
      el.textContent = parts.map((s, i) => (i % 2 ? String(Math.round(parseFloat(s) * e)) : s)).join('')
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <b ref={ref}>{value}</b>
}

/** "Oct 2026 – Nov 2026" / "Sep 2026 – Present" → start and end labels as written in the content */
function span(period: string): [string, string | null] {
  const [a, b] = period.split(/\s+[–-]\s+/)
  return [a?.trim() ?? period, b?.trim() ?? null]
}

export default function ProjectDetail({ p, l, onClose }: { p: Project; l: Locale; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const closeBtn = useRef<HTMLButtonElement>(null)
  /** an outside click closes only when it both starts and ends on the backdrop (a text drag out of the box does not) */
  const downOut = useRef(false)

  useEffect(() => {
    closeBtn.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
      } else if (e.key === 'Tab' && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>('a[href], button')]
        if (!f.length) return
        const first = f[0]
        const last = f[f.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    const html = document.documentElement
    const prev = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      html.style.overflow = prev
    }
  }, [onClose])

  // timeline: the period as written, the latest release and last push read from GitHub
  const [startL, endL] = span(p.period[l])
  const ongoing = !endL || /present|至今|今/i.test(endL)
  const tl: Array<{ when: string; what: string }> = [{ when: startL, what: endL ? T.tlStart[l] : p.role[l] }]
  if (p.repo?.release) tl.push({ when: p.repo.release, what: T.tlRelease[l] })
  if (p.repo) tl.push({ when: month(p.repo.updated, l), what: T.tlPush[l] })
  if (endL) tl.push({ when: endL, what: ongoing ? T.tlNow[l] : T.tlEnd[l] })

  return (
    <div className="ab-dlg" onPointerDown={(e) => (downOut.current = e.target === e.currentTarget)}
      onClick={(e) => downOut.current && e.target === e.currentTarget && onClose()} data-testid="project-dialog">
      <div className="ab-dlg__box" ref={box} role="dialog" aria-modal="true" aria-labelledby="ab-dlg-t">
        <header className="ab-dlg__head">
          <p className="ab-dlg__k">
            {p.chapter} · {p.shortTitle[l]}
          </p>
          <button type="button" className="ab-dlg__x" onClick={onClose} ref={closeBtn} aria-label={T.close[l]} data-testid="dialog-close">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
              <path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        <h3 id="ab-dlg-t">{p.title[l]}</h3>
        <p className="ab-meta">
          {p.role[l]} · {p.period[l]}
        </p>
        <p className="ab-lead">{p.summary[l]}</p>

        <div className="ab-dlg__grid">
          <section>
            <h4>{T.timeline[l]}</h4>
            <ol className="ab-tl">
              {tl.map((t, i) => (
                <li key={i} style={{ ['--d' as string]: `${i * 120}ms` }}>
                  <time>{t.when}</time>
                  <span>{t.what}</span>
                </li>
              ))}
            </ol>
          </section>
          {p.metrics.length > 0 && (
            <section>
              <h4>{T.keyMetrics[l]}</h4>
              <dl className="ab-dlg__nums">
                {p.metrics.map((m, k) => (
                  <div key={k}>
                    <dt>
                      <Counter value={m.value} />
                    </dt>
                    <dd>{m.label[l]}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>

        <section>
          <h4>{T.highlights[l]}</h4>
          <ul className="ab-bullets">
            {p.highlights.map((h, k) => (
              <li key={k}>{strip(h[l])}</li>
            ))}
          </ul>
        </section>
        <section>
          <h4>{T.stack[l]}</h4>
          <ul className="ab-chips">
            {p.stack.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </section>
        <p className="ab-dlg__links">
          {p.repo && (
            <a className="ab-btn ab-btn--main ab-btn--sm" href={p.repo.url} target="_blank" rel="noreferrer" data-testid="dialog-repo">
              {T.repoLink[l]} ↗
            </a>
          )}
          {p.links
            .filter((k) => !p.repo || linkHref(k.href) !== p.repo.url)
            .slice(0, 2)
            .map((k) => (
              <a key={k.href} className="ab-btn ab-btn--sm" href={linkHref(k.href)} target="_blank" rel="noreferrer">
                {k.label[l]} ↗
              </a>
            ))}
        </p>
      </div>
    </div>
  )
}
