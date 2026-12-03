import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Locale } from '@/types/portfolio'
import { boot, type BootProgress } from '@/state/boot'
import { T } from './strings'
import { prefersReducedMotion } from './detect'

/**
 * "Transported to the lab": a full-screen transit sequence between the About page and the 3D world.
 * It opens as an iris from the button that was clicked, then shows real progress from src/state/boot.ts:
 * lab code chunks → every file three.js loads (DefaultLoadingManager) → world ready → the shader prewarm (compileAsync + warm-up draws).
 * When everything is in, it flashes and dissolves onto the 3D title screen underneath.
 *
 * Timeline: 'open' (iris, ~600 ms; onCovered fires when the page is fully hidden) → 'load' → 'arrive' (~900 ms) → onDone.
 */

/** the iris starts as the hero city finishes spiralling into the button (~0.8 s), so the collapse is seen first */
const IRIS_DELAY_MS = 640
const IRIS_MS = 620 + IRIS_DELAY_MS
const ARRIVE_MS = 950
/** after the world is ready, wait at most this long for the prewarm (no WebGL / no new objects → no prewarm run) */
const PREWARM_GRACE_MS = 9000
/** absolute cap: never trap the visitor in the loader (the world has its own fallbacks) */
const HARD_CAP_MS = 75000

function target(s: BootProgress, readyFor: number): number {
  const assets = s.ready ? 1 : s.itemsTotal > 0 ? s.itemsLoaded / s.itemsTotal : 0
  const prewarm = s.prewarmDone || (s.ready && readyFor > PREWARM_GRACE_MS) ? 1 : (s.prewarm ?? 0)
  // before ready, assets can reach 1 between batches; keep the last stretch for ready + prewarm
  return 0.12 * s.code + (s.ready ? 0.6 : Math.min(0.56, 0.6 * assets)) + 0.28 * prewarm
}

