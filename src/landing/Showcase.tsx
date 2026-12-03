import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { Locale, OutlineId, Project } from '@/types/portfolio'
import type { OutlineArt } from './outlines'
import { prefersReducedMotion } from './detect'
import { Model3D } from './Model3D'
import { T } from './strings'

/**
 * Projects as an interactive showcase (v4). Each project is a slide: a stage with its pseudo-3D outline (./Model3D.tsx)
 * and the facts beside it (content from src/content, repo facts read from GitHub).
 *   navigation: ← / → / Home / End on the focused track, the arrow buttons, the progress rail, swipe (scroll-snap)
 *   the model: tilt, drag to rotate, explode, hotspots; a click (or the Details button) opens ./ProjectDetail.tsx, a lazy
 *   dialog with a timeline, animated key numbers, the stack and the repo link (Esc or a click outside closes it)
 * Reduced motion: outlines are shown fully drawn, nothing animates.
 */

const ProjectDetail = lazy(() => import('./ProjectDetail'))

let artPromise: Promise<Record<OutlineId, OutlineArt>> | null = null
const loadArt = () => (artPromise ??= import('./outlines').then((m) => m.OUTLINES))

/** A flat outline drawn in with a thin animated stroke (bench card, awards); paths load near the viewport. */
export function Outline({ id }: { id: OutlineId }) {
  const ref = useRef<SVGSVGElement>(null)
  const [art, setArt] = useState<OutlineArt | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let dead = false
    const go = () => void loadArt().then((all) => !dead && setArt(all[id])).catch(() => {})
    if (typeof IntersectionObserver === 'undefined') {
      go()
      return
    }
    const io = new IntersectionObserver((en) => {
      if (en.some((e) => e.isIntersecting)) {
        io.disconnect()
        go()
      }
    }, { rootMargin: '200px 400px' })
    io.observe(el)
    return () => {
      dead = true
      io.disconnect()
    }
  }, [id])
  return (
    <svg ref={ref} className="ab-ol" viewBox="0 0 400 260" aria-hidden data-ready={art ? '' : undefined} data-outline={id}>
      {art && (
        <>
          <g className="ab-ol__ghost">
            {art.paths.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
          <g className="ab-ol__draw">
            {art.paths.map((d, i) => (
              <path key={i} d={d} pathLength={1} style={{ ['--i' as string]: i } as CSSProperties} />
            ))}
            {art.nodes.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={2} style={{ ['--i' as string]: i } as CSSProperties} />
            ))}
          </g>
        </>
      )}
    </svg>
  )
}

