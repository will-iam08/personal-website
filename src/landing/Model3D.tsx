import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from 'react'
import type { Locale, OutlineId } from '@/types/portfolio'
import type { Depth, OutlineArt } from './outlines'
import { prefersReducedMotion } from './detect'

/**
 * A project's line-art outline as a light pseudo-3D wireframe (no three.js): its paths are split into planes stacked in
 * CSS 3D (outlines.ts DEPTH), so the drawing has real parallax when it turns.
 *   mouse:    tilts gently toward the cursor; drag to rotate; hovering explodes it (the planes separate, then reassemble
 *             when the cursor leaves); a click without a drag opens the project details (onOpen)
 *   touch:    a horizontal drag rotates (vertical scrolling still works); a tap explodes / reassembles
 *   keyboard: the Explode toggle and the hotspots are buttons
 * Hotspots label real components (facts from src/content only). Strokes draw in slowly once the model is in view.
 * The art (paths + depth) is its own lazy chunk, loaded when the model comes near the viewport.
 */

type Art = { art: OutlineArt; depth?: Depth }
let artPromise: Promise<typeof import('./outlines')> | null = null
const loadArt = () => (artPromise ??= import('./outlines'))

const MAX_TILT = 9
const MAX_DRAG = 42

export function Model3D({
  id,
  l,
  replay = 0,
  onOpen,
  label,
  exLabel,
}: {
  id: OutlineId
  l: Locale
  replay?: number
  onOpen?: () => void
  /** accessible name for the model region */
  label: string
  /** label of the Explode toggle */
  exLabel: string
}) {
  const root = useRef<HTMLDivElement>(null)
  const rig = useRef<HTMLDivElement>(null)
  const [data, setData] = useState<Art | null>(null)
  const [ex, setEx] = useState(false)
  const [inView, setInView] = useState(false)
  const drag = useRef({ on: false, moved: false, x: 0, y: 0, rx: 0, ry: 0, id: -1, touch: false })
  const rot = useRef({ x: 0, y: 0 })

  useEffect(() => {
    const el = root.current
    if (!el) return
    let dead = false
    const go = () => void loadArt().then((m) => !dead && setData({ art: m.OUTLINES[id], depth: m.DEPTH[id] })).catch(() => {})
    if (typeof IntersectionObserver === 'undefined') {
      go()
      setInView(true)
      return
    }
    let loaded = false
    const io = new IntersectionObserver(
      (en) => {
        const e = en[0]
        if (!e) return
        if (e.isIntersecting && !loaded) {
          loaded = true
          go()
        }
        setInView(e.intersectionRatio > 0.35)
      },
      { rootMargin: '200px 400px', threshold: [0, 0.35, 0.6] },
    )
    io.observe(el)
    return () => {
      dead = true
      io.disconnect()
    }
  }, [id])

  const apply = (x: number, y: number, ease: boolean) => {
    rot.current = { x, y }
    const r = rig.current
    if (!r) return
    r.style.transition = ease ? '' : 'none'
    r.style.transform = `rotateX(${x.toFixed(2)}deg) rotateY(${y.toFixed(2)}deg)`
  }

  const reduce = typeof window !== 'undefined' && prefersReducedMotion()
  const onMove = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d.on && e.pointerId === d.id) {
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      if (Math.abs(dx) + Math.abs(dy) > 5) d.moved = true
      if (!reduce) apply(clamp(d.rx - dy * 0.25, -MAX_DRAG * 0.6), clamp(d.ry + dx * 0.35, -MAX_DRAG), false)
      return
    }
    if (e.pointerType !== 'mouse' || reduce) return
    const b = e.currentTarget.getBoundingClientRect()
    const nx = ((e.clientX - b.left) / b.width) * 2 - 1
    const ny = ((e.clientY - b.top) / b.height) * 2 - 1
    apply(-ny * MAX_TILT * 0.7, nx * MAX_TILT, true)
  }
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('button')) return
    drag.current = { on: true, moved: false, x: e.clientX, y: e.clientY, rx: rot.current.x, ry: rot.current.y, id: e.pointerId, touch: e.pointerType !== 'mouse' }
    if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d.on || e.pointerId !== d.id) return
    d.on = false
    if (d.moved) return
    if ((e.target as Element).closest('button')) return
    // a tap explodes on touch; a click opens the details on desktop
    if (d.touch || !onOpen) setEx((v) => !v)
    else onOpen()
  }
  const onLeave = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    if (!drag.current.on) apply(0, 0, true)
  }

  const planes = new Map<number, number[]>()
  if (data) data.art.paths.forEach((_, i) => {
    const z = data.depth?.z[i] ?? 0
    planes.set(z, [...(planes.get(z) ?? []), i])
  })
  const zs = [...planes.keys()].sort((a, b) => a - b)

  return (
    <div
      ref={root}
      className="ab-m3"
      data-outline={id}
      data-ready={data ? '' : undefined}
      data-ex={ex ? '' : undefined}
      data-drawn={inView || reduce ? '' : undefined}
      role="group"
      aria-label={label}
      onPointerMove={onMove}
      onPointerDown={onDown}
      onPointerUp={onUp}
      onPointerCancel={() => (drag.current.on = false)}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setEx(true)}
      onPointerLeave={(e) => {
        onLeave(e)
        if (e.pointerType === 'mouse') setEx(false)
      }}
      data-testid="model3d"
    >
      <div className="ab-m3__rig" ref={rig} key={replay}>
        {data &&
          zs.map((z, k) => (
            <div key={z} className="ab-m3__plane" style={{ ['--z' as string]: z } as CSSProperties}>
              <svg viewBox="0 0 400 260" aria-hidden>
                <g className="ab-m3__ghost">
                  {planes.get(z)!.map((i) => (
                    <path key={i} d={data.art.paths[i]} />
                  ))}
                </g>
                <g className="ab-m3__draw">
                  {planes.get(z)!.map((i) => (
                    <path key={i} d={data.art.paths[i]} pathLength={1} style={{ ['--i' as string]: i } as CSSProperties} />
                  ))}
                  {k === zs.length - 1 &&
                    data.art.nodes.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={2.2} style={{ ['--i' as string]: i } as CSSProperties} />)}
                </g>
              </svg>
              {data.depth?.hotspots
                .filter((h) => h.z === z)
                .map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    className="ab-hs"
                    style={{ left: `${(h.x / 400) * 100}%`, top: `${(h.y / 260) * 100}%` } as CSSProperties}
                    aria-label={h.label[l]}
                    data-side={h.x < 140 ? 'l' : h.x > 260 ? 'r' : undefined}
                    data-testid="hotspot"
                  >
                    <span className="ab-hs__dot" aria-hidden />
                    <span className="ab-hs__tip" aria-hidden>
                      {h.label[l]}
                    </span>
                  </button>
                ))}
            </div>
          ))}
      </div>
      <button type="button" className="ab-m3__ex" aria-pressed={ex} onClick={() => setEx((v) => !v)} data-testid="explode">
        <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden>
          <path d="M8 1.5v4M8 10.5v4M1.5 8h4M10.5 8h4M5 5l-2-2M11 5l2-2M5 11l-2 2M11 11l2 2" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        </svg>
        {exLabel}
      </button>
    </div>
  )
}

const clamp = (v: number, m: number) => Math.max(-Math.abs(m), Math.min(Math.abs(m), v))