const fmtBytes = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(0, Math.round(b / 1024))} KB`)

export function LabLoader({
  locale,
  from,
  onCovered,
  onDone,
  onCancel,
}: {
  locale: Locale
  /** where the iris opens from (the clicked button's centre); null → screen centre */
  from: { x: number; y: number } | null
  onCovered: () => void
  onDone: () => void
  onCancel: () => void
}) {
  const l = locale
  const [phase, setPhase] = useState<'open' | 'load' | 'arrive'>('open')
  const [s, setS] = useState<BootProgress>(boot.get)
  // the percentage and bar are written straight to the DOM every frame: a React update per frame would also make React retry
  // the lab's still-suspended 3D tree (World) on each one
  const rootRef = useRef<HTMLDivElement>(null)
  const pctRef = useRef<HTMLSpanElement>(null)
  const meterRef = useRef<HTMLDivElement>(null)
  const [bytes, setBytes] = useState(0)
  const reduce = useRef(prefersReducedMotion()).current
  const cb = useRef({ onCovered, onDone })
  cb.current = { onCovered, onDone }

  useEffect(() => boot.subscribe(setS), [])

  // iris → covered
  useEffect(() => {
    const id = window.setTimeout(() => {
      setPhase('load')
      cb.current.onCovered()
    }, reduce ? 200 : IRIS_MS)
    return () => window.clearTimeout(id)
  }, [reduce])

  // bytes actually received since the click (resource timing; cached files count their body size)
  useEffect(() => {
    if (typeof PerformanceObserver === 'undefined') return
    let total = 0
    const t0 = performance.now()
    const po = new PerformanceObserver((list) => {
      for (const e of list.getEntries() as PerformanceResourceTiming[]) {
        if (e.startTime < t0 - 50) continue
        total += e.transferSize || e.encodedBodySize || 0
      }
      setBytes(total)
    })
    try {
      po.observe({ type: 'resource', buffered: false })
    } catch {
      return
    }
    return () => po.disconnect()
  }, [])

  // smoothed, monotonic display; finishes when the world is ready and warmed up
  useEffect(() => {
    let raf = 0
    let cur = 0
    let readyAt = 0
    const t0 = performance.now()
    let finished = false
    const loop = () => {
      const now = performance.now()
      const st = boot.get()
      if (st.ready && !readyAt) readyAt = now
      const tgt = Math.min(1, target(st, readyAt ? now - readyAt : 0))
      const capped = now - t0 > HARD_CAP_MS
      const goal = capped ? 1 : tgt
      cur = Math.max(cur, cur + (goal - cur) * (reduce ? 1 : 0.07))
      if (goal >= 1 && cur > 0.995) cur = 1
      rootRef.current?.style.setProperty('--p', cur.toFixed(4))
      const pct = String(Math.round(cur * 100))
      if (pctRef.current && pctRef.current.firstChild?.nodeValue !== pct) {
        pctRef.current.firstChild!.nodeValue = pct
        meterRef.current?.setAttribute('aria-valuenow', pct)
      }
      if (cur >= 1 && !finished && (st.ready || capped)) {
        finished = true
        setPhase('arrive')
        window.setTimeout(() => cb.current.onDone(), reduce ? 250 : ARRIVE_MS)
        return
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [reduce])

  const steps: Array<{ label: string; detail?: string; state: 'done' | 'live' | 'wait' }> = [
    { label: T.stepCode[l], state: s.code >= 1 ? 'done' : 'live' },
    {
      label: T.stepAssets[l],
      detail: s.itemsTotal ? `${Math.min(s.itemsLoaded, s.itemsTotal)}/${s.itemsTotal}` : undefined,
      state: s.ready ? 'done' : s.code >= 1 ? 'live' : 'wait',
    },
    {
      label: T.stepShaders[l],
      detail: s.prewarm !== null && !s.prewarmDone ? `${Math.round(s.prewarm * 100)}%` : undefined,
      state: s.prewarmDone || phase === 'arrive' ? 'done' : s.ready ? 'live' : 'wait',
    },
    { label: T.stepDock[l], state: phase === 'arrive' ? 'live' : 'wait' },
  ]

  const style = {
    ['--ox' as string]: `${from?.x ?? window.innerWidth / 2}px`,
    ['--oy' as string]: `${from?.y ?? window.innerHeight / 2}px`,
  } as CSSProperties

  return (
    <div ref={rootRef} className="lx" data-phase={phase} data-reduce={reduce ? '' : undefined} style={style} role="dialog" aria-modal="true" aria-labelledby="lx-title" data-testid="lab-loader">
      <div className="lx__tunnel" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="lx__ring" style={{ ['--i' as string]: i } as CSSProperties} />
        ))}
        {Array.from({ length: 18 }, (_, i) => (
          <span key={i} className="lx__streak" style={{ ['--a' as string]: `${i * 20 + (i % 3) * 7}deg`, ['--i' as string]: i % 6 } as CSSProperties} />
        ))}
      </div>
      <div className="lx__panel">
        <p className="lx__k">{T.transit[l]}</p>
        <h2 id="lx-title" className="lx__title">
          {phase === 'arrive' ? T.arriving[l] : T.enRoute[l]}
          <span className="lx__dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
        </h2>
        <div className="lx__meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} ref={meterRef} aria-valuenow={0} aria-label={T.enRoute[l]}>
          <div className="lx__bar" />
        </div>
        <div className="lx__nums">
          <span className="lx__pct" ref={pctRef} data-testid="lab-progress">
            {'0'}
            <small>%</small>
          </span>
          <span className="lx__bytes">
            {fmtBytes(bytes)} {T.received[l]}
          </span>
        </div>
        <ol className="lx__steps">
          {steps.map((st) => (
            <li key={st.label} data-state={st.state}>
              <span className="lx__tick" aria-hidden />
              <span>{st.label}</span>
              {st.detail && <span className="lx__detail">{st.detail}</span>}
            </li>
          ))}
        </ol>
        <p className="lx__hint">{T.hint[l]}</p>
        <button type="button" className="lx__cancel" onClick={onCancel}>
          ← {T.cancel[l]}
        </button>
      </div>
      <div className="lx__flash" aria-hidden />
    </div>
  )
}
