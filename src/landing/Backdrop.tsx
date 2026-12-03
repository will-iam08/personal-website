import { memo } from 'react'
import { HeroCanvas } from './HeroCanvas'

/**
 * Quiet night-city backdrop for the About page: slate gradient, two slow teal / amber glows, fine rain and a distant skyline
 * with a few lit windows. CSS transforms and opacity only (compositor work, no layout or paint per frame); still under
 * prefers-reduced-motion. Fixed behind the page, decorative only.
 * The WebGL hero scene (HeroCanvas) mounts on top of these after idle and replaces the CSS rain and skyline while it runs;
 * without WebGL they stay as the static fallback.
 */

// deterministic skyline (same every load, so no layout or hydration surprises)
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const W = 1600
const H = 260
const { towers, windows } = (() => {
  const r = rng(7)
  let x = 0
  let d = ''
  const win: Array<{ x: number; y: number; warm: boolean; blink: number }> = []
  while (x < W) {
    const w = 26 + r() * 70
    const h = 50 + r() ** 1.6 * 190
    const top = H - h
    d += `M${x.toFixed(0)} ${H}V${top.toFixed(0)}H${(x + w).toFixed(0)}V${H}Z`
    // a spire on some towers
    if (r() > 0.78) d += `M${(x + w / 2 - 1.5).toFixed(0)} ${top.toFixed(0)}v-${(10 + r() * 24).toFixed(0)}h3V${top.toFixed(0)}Z`
    const n = Math.floor(r() * 3)
    for (let i = 0; i < n; i++) {
      win.push({ x: x + 5 + r() * (w - 12), y: top + 8 + r() * (h - 24), warm: r() > 0.42, blink: r() > 0.6 ? 1 + Math.floor(r() * 3) : 0 })
    }
    x += w + r() * 6
  }
  return { towers: d, windows: win }
})()

export const Backdrop = memo(function Backdrop() {
  return (
    <div className="ab-bg" aria-hidden>
      <div className="ab-bg__glow ab-bg__glow--teal" />
      <div className="ab-bg__glow ab-bg__glow--amber" />
      <div className="ab-bg__rain" />
      <svg className="ab-bg__city" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice">
        <defs>
          <linearGradient id="ab-city" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#141b24" />
            <stop offset="1" stopColor="#0a0d12" />
          </linearGradient>
        </defs>
        <path d={towers} fill="url(#ab-city)" />
        {windows.map((w, i) => (
          <rect
            key={i}
            x={w.x.toFixed(1)}
            y={w.y.toFixed(1)}
            width="3"
            height="4"
            className={w.blink ? `ab-win ab-win--b${w.blink}` : 'ab-win'}
            fill={w.warm ? '#d9a55b' : '#6fb9c4'}
          />
        ))}
      </svg>
      <HeroCanvas />
      <div className="ab-spot" />
      <div className="ab-bg__fog" />
    </div>
  )
})
