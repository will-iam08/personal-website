import { useEffect, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { quality, TIERS } from './quality'
import { frameGpu } from './opening/PostFx'

/**
 * Auto quality: watches frame time in 2 s windows for as long as the page runs (not only at start, so a laptop that heats up and
 * throttles still steps down) and moves one tier at a time.
 * - Down: median frame > 22 ms (< 45 fps) or 90th percentile > 34 ms in a window.
 * - Up: only with evidence of headroom. With a GPU timer: the next tier's estimated GPU time stays under 60 % of the frame budget for
 *   3 windows. Without one (vsync hides headroom): a trial step after 4 smooth windows; if it then runs slow it steps back and
 *   waits longer before the next trial (30 s, 60 s, … up to 10 min).
 * Frames over 250 ms (tab switch, a one-off load hitch) are ignored; each change is followed by a 1.5 s settle period.
 */
const WINDOW_MS = 2000
const SETTLE_MS = 1500
const SLOW_MED = 22
const SLOW_P90 = 34

function pixelsOf(t: number): number {
  const s = TIERS[t]
  const w = window.innerWidth
  const h = window.innerHeight
  const dpr = Math.max(0.6, Math.min(window.devicePixelRatio || 1, s.maxDpr, Math.sqrt(s.pixelBudget / Math.max(1, w * h))))
  return w * h * dpr * dpr * (s.msaa ? 1.35 : 1)
}

export function QualityGovernor() {
  const st = useRef({
    dts: [] as number[],
    gpu: [] as number[],
    winStart: 0,
    settleUntil: performance.now() + 6000, // no decisions while the first models load and shaders compile
    smooth: 0,
    headroom: 0,
    trialFrom: -1,
    trialWindows: 0,
    backoff: 30_000,
    nextTrial: 0,
    refresh: 1000 / 60,
  })

  useEffect(
    () =>
      quality.subscribe(() => {
        const s = st.current
        s.settleUntil = performance.now() + SETTLE_MS
        s.dts.length = 0
        s.gpu.length = 0
      }),
    [],
  )

  useFrame((_, delta) => {
    const s = st.current
    const now = performance.now()
    if (!quality.auto || document.hidden) {
      s.winStart = now
      s.dts.length = 0
      return
    }
    if (now < s.settleUntil) {
      s.winStart = now
      return
    }
    const ms = delta * 1000
    if (ms > 0 && ms < 250) s.dts.push(ms)
    if (frameGpu.ms != null) s.gpu.push(frameGpu.ms)
    if (now - s.winStart < WINDOW_MS) return
    s.winStart = now
    const d = [...s.dts].sort((a, b) => a - b)
    const g = [...s.gpu].sort((a, b) => a - b)
    s.dts.length = 0
    s.gpu.length = 0
    if (d.length < 20) return
    const med = d[d.length >> 1]
    const p90 = d[Math.floor(d.length * 0.9)]
    // display refresh: the fastest steady frame time we have seen (vsync caps it)
    s.refresh = Math.max(4, Math.min(s.refresh, med))
    const budget = Math.max(s.refresh, 1000 / 60)
    const t = quality.tier

    if (med > SLOW_MED || p90 > SLOW_P90) {
      s.smooth = 0
      s.headroom = 0
      if (s.trialFrom >= 0 && s.trialWindows <= 2) {
        // the trial step up was too much: go back and wait longer before trying again
        s.backoff = Math.min(600_000, s.backoff * 2)
        s.nextTrial = now + s.backoff
      }
      s.trialFrom = -1
      if (t > 0) quality.setAutoTier(t - 1)
      return
    }
    if (s.trialFrom >= 0 && ++s.trialWindows > 2) s.trialFrom = -1 // trial passed
    if (t >= TIERS.length - 1) return

    if (g.length >= 10) {
      const gpuMed = g[g.length >> 1]
      const est = gpuMed * (pixelsOf(t + 1) / pixelsOf(t))
      s.headroom = est < budget * 0.6 ? s.headroom + 1 : 0
      if (s.headroom >= 3) {
        s.headroom = 0
        quality.setAutoTier(t + 1)
      }
      return
    }
    // no GPU timer: trial step after sustained smooth running
    s.smooth = med <= budget * 1.15 ? s.smooth + 1 : 0
    if (s.smooth >= 4 && now >= s.nextTrial) {
      s.smooth = 0
      s.trialFrom = t
      s.trialWindows = 0
      s.nextTrial = now + s.backoff
      quality.setAutoTier(t + 1)
    }
  }, -50)
  return null
}
