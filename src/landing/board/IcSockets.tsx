import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type MouseEvent as RMouseEvent } from 'react'
import type { Locale, Project, SkillGroup } from '@/types/portfolio'
import { T } from '../strings'
import { usedIn } from '../Skills'
import { prefersReducedMotion } from '../detect'
import { B } from './strings'
import { sfx } from './sfx'

/**
 * Skills as ICs (v5). Each skill is a labelled chip in a socket; hovering (mouse) or tapping / pressing it powers it, and its
 * v4 mini demo (../skillDemos.tsx, one lazy chunk) plays on a small OLED-style display beside the socket row.
 * The "used in" links come from the data (../Skills usedIn); hovering or focusing one draws a trace across the page to the
 * matching project cartridge, and clicking it flashes that cartridge into the slot.
 */
const Demo = lazy(() => import('../skillDemos'))

/** a page-wide trace from a link to a cartridge (fixed overlay, viewport coordinates) */
function useTrace() {
  const [d, setD] = useState<string | null>(null)
  useEffect(() => {
    if (!d) return
    const off = () => setD(null)
    window.addEventListener('scroll', off, { passive: true, once: true })
    return () => window.removeEventListener('scroll', off)
  }, [d])
  const show = (from: Element, id: string) => {
    const to = document.getElementById(`cart-${id}`)
    if (!to) return
    const a = from.getBoundingClientRect()
    const b = to.getBoundingClientRect()
    const x0 = a.left - 6
    const y0 = a.top + a.height / 2
    const gx = Math.max(10, Math.min(a.left, b.left) - 28)
    const y1 = b.top + b.height / 2
    const k = 14
    const up = y1 < y0 ? -1 : 1
    setD(`M${x0} ${y0}H${gx + k}L${gx} ${y0 + up * k}V${y1 - up * k}L${gx + k} ${y1}H${b.left - 4}`)
  }
  return { d, show, hide: () => setD(null) }
}

function Group({ g, l, projects, ready, githubUrl, i, trace }: { g: SkillGroup; l: Locale; projects: Project[]; ready: boolean; githubUrl: string; i: number; trace: ReturnType<typeof useTrace> }) {
  const [sel, setSel] = useState(g.items[0])
  const used = usedIn(sel, projects)
  const pick = (s: string) => {
    if (s === sel) return
    setSel(s)
    sfx('tick')
  }
  const toCart = (id: string) => (e: RMouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    trace.hide()
    const cartridge = document.getElementById(`cart-${id}`)
    if (cartridge) window.dispatchEvent(new CustomEvent('bd-flash', { detail: id }))
    const target = document.getElementById(cartridge ? 'projects' : `p-${id}`)
    if (!target) return
    const section = cartridge ? target : target.closest('section') ?? target
    section.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
    target.tabIndex = -1
    target.focus({ preventScroll: true })
  }
  return (
    <div className="ab-skill bd-skill" data-reveal style={{ ['--d' as string]: `${i * 70}ms` }} data-testid="skill-group">
      <h3>
        <span className="bd-silk">U{5 + i}</span> {g.label[l]}
      </h3>
      <div className="bd-skill__row">
        <ul className="bd-sockets" aria-label={g.label[l]}>
          {g.items.map((s, k) => (
            <li key={s} style={{ ['--k' as string]: k } as CSSProperties}>
              <button type="button" className="bd-ic" aria-pressed={s === sel} onClick={() => pick(s)} onPointerEnter={(e) => e.pointerType === 'mouse' && pick(s)} data-testid="skill-chip">
                <i className="bd-ic__pin1" aria-hidden />
                <span>{s}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="bd-oled" data-testid="skill-stage">
          <p className="bd-oled__h" aria-hidden>
            <span>{B.oled[l]}</span>
            <span>
              {sel} · {B.powered[l]}
            </span>
          </p>
          <div className="ab-skill__stage bd-oled__glass">
            {ready ? (
              <Suspense fallback={null}>
                <Demo skill={sel} l={l} />
              </Suspense>
            ) : null}
            <span className="ab-skill__note">{T.demoNote[l]}</span>
          </div>
        </div>
      </div>
      <p className="ab-skill__used" data-testid="skill-used">
        <span>{T.usedIn[l]}</span>
        {sel === 'Git' ? (
          <a href={githubUrl} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
        ) : used.length ? (
          used.map((p) => (
            <a
              key={p.id}
              href={p.id === 'hardware-lab' ? `#p-${p.id}` : '#projects'}
              onClick={toCart(p.id)}
              onPointerEnter={(e) => trace.show(e.currentTarget, p.id)}
              onPointerLeave={trace.hide}
              onFocus={(e) => trace.show(e.currentTarget, p.id)}
              onBlur={trace.hide}
              data-testid="skill-link"
              data-id={p.id}
            >
              {p.shortTitle[l]}
            </a>
          ))
        ) : (
          <em>—</em>
        )}
      </p>
    </div>
  )
}

export function IcSockets({ groups, l, projects, githubUrl }: { groups: SkillGroup[]; l: Locale; projects: Project[]; githubUrl: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const trace = useTrace()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') return setReady(true)
    const io = new IntersectionObserver((en) => {
      if (en.some((e) => e.isIntersecting)) {
        io.disconnect()
        setReady(true)
      }
    }, { rootMargin: '300px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <div className="ab-skills bd-skills" ref={ref}>
      {groups.map((g, i) => (
        <Group key={g.label.en} g={g} l={l} projects={projects} ready={ready} githubUrl={githubUrl} i={i} trace={trace} />
      ))}
      <svg className="bd-trace" aria-hidden data-on={trace.d ? '' : undefined} data-testid="skill-trace">
        {trace.d && <path d={trace.d} pathLength={1} />}
      </svg>
    </div>
  )
}
