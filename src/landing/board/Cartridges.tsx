import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react'
import type { Locale, Project } from '@/types/portfolio'
import { prefersReducedMotion } from '../detect'
import { Model3D } from '../Model3D'
import { month } from '../Showcase'
import { T } from '../strings'
import { B } from './strings'
import { sfx } from './sfx'

/**
 * Projects as cartridges (v5). Each project is a small daughterboard module. Dragging one into the expansion slot J3 (mouse
 * or pen) or pressing its Flash button flashes it: a short hex-dump progress readout, then its v4 wireframe boots on the
 * bench above the slot, with the same hotspots, exploded view and details dialog (../Model3D.tsx, ../ProjectDetail.tsx).
 * The first module is flashed when the section first comes into view, so there is always something running.
 * ← / → on the bench (and the arrow buttons, and a swipe on touch screens) flash the previous / next module.
 * Reduced motion: flashing is instant. Facts come only from src/content.
 */

const ProjectDetail = lazy(() => import('../ProjectDetail'))
const strip = (s: string) => s.replace(/`/g, '')
const linkHref = (href: string) => (href.startsWith('/') || href.startsWith('http') ? href : `https://${href}`)
const FLASH_MS = 950

/** a few hex-dump rows of the project's own name, like a programmer echoing what it writes */
function dump(p: Project): string[] {
  const bytes = [...new TextEncoder().encode(`${p.id}:${p.shortTitle.en}:${p.chapter}`)]
  const rows: string[] = []
  for (let i = 0; i < Math.min(bytes.length, 48); i += 8) {
    rows.push(`0x${(0x4000 + i).toString(16).toUpperCase()}  ${bytes.slice(i, i + 8).map((b) => b.toString(16).padStart(2, '0')).join(' ')}`)
  }
  return rows
}

export function Cartridges({ items, l }: { items: Project[]; l: Locale }) {
  const [cur, setCur] = useState(-1)
  const [flashing, setFlashing] = useState<number | null>(null)
  const [pct, setPct] = useState(0)
  const [open, setOpen] = useState<number | null>(null)
  const [over, setOver] = useState(false)
  const [dragI, setDragI] = useState<number | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const slot = useRef<HTMLDivElement>(null)
  const reduced = useRef(prefersReducedMotion()).current
  const timer = useRef(0)

  const flash = useCallback(
    (i: number) => {
      const n = items.length
      const k = ((i % n) + n) % n
      window.clearInterval(timer.current)
      if (reduced) {
        setFlashing(null)
        setCur(k)
        return
      }
      setFlashing(k)
      setPct(0)
      sfx('flash')
      const t0 = performance.now()
      timer.current = window.setInterval(() => {
        const f = Math.min(1, (performance.now() - t0) / FLASH_MS)
        setPct(Math.round(f * 100))
        if (f >= 1) {
          window.clearInterval(timer.current)
          setFlashing(null)
          setCur(k)
          sfx('click')
        }
      }, 40)
    },
    [items.length, reduced],
  )
  useEffect(() => () => window.clearInterval(timer.current), [])

  // flash the first module when the section first comes into view
  useEffect(() => {
    const el = root.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') return setCur(0)
    const io = new IntersectionObserver((en) => {
      if (en.some((e) => e.isIntersecting)) {
        io.disconnect()
        setCur((c) => {
          if (c < 0) window.setTimeout(() => flash(0), 0)
          return c
        })
      }
    }, { threshold: 0.25 })
    io.observe(el)
    return () => io.disconnect()
  }, [flash])

  // a skill's "used in" link asks for a module: flash it
  useEffect(() => {
    const onWant = (e: Event) => {
      const id = (e as CustomEvent<string>).detail
      const i = items.findIndex((p) => p.id === id)
      if (i >= 0) flash(i)
    }
    window.addEventListener('bd-flash', onWant)
    return () => window.removeEventListener('bd-flash', onWant)
  }, [items, flash])

  // ---- drag a module into the slot (mouse / pen) ----
  const drag = useRef({ i: -1, x: 0, y: 0, on: false, el: null as HTMLElement | null, id: -1 })
  const onDown = (i: number) => (e: RPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch' || e.button !== 0 || (e.target as Element).closest('button, a')) return
    drag.current = { i, x: e.clientX, y: e.clientY, on: false, el: e.currentTarget, id: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const overSlot = (x: number, y: number) => {
    const r = slot.current?.getBoundingClientRect()
    return !!r && x > r.left - 30 && x < r.right + 30 && y > r.top - 80 && y < r.bottom + 40
  }
  const onMove = (e: RPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (d.i < 0 || e.pointerId !== d.id || !d.el) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.on && Math.hypot(dx, dy) > 6) {
      d.on = true
      setDragI(d.i)
    }
    if (!d.on) return
    d.el.style.transform = `translate(${dx}px, ${dy}px) rotate(${Math.max(-6, Math.min(6, dx / 40))}deg)`
    setOver(overSlot(e.clientX, e.clientY))
  }
  const onUp = (e: RPointerEvent<HTMLElement>) => {
    const d = drag.current
    if (d.i < 0 || e.pointerId !== d.id || !d.el) return
    const el = d.el
    const hit = d.on && overSlot(e.clientX, e.clientY)
    el.style.transition = 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)'
    el.style.transform = ''
    window.setTimeout(() => (el.style.transition = ''), 460)
    if (hit) flash(d.i)
    drag.current = { i: -1, x: 0, y: 0, on: false, el: null, id: -1 }
    setDragI(null)
    setOver(false)
  }

  // ---- keys and swipe on the bench ----
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const c = Math.max(0, cur)
    if (e.key === 'ArrowRight') flash(c + 1)
    else if (e.key === 'ArrowLeft') flash(c - 1)
    else if (e.key === 'Home') flash(0)
    else if (e.key === 'End') flash(items.length - 1)
    else return
    e.preventDefault()
  }
  const sw = useRef({ x: 0, y: 0, t: 0 })
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0]
    if (t) sw.current = { x: t.clientX, y: t.clientY, t: performance.now() }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = e.changedTouches[0]
    if (!t) return
    const dx = t.clientX - sw.current.x
    const dy = t.clientY - sw.current.y
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5 && performance.now() - sw.current.t < 700) flash(Math.max(0, cur) + (dx < 0 ? 1 : -1))
  }

  const openAt = (i: number) => {
    opener.current = document.activeElement as HTMLElement | null
    setOpen(i)
  }
  const close = () => {
    setOpen(null)
    opener.current?.focus?.()
  }

  const p = cur >= 0 ? items[cur] : null
  const fl = flashing !== null ? items[flashing] : null
  const n = items.length
  return (
    <div className="bd-carts" ref={root} data-reveal>
      <div
        className="bd-bench"
        tabIndex={0}
        onKeyDown={onKey}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        role="region"
        aria-roledescription="carousel"
        aria-label={T.projects[l]}
        data-testid="show-track"
        data-state={fl ? 'flash' : p ? 'run' : 'empty'}
      >
        <div className="bd-bench__bar">
          <p className="bd-bench__count" aria-live="polite">
            <b>{String(Math.max(0, cur) + 1).padStart(2, '0')}</b>
            <span> / {String(n).padStart(2, '0')}</span>
            <span className="bd-bench__state">
              <i className="bd-led" aria-hidden />
              {fl ? `${B.flashing[l]} · ${fl.shortTitle[l]}` : p ? `${B.flashed[l]} · ${p.shortTitle[l]}` : B.slotEmpty[l]}
            </span>
          </p>
          <div className="ab-show__nav">
            <button type="button" className="ab-show__btn" onClick={() => flash(Math.max(0, cur) - 1)} disabled={cur <= 0 || flashing !== null} aria-label={T.prev[l]} data-testid="show-prev">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                <path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <button type="button" className="ab-show__btn" onClick={() => flash(Math.max(0, cur) + 1)} disabled={cur >= n - 1 || flashing !== null} aria-label={T.next[l]} data-testid="show-next">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
                <path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          </div>
        </div>

        <div className="bd-bench__stage">
          {fl && (
            <div className="bd-flash" data-testid="flash-progress" aria-hidden>
              <p className="bd-flash__h">
                {B.flashing[l]} {fl.shortTitle[l]} → J3
              </p>
              <pre className="bd-flash__dump">{dump(fl).slice(0, Math.max(1, Math.ceil((pct / 100) * 6))).join('\n')}</pre>
              <p className="bd-flash__bar">
                <span style={{ ['--p' as string]: `${pct}%` } as CSSProperties} />
                <b>{pct}%</b>
              </p>
            </div>
          )}
          {p && !fl && (
            <article className="ab-slide bd-run" id={`p-${p.id}`} data-i={cur} data-active="" aria-roledescription="slide" aria-label={`${cur + 1} / ${n} · ${p.title[l]}`} data-testid="project-slide" key={p.id}>
              <div className="ab-slide__stage bd-run__model">
                <span className="ab-slide__no" aria-hidden>
                  {p.chapter}
                </span>
                {p.outline && <Model3D id={p.outline} l={l} onOpen={() => openAt(cur)} label={`${T.model[l]} · ${p.shortTitle[l]}`} exLabel={T.explode[l]} />}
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
                  <button type="button" className="ab-btn ab-btn--sm" onClick={() => openAt(cur)} data-testid="project-details">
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
          )}
          {!p && !fl && <p className="bd-bench__empty">{B.slotEmpty[l]}</p>}
        </div>
        <div className="bd-slot" ref={slot} data-over={over ? '' : undefined} data-testid="slot" aria-hidden>
          <span className="bd-slot__mouth" />
          <span className="bd-silk">{B.slot[l]}</span>
        </div>
      </div>

      <p className="bd-carts__h">
        <span className="bd-silk">{B.modules[l]}</span> <span className="bd-carts__hint">{B.dragModule[l]}</span>
      </p>
      <ul className="bd-carts__rack" data-testid="show-progress">
        {items.map((it, i) => (
          <li
            key={it.id}
            className="bd-cart"
            id={`cart-${it.id}`}
            data-on={i === cur ? '' : undefined}
            data-drag={dragI === i ? '' : undefined}
            onPointerDown={onDown(i)}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            data-testid="cartridge"
            data-id={it.id}
          >
            <span className="bd-cart__edge" aria-hidden />
            <span className="bd-cart__chip" aria-hidden>
              <i />
            </span>
            <span className="bd-silk bd-cart__ref" aria-hidden>
              M{it.chapter}
            </span>
            <span className="bd-cart__t">{it.shortTitle[l]}</span>
            <span className="bd-cart__m">{it.period[l]}</span>
            <button type="button" className="bd-cart__flash" onClick={() => flash(i)} aria-current={i === cur ? 'true' : undefined} aria-label={`${B.flash[l]} · ${it.shortTitle[l]}`} data-testid="flash">
              {i === cur ? B.flashed[l] : B.flash[l]}
            </button>
          </li>
        ))}
      </ul>
      {open !== null && items[open] && (
        <Suspense fallback={null}>
          <ProjectDetail p={items[open]} l={l} onClose={close} />
        </Suspense>
      )}
    </div>
  )
}