const strip = (s: string) => s.replace(/`/g, '')
const linkHref = (href: string) => (href.startsWith('/') || href.startsWith('http') ? href : `https://${href}`)
export const month = (d: string, l: Locale) => {
  const [y, m] = d.split('-').map(Number)
  return l === 'zh' ? `${y} 年 ${m} 月` : new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

const touchy = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches

function Slide({ p, l, i, n, active, onOpen }: { p: Project; l: Locale; i: number; n: number; active: boolean; onOpen: () => void }) {
  return (
    <article className="ab-slide" id={`p-${p.id}`} data-i={i} data-active={active ? '' : undefined} aria-roledescription="slide" aria-label={`${i + 1} / ${n} · ${p.title[l]}`} data-testid="project-slide">
      <div className="ab-slide__stage">
        <span className="ab-slide__no" aria-hidden>
          {p.chapter}
        </span>
        {p.outline && <Model3D id={p.outline} l={l} onOpen={onOpen} label={`${T.model[l]} · ${p.shortTitle[l]}`} exLabel={T.explode[l]} />}
        <p className="ab-slide__hint" aria-hidden>
          {touchy() ? T.modelHintTouch[l] : T.modelHint[l]}
        </p>
      </div>
      <div className="ab-card__body">
        <h3>{p.title[l]}</h3>
        <p className="ab-meta">
          {p.role[l]} · {p.period[l]}
        </p>
        <p className="ab-lead">{p.tagline[l]}</p>
        <ul className="ab-bullets">
          {p.highlights.slice(0, 3).map((h, k) => (
            <li key={k}>{strip(h[l])}</li>
          ))}
        </ul>
        {p.metrics.length > 0 && (
          <dl className="ab-metrics">
            {p.metrics.slice(0, 3).map((m, k) => (
              <div key={k}>
                <dt>{m.value}</dt>
                <dd>{m.label[l]}</dd>
              </div>
            ))}
          </dl>
        )}
        {p.repo && (
          <p className="ab-repo">
            <a href={p.repo.url} target="_blank" rel="noreferrer" data-testid="repo-link">
              {p.repo.name}
            </a>
            <span>{p.repo.languages.join(' · ')}</span>
            {p.repo.release && <span>{p.repo.release}</span>}
            <span>
              {T.updated[l]} {month(p.repo.updated, l)}
            </span>
          </p>
        )}
        <p className="ab-slide__acts">
          <button type="button" className="ab-btn ab-btn--sm" onClick={onOpen} data-testid="project-details">
            {T.details[l]}
          </button>
          {p.links.slice(0, 2).map((k) => (
            <a key={k.href} className="ab-tlink" href={linkHref(k.href)} target="_blank" rel="noreferrer">
              {k.label[l]}
              <span aria-hidden> ↗</span>
            </a>
          ))}
        </p>
      </div>
    </article>
  )
}

export function Showcase({ items, l }: { items: Project[]; l: Locale }) {
  const track = useRef<HTMLDivElement>(null)
  const [idx, setIdx] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const opener = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const t = track.current
    if (!t || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (en) => {
        const best = en.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (best) setIdx(Number((best.target as HTMLElement).dataset.i))
      },
      { root: t, threshold: [0.6, 0.9] },
    )
    for (const c of t.children) io.observe(c)
    return () => io.disconnect()
  }, [items.length])

  const go = useCallback(
    (i: number) => {
      const t = track.current
      const n = items.length
      const k = Math.max(0, Math.min(n - 1, i))
      const el = t?.children[k] as HTMLElement | undefined
      if (!t || !el) return
      t.scrollTo({ left: el.offsetLeft - t.offsetLeft, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      setIdx(k)
    },
    [items.length],
  )

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button, a') && e.target !== e.currentTarget) return
    if (e.key === 'ArrowRight') go(idx + 1)
    else if (e.key === 'ArrowLeft') go(idx - 1)
    else if (e.key === 'Home') go(0)
    else if (e.key === 'End') go(items.length - 1)
    else return
    e.preventDefault()
  }

  const openAt = (i: number) => {
    opener.current = document.activeElement as HTMLElement | null
    setOpen(i)
  }
  const close = () => {
    setOpen(null)
    opener.current?.focus?.()
  }
  const n = items.length

  return (
    <div className="ab-show" data-reveal>
      <div className="ab-show__bar">
        <p className="ab-show__count" aria-live="polite">
          <b>{String(idx + 1).padStart(2, '0')}</b>
          <span> / {String(n).padStart(2, '0')}</span>
          <span className="ab-show__name">{items[idx]?.shortTitle[l]}</span>
        </p>
        <div className="ab-show__nav">
          <button type="button" className="ab-show__btn" onClick={() => go(idx - 1)} disabled={idx === 0} aria-label={T.prev[l]} data-testid="show-prev">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
              <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className="ab-show__btn" onClick={() => go(idx + 1)} disabled={idx === n - 1} aria-label={T.next[l]} data-testid="show-next">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
              <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      <div className="ab-show__track" ref={track} tabIndex={0} onKeyDown={onKey} role="region" aria-roledescription="carousel" aria-label={T.projects[l]} data-testid="show-track">
        {items.map((p, i) => (
          <Slide key={p.id} p={p} l={l} i={i} n={n} active={i === idx} onOpen={() => openAt(i)} />
        ))}
      </div>
      <div className="ab-show__rail" data-testid="show-progress">
        {items.map((p, i) => (
          <button key={p.id} type="button" aria-label={`${i + 1} · ${p.shortTitle[l]}`} aria-current={i === idx ? 'true' : undefined} onClick={() => go(i)}>
            <i style={{ ['--f' as string]: i < idx ? 1 : i === idx ? 1 : 0 } as CSSProperties} />
          </button>
        ))}
      </div>
      {open !== null && items[open] && (
        <Suspense fallback={null}>
          <ProjectDetail p={items[open]} l={l} onClose={close} />
        </Suspense>
      )}
    </div>
  )
}
