import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { Locale, OutlineId, Project } from '@/types/portfolio'
import type { OutlineArt } from './outlines'
import { prefersReducedMotion } from './detect'
import { T } from './strings'

/**
 * Projects as an interactive showcase. Each project is a slide: a stage with its line-art outline (./outlines.ts, lazy) over
 * a dimmed cover, and the facts beside it (content from src/content, repo facts read from GitHub).
 *   desktop: hovering or focusing a slide draws its outline in; ← / → (track focused), the arrow buttons or the dots move on
 *   phones:  swipe (scroll-snap); the slide in view draws its outline, a tap on the stage replays it
 * Reduced motion: outlines are shown fully drawn, no animation.
 */

let artPromise: Promise<Record<OutlineId, OutlineArt>> | null = null
const loadArt = () => (artPromise ??= import('./outlines').then((m) => m.OUTLINES))

/** An outline drawn in with an animated stroke; its paths load when it comes within ~200 px of the viewport. */
export function Outline({ id, replay = 0 }: { id: OutlineId; replay?: number }) {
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
          <g className="ab-ol__draw" key={replay}>
            {art.paths.map((d, i) => (
              <path key={i} d={d} pathLength={1} style={{ ['--i' as string]: i } as CSSProperties} />
            ))}
            {art.nodes.map(([x, y], i) => (
              <circle key={i} cx={x} cy={y} r={3} style={{ ['--i' as string]: i } as CSSProperties} />
            ))}
          </g>
        </>
      )}
    </svg>
  )
}

const strip = (s: string) => s.replace(/`/g, '')
const linkHref = (href: string) => (href.startsWith('/') || href.startsWith('http') ? href : `https://${href}`)
const month = (d: string, l: Locale) => {
  const [y, m] = d.split('-').map(Number)
  return l === 'zh' ? `${y} 年 ${m} 月` : new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en', { month: 'short', year: 'numeric', timeZone: 'UTC' })
}

function Slide({ p, l, i, n, active, replay, onStage }: { p: Project; l: Locale; i: number; n: number; active: boolean; replay: number; onStage: () => void }) {
  const cover = p.media[p.coverIndex]
  const img = cover?.kind === 'image' ? cover : p.media.find((m) => m.kind === 'image')
  return (
    <article
      className="ab-slide"
      data-i={i}
      data-active={active ? '' : undefined}
      data-accent={i % 2 ? 'amber' : 'teal'}
      aria-roledescription="slide"
      aria-label={`${i + 1} / ${n} · ${p.title[l]}`}
      data-testid="project-slide"
    >
      <div className="ab-slide__stage" onClick={onStage}>
        {img && <img src={img.src} alt={img.alt[l]} loading="lazy" decoding="async" width={img.width} height={img.height} />}
        {p.outline && <Outline id={p.outline} replay={replay} />}
        <span className="ab-slide__no" aria-hidden>
          {p.chapter}
        </span>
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
        <ul className="ab-chips" aria-label="stack">
          {p.stack.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
        {p.repo && (
          <p className="ab-repo">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
              <path d="M3 2h8l2 2v10H3zM6 6h4M6 9h4M6 12h2" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
            </svg>
            <a href={p.repo.url} target="_blank" rel="noreferrer">
              {p.repo.name}
            </a>
            <span>{p.repo.languages.join(' · ')}</span>
            {p.repo.release && <span>{p.repo.release}</span>}
            <span>
              {T.updated[l]} {month(p.repo.updated, l)}
            </span>
          </p>
        )}
        {p.links.length > 0 && (
          <p className="ab-links">
            {p.links.map((k) => (
              <a key={k.href} href={linkHref(k.href)} target="_blank" rel="noreferrer">
                {k.label[l]}
                <span aria-hidden> ↗</span>
              </a>
            ))}
          </p>
        )}
      </div>
    </article>
  )
}

export function Showcase({ items, l }: { items: Project[]; l: Locale }) {
  const track = useRef<HTMLDivElement>(null)
  const [idx, setIdx] = useState(0)
  const [replay, setReplay] = useState<number[]>(() => items.map(() => 0))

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
      const k = ((i % n) + n) % n
      const el = t?.children[k] as HTMLElement | undefined
      if (!t || !el) return
      const pad = parseFloat(getComputedStyle(t).scrollPaddingLeft) || 0
      t.scrollTo({ left: el.offsetLeft - t.offsetLeft - pad, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
      setIdx(k)
    },
    [items.length],
  )

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') go(idx + 1)
    else if (e.key === 'ArrowLeft') go(idx - 1)
    else return
    e.preventDefault()
  }

  return (
    <div className="ab-show" data-reveal>
      <div className="ab-show__bar">
        <p className="ab-show__count" aria-live="polite">
          <b>{String(idx + 1).padStart(2, '0')}</b> / {String(items.length).padStart(2, '0')} · {items[idx]?.shortTitle[l]}
        </p>
        <div className="ab-show__nav">
          <button type="button" className="ab-show__btn" onClick={() => go(idx - 1)} aria-label={T.prev[l]} data-testid="show-prev">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" className="ab-show__btn" onClick={() => go(idx + 1)} aria-label={T.next[l]} data-testid="show-next">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
              <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>
      <div
        className="ab-show__track"
        ref={track}
        tabIndex={0}
        onKeyDown={onKey}
        role="region"
        aria-roledescription="carousel"
        aria-label={T.projects[l]}
        data-testid="show-track"
      >
        {items.map((p, i) => (
          <Slide
            key={p.id}
            p={p}
            l={l}
            i={i}
            n={items.length}
            active={i === idx}
            replay={replay[i]}
            onStage={() => setReplay((r) => r.map((v, k) => (k === i ? v + 1 : v)))}
          />
        ))}
      </div>
      <div className="ab-show__dots">
        {items.map((p, i) => (
          <button
            key={p.id}
            type="button"
            aria-label={`${i + 1} · ${p.shortTitle[l]}`}
            aria-current={i === idx ? 'true' : undefined}
            onClick={() => go(i)}
          />
        ))}
      </div>
    </div>
  )
}
