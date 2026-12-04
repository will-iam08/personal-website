import { useEffect, useRef } from 'react'
import type { Locale } from '@/types/portfolio'
import { B } from './strings'
import type { Net, Wave } from './layout'

/**
 * The oscilloscope probe. On mouse / trackpad devices the cursor over the board becomes a slim probe tip with a soft light
 * (the WebGL board adds its own light under it). Hovering a trace (or tapping one on a touch screen) opens a small floating
 * scope readout with that net's live waveform and a plausible label, e.g. "I2C SDA · 400 kHz".
 * Everything here is decoration over real DOM: the probe and the scope are aria-hidden; the trace labels are not content.
 */

/** one value in -1..1 of a net's signal at time t (seconds) */
function sample(w: Wave, t: number): number {
  const sq = (f: number, duty = 0.5) => ((t * f) % 1 < duty ? 1 : -1)
  const bits = (rate: number, seed: number) => {
    const i = Math.floor(t * rate)
    const h = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453
    return h - Math.floor(h) > 0.5 ? 1 : -1
  }
  const edge = (v: number) => Math.max(-1, Math.min(1, v)) * 0.82
  switch (w) {
    case 'dc':
      return 0.62 + Math.sin(t * 2 * Math.PI * 9) * 0.012 + Math.sin(t * 2 * Math.PI * 47) * 0.006
    case 'pwm':
      return edge(sq(4, 0.35) + Math.exp(-((t * 4) % 1) * 60) * 0.25 * Math.sin(t * 900))
    case 'i2c-scl': {
      const frame = (t * 0.9) % 1
      return frame < 0.72 ? edge(sq(36)) : 0.82
    }
    case 'i2c-sda': {
      const frame = (t * 0.9) % 1
      return frame < 0.72 ? edge(bits(18, 3)) : 0.82
    }
    case 'spi-sck': {
      const frame = (t * 1.4) % 1
      return frame < 0.5 ? edge(sq(48)) : -0.82
    }
    case 'spi-data':
      return edge(bits(24, 7))
    case 'uart': {
      const frame = (t * 0.8) % 1
      return frame < 0.55 ? edge(bits(14, 5)) : 0.82
    }
    case 'usb':
      return edge(bits(40, 2)) * 0.6
    case 'lvds':
      return edge(bits(60, 9)) * 0.35 + Math.sin(t * 600) * 0.03
  }
}

export interface ProbeProps {
  /** hovered (or tapped) net, with where the probe touched it (client px) */
  net: { n: Net; x: number; y: number; touch: boolean } | null
  /** the probe cursor is on (desktop, pointer over the board) */
  enabled: boolean
  reduced: boolean
  l: Locale
}

export function Probe({ net, enabled, reduced, l }: ProbeProps) {
  const tip = useRef<HTMLDivElement>(null)
  const scope = useRef<HTMLDivElement>(null)
  const cv = useRef<HTMLCanvasElement>(null)
  const pos = useRef({ x: -100, y: -100 })

  // the cursor follows the pointer every frame it moves (no React renders)
  useEffect(() => {
    if (!enabled) return
    const el = tip.current
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      pos.current = { x: e.clientX, y: e.clientY }
      if (el) el.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`
      const s = scope.current
      if (s && s.dataset.on) place(s, e.clientX, e.clientY)
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [enabled])

  // the scope readout: draw while a net is probed
  useEffect(() => {
    const s = scope.current
    const c = cv.current
    if (!s || !c || !net) {
      if (s) delete s.dataset.on
      return
    }
    s.dataset.on = '1'
    place(s, net.touch ? net.x : pos.current.x || net.x, net.touch ? net.y : pos.current.y || net.y)
    const g = c.getContext('2d')
    if (!g) return
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const W = 176
    const H = 58
    c.width = W * dpr
    c.height = H * dpr
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    const acc = getComputedStyle(s).getPropertyValue('--acc').trim() || '#d6a66e'
    let raf = 0
    const t0 = performance.now()
    const draw = (now: number) => {
      const t = (now - t0) / 1000
      g.clearRect(0, 0, W, H)
      g.strokeStyle = 'rgba(200,210,220,0.09)'
      g.lineWidth = 1
      g.beginPath()
      for (let i = 1; i < 8; i++) {
        g.moveTo((W / 8) * i + 0.5, 0)
        g.lineTo((W / 8) * i + 0.5, H)
      }
      for (let j = 1; j < 4; j++) {
        g.moveTo(0, (H / 4) * j + 0.5)
        g.lineTo(W, (H / 4) * j + 0.5)
      }
      g.stroke()
      g.strokeStyle = acc
      g.lineWidth = 1.4
      g.shadowColor = acc
      g.shadowBlur = 6
      g.beginPath()
      // a 0.5 s window that scrolls, like a free-running scope
      const span = 0.5
      for (let x = 0; x <= W; x += 1) {
        const v = sample(net.n.wave, (reduced ? 0 : t * 0.35) + (x / W) * span)
        const y = H / 2 - v * (H / 2 - 6)
        if (x === 0) g.moveTo(x, y)
        else g.lineTo(x, y)
      }
      g.stroke()
      g.shadowBlur = 0
      if (!reduced) raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [net, reduced])

  const label = net?.n.label ?? ''
  const vpp = net ? (net.n.wave === 'dc' ? '3.30 V' : net.n.wave === 'lvds' ? '0.35 Vpp' : net.n.wave === 'usb' ? '0.40 Vpp' : '3.30 Vpp') : ''
  return (
    <>
      {enabled && (
        <div className="bd-probe" ref={tip} aria-hidden data-hot={net ? '' : undefined}>
          <svg viewBox="0 0 64 64" width="64" height="64">
            <defs>
              <radialGradient id="bd-probe-glow">
                <stop offset="0" stopColor="currentColor" stopOpacity="0.55" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </radialGradient>
            </defs>
            <circle cx="0" cy="0" r="16" fill="url(#bd-probe-glow)" className="bd-probe__glow" />
            <path d="M0.5 0.5 L9 9" className="bd-probe__tip" />
            <path d="M8 6.5 L40 38.5 L37.5 41 L6.5 9 Z" className="bd-probe__body" />
            <path d="M22 21 L26 17 M27 26 L31 22" className="bd-probe__grip" />
            <path d="M39 40 Q52 52 64 52" className="bd-probe__lead" />
          </svg>
        </div>
      )}
      <div className="bd-scope" ref={scope} aria-hidden data-testid="scope">
        <p className="bd-scope__k">
          <span className="bd-scope__ch">CH1</span>
          <b data-testid="scope-label">{label}</b>
        </p>
        <canvas ref={cv} width={176} height={58} />
        <p className="bd-scope__v">
          <span>{vpp}</span>
          <span>{B.scopeDemo[l]}</span>
        </p>
      </div>
    </>
  )
}

function place(el: HTMLElement, x: number, y: number) {
  const w = 200
  const h = 112
  const nx = x + 26 + w > window.innerWidth ? x - w - 18 : x + 26
  const ny = y + 22 + h > window.innerHeight ? y - h - 14 : y + 22
  el.style.transform = `translate3d(${Math.max(8, nx)}px, ${Math.max(8, ny)}px, 0)`
}
