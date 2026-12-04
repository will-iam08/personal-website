import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { Built, Pt } from './layout'

/**
 * The lab link: connector J4 with a short cable hanging next to it. On desktop the plug can be dragged into the port; it
 * snaps in with a little spring settle and then calls onPlugged with the port's screen position. `insert()` plays the same
 * motion without a drag (the "Enter the lab" button). Drawn in board units in an SVG that may overflow the board (the
 * cable comes up from the bench). Decorative for assistive tech: the button next to it is the accessible control.
 */

export interface PlugHandle {
  insert(): void
}

/** the socket mouth (board units): the plug's tip goes here */
export const mouth = (L: Built): Pt => [L.comps.port.x + 6, L.comps.port.y + L.comps.port.h / 2]

const SNAP = 95
const PLUG_LEN = 118

export function Plug({ L, enabled, onPlugged, onGrab, handle }: { L: Built; enabled: boolean; onPlugged: () => void; onGrab?: (on: boolean) => void; handle: Ref<PlugHandle> }) {
  const g = useRef<SVGGElement>(null)
  const cable = useRef<SVGPathElement>(null)
  const st = useRef({ x: L.plugRest[0], y: L.plugRest[1], a: -14, drag: false, done: false, ox: 0, oy: 0, id: -1 })
  const [state, setState] = useState<'rest' | 'drag' | 'near' | 'in'>('rest')
  const raf = useRef(0)

  const draw = useCallback(() => {
    const s = st.current
    const el = g.current
    if (!el) return
    el.setAttribute('transform', `translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.a.toFixed(2)})`)
    // the cable leaves the plug's back end and sags down to the bench
    const r = (s.a * Math.PI) / 180
    const bx = s.x - Math.cos(r) * PLUG_LEN
    const by = s.y - Math.sin(r) * PLUG_LEN
    const [ax, ay] = L.cableFrom
    const c1x = bx - Math.cos(r) * 120
    const c1y = by - Math.sin(r) * 120 + 40
    const c2x = ax + 10
    const c2y = ay - 160
    cable.current?.setAttribute('d', `M${bx.toFixed(1)} ${by.toFixed(1)}C${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x} ${c2y} ${ax} ${ay}`)
  }, [L])

  // re-seat when the layout changes
  useEffect(() => {
    const s = st.current
    if (!s.done) Object.assign(s, { x: L.plugRest[0], y: L.plugRest[1], a: -14 })
    draw()
  }, [L, draw])

  /** animate to (x, y, a) with a spring; resolves when settled */
  const tween = useCallback(
    (to: { x: number; y: number; a: number }, stiff = 170, damp = 15) =>
      new Promise<void>((resolve) => {
        cancelAnimationFrame(raf.current)
        const s = st.current
        const v = { x: 0, y: 0, a: 0 }
        let last = performance.now()
        const step = (now: number) => {
          const dt = Math.min(0.033, (now - last) / 1000)
          last = now
          for (const k of ['x', 'y', 'a'] as const) {
            const f = -stiff * (s[k] - to[k]) - damp * v[k]
            v[k] += f * dt
            s[k] += v[k] * dt
          }
          draw()
          if (Math.abs(s.x - to.x) + Math.abs(s.y - to.y) + Math.abs(s.a - to.a) < 0.4 && Math.abs(v.x) + Math.abs(v.y) < 2) {
            Object.assign(s, to)
            draw()
            resolve()
          } else raf.current = requestAnimationFrame(step)
        }
        raf.current = requestAnimationFrame(step)
      }),
    [draw],
  )

  const seat = useCallback(async () => {
    const s = st.current
    if (s.done) return
    s.done = true
    setState('in')
    const [mx, my] = mouth(L)
    // line up at the mouth, then push in: a firm stop with a small settle
    await tween({ x: mx - 6, y: my, a: 0 }, 260, 22)
    await tween({ x: mx + 22, y: my, a: 0 }, 420, 16)
    onPlugged()
  }, [L, tween, onPlugged])

  useImperativeHandle(handle, () => ({
    insert() {
      const s = st.current
      if (s.done || s.drag) return
      const [mx, my] = mouth(L)
      setState('near')
      void tween({ x: mx - 60, y: my, a: 0 }, 120, 17).then(seat)
    },
  }), [L, tween, seat])

  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  // ---- drag ----
  const toBoard = (e: PointerEvent | React.PointerEvent) => {
    const svg = g.current?.ownerSVGElement
    const r = svg?.getBoundingClientRect()
    if (!svg || !r) return { x: 0, y: 0 }
    const vb = svg.viewBox.baseVal
    return { x: vb.x + ((e.clientX - r.left) / r.width) * vb.width, y: vb.y + ((e.clientY - r.top) / r.height) * vb.height }
  }
  const onDown = (e: React.PointerEvent<SVGGElement>) => {
    const s = st.current
    if (!enabled || s.done || e.button !== 0) return
    e.preventDefault()
    cancelAnimationFrame(raf.current)
    const p = toBoard(e)
    s.drag = true
    s.ox = s.x - p.x
    s.oy = s.y - p.y
    s.id = e.pointerId
    e.currentTarget.setPointerCapture(e.pointerId)
    setState('drag')
    onGrab?.(true)
  }
  const onMove = (e: React.PointerEvent<SVGGElement>) => {
    const s = st.current
    if (!s.drag || e.pointerId !== s.id) return
    const p = toBoard(e)
    s.x = p.x + s.ox
    s.y = p.y + s.oy
    const [mx, my] = mouth(L)
    const d = Math.hypot(s.x - mx, s.y - my)
    // the plug straightens as it nears the socket
    s.a = -14 * Math.min(1, d / 360)
    draw()
    const near = d < SNAP * 1.8
    setState(near ? 'near' : 'drag')
    if (d < SNAP) {
      s.drag = false
      onGrab?.(false)
      void seat()
    }
  }
  const onUp = (e: React.PointerEvent<SVGGElement>) => {
    const s = st.current
    if (!s.drag || e.pointerId !== s.id) return
    s.drag = false
    onGrab?.(false)
    setState('rest')
    void tween({ x: L.plugRest[0], y: L.plugRest[1], a: -14 }, 140, 12)
  }

  const [mx, my] = mouth(L)
  return (
    <svg className="bd-plug" viewBox={`0 0 ${L.W} ${L.H}`} preserveAspectRatio="none" aria-hidden data-state={state} data-testid="plug-layer">
      <defs>
        <linearGradient id="bd-cable" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#2a2f36" />
          <stop offset="0.5" stopColor="#14171b" />
          <stop offset="1" stopColor="#0a0c0e" />
        </linearGradient>
      </defs>
      <circle className="bd-plug__target" cx={mx} cy={my} r={SNAP} />
      <path ref={cable} className="bd-plug__cable" />
      <g ref={g} className="bd-plug__g" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} data-testid="plug">
        {/* hit area, then the overmould, the metal shell and the contact tongue (drawn with the tip at 0,0, pointing +x) */}
        <rect x={-PLUG_LEN - 10} y={-40} width={PLUG_LEN + 24} height={80} fill="transparent" />
        <rect className="bd-plug__boot" x={-PLUG_LEN} y={-25} width={78} height={50} rx={12} />
        <rect className="bd-plug__boot-hi" x={-PLUG_LEN + 6} y={-21} width={66} height={10} rx={5} />
        <rect className="bd-plug__shell" x={-42} y={-17} width={42} height={34} rx={8} />
        <rect className="bd-plug__tongue" x={-38} y={-5} width={30} height={10} rx={3} />
        <path className="bd-plug__ribs" d={`M${-PLUG_LEN + 18} -12v24M${-PLUG_LEN + 30} -12v24M${-PLUG_LEN + 42} -12v24`} />
      </g>
    </svg>
  )
}
