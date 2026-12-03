/**
 * Hero scene for the About page (v3): a full-screen night city made of light, in raw WebGL 1 (no three.js on the landing).
 *
 * Layers (back to front, one shader program): stars; five depth layers of towers, each followed by its window lights; rain;
 * drifting motes (the nearest are big bokeh); the name particles; the cursor wake; shockwave rings; a few glow sprites.
 * The camera drifts slowly and every layer moves with the mouse at its own rate (parallax).
 *
 * Signature moment: on load the name particles stream up out of the city and assemble into "William Li" over the real h1
 * (sampled from its rendered glyphs, see ../nameGlyphs.ts) in ~1.5 s; hovering the name scatters them back into the city and
 * they re-form when the cursor leaves. Scrolling or a key skips the assembly.
 * Interactions: the cursor leaves a glowing wake, a click sends a shockwave ring (particles shoved outward), press-and-hold
 * makes a vortex that gathers light, hovering "Enter the lab" makes the field lean toward and orbit the card, and clicking it
 * spirals the whole city into the button in ~0.8 s (the LabLoader iris then opens from the same point).
 *
 * Budget: DPR capped at 1.5; counts drop on phones and weak GPUs and adapt down if frames run long (the draw just uses a
 * shorter prefix of each shuffled buffer). The loop stops when the tab is hidden or the hero is off-screen (`setActive`).
 * Software-only WebGL gets no scene (the CSS backdrop stays).
 *
 * This file is the main-thread controller: it listens to the page (pointer, touch, device tilt, resize) and sends
 * RenderMsg to the renderer (./renderer.ts). Where OffscreenCanvas + module workers exist the renderer runs in
 * ./heroWorker.ts, so WebGL context creation, linking and drawing never block scrolling or input; otherwise inline.
 */
import type { RenderMsg, RenderOpts, RenderStats } from './renderer'

export interface HeroSceneOptions {
  lite: boolean
  reduced: boolean
}

export interface HeroScene {
  setActive(on: boolean): void
  setScroll(vh: number): void
  /** region (CSS px) where particles dim so text stays readable */
  setCalm(rect: DOMRect | null): void
  /** hovering the lab button: the field leans toward and orbits the card (its rect, CSS px) */
  hint(card: { left: number; top: number; width: number; height: number }, on: boolean): void
  /** the lab button was clicked: pull everything into (x, y) */
  portal(x: number, y: number): void
  burst(x: number, y: number, strength?: number): void
  /** glyph points of the name (CSS px relative to `at`, its top-left); `assemble` plays the stream-in */
  setName(pts: Float32Array, at: [number, number], assemble: boolean): void
  /** the name's top-left moved (scroll, layout) */
  nameAt(x: number, y: number): void
  /** scatter the name back into the city (hover) or re-form it */
  scatter(on: boolean): void
  /** finish the assembly now */
  skip(): void
  destroy(): void
}

export interface HeroStats {
  frames: number
  /** CPU time spent in the frame callback (EMA, ms) */
  cpuMs: number
  /** time between frames (EMA, ms) */
  dtMs: number
  quality: number
  running: boolean
  counts: RenderStats['counts']
  /** name assembly progress 0..1 */
  asm: number
  asmMs: number
  webgl: boolean
  /** rendering in a worker (OffscreenCanvas) */
  worker: boolean
}

declare global {
  interface Window {
    __hero?: HeroStats
  }
}


/** Run the renderer off the main thread when the browser can. `?heroWorker=0` forces the inline path (QA). */
function canUseWorker(canvas: HTMLCanvasElement): boolean {
  if (new URLSearchParams(window.location.search).get('heroWorker') === '0') return false
  return typeof Worker !== 'undefined' && typeof canvas.transferControlToOffscreen === 'function' && typeof OffscreenCanvas !== 'undefined'
}

type Port = { send(m: RenderMsg): void; close(): void }

export async function createHeroScene(canvas: HTMLCanvasElement, opts: HeroSceneOptions): Promise<HeroScene | null> {
  const stats: HeroStats = {
    frames: 0, cpuMs: 0, dtMs: 0, quality: 1, running: false,
    counts: { towers: 0, lights: 0, motes: 0, rain: 0, stars: 0, name: 0, wake: 0, rings: 0 }, asm: 0, asmMs: -1, webgl: true, worker: false,
  }
  const onStats = (s: RenderStats, running: boolean) => {
    Object.assign(stats, s, { counts: { ...s.counts } })
    stats.running = running
  }
  let onLost = () => {}
  const init: RenderOpts = { ...opts, w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 }

  let port: Port | null = null
  if (canUseWorker(canvas)) {
    let worker: Worker
    try {
      worker = new Worker(new URL('./heroWorker.ts', import.meta.url), { type: 'module', name: 'hero-scene' })
    } catch {
      worker = null as unknown as Worker
    }
    if (worker) {
      const off = canvas.transferControlToOffscreen()
      const ok = await new Promise<boolean>((resolve) => {
        worker.onmessage = (e: MessageEvent<{ t: string; s?: RenderStats; running?: boolean }>) => {
          const d = e.data
          if (d.t === 'stats' && d.s) onStats(d.s, !!d.running)
          else if (d.t === 'ready') resolve(true)
          else if (d.t === 'fail') resolve(false)
          else if (d.t === 'lost') onLost()
        }
        worker.onerror = () => resolve(false)
        worker.postMessage({ t: 'init', canvas: off, opts: init }, [off])
      })
      if (!ok) {
        worker.terminate()
        // the canvas belongs to the (now dead) worker: no inline fallback on this element; the CSS backdrop stays
        return null
      }
      stats.worker = true
      port = {
        send: (m) => worker.postMessage(m),
        // the worker closes itself after releasing the context; terminate is the safety net
        close: () => window.setTimeout(() => worker.terminate(), 500),
      }
    }
  }
  if (!port) {
    const { createRenderer } = await import('./renderer')
    const r = await createRenderer(canvas, init, onStats, () => onLost())
    if (!r) return null
    port = { send: (m) => r.handle(m), close: () => {} }
  }
  const p = port
  const send = (m: RenderMsg) => p.send(m)
  window.__hero = stats

  // ---- input ----
  const onMove = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return
    send({ t: 'pointer', x: e.clientX, y: e.clientY, tilt: !opts.lite })
  }
  const onLeave = () => send({ t: 'hover', on: false })
  const interactive = (t: EventTarget | null) => t instanceof Element && !!t.closest('a, button, input, textarea, [role="dialog"]')
  const onDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || e.button !== 0 || interactive(e.target)) return
    send({ t: 'jump', x: e.clientX, y: e.clientY })
    send({ t: 'press', on: true })
    send({ t: 'burst', x: e.clientX, y: e.clientY, s: 0.8 })
  }
  const onUp = () => send({ t: 'press', on: false })
  // touch: the finger repels while it is down (scrolling included) and a tap sends a burst
  let touchStart = { x: 0, y: 0, t: 0 }
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0]
    if (!t) return
    send({ t: 'jump', x: t.clientX, y: t.clientY })
    touchStart = { x: t.clientX, y: t.clientY, t: performance.now() }
  }
  const onTouchMove = (e: TouchEvent) => {
    const t = e.touches[0]
    if (t) send({ t: 'pointer', x: t.clientX, y: t.clientY, tilt: false })
  }
  const onTouchEnd = (e: TouchEvent) => {
    send({ t: 'hover', on: false })
    const t = e.changedTouches[0]
    if (t && performance.now() - touchStart.t < 350 && Math.hypot(t.clientX - touchStart.x, t.clientY - touchStart.y) < 12 && !interactive(e.target)) {
      send({ t: 'burst', x: t.clientX, y: t.clientY, s: 1 })
    }
  }
  // device tilt, only where it needs no permission prompt (Android Chrome); iOS asks, so it is skipped there
  const DO = (window as Window & { DeviceOrientationEvent?: { requestPermission?: unknown } }).DeviceOrientationEvent
  const tiltOk = opts.lite && !!DO && typeof DO.requestPermission !== 'function'
  const onOrient = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return
    send({ t: 'tilt', x: Math.max(-1, Math.min(1, e.gamma / 30)), y: Math.max(-1, Math.min(1, (e.beta - 45) / 30)) })
  }
  const onResize = () => send({ t: 'resize', w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio || 1 })

  const passive = { passive: true } as const
  if (!opts.reduced) {
    window.addEventListener('pointermove', onMove, passive)
    window.addEventListener('pointerdown', onDown, passive)
    window.addEventListener('pointerup', onUp, passive)
    window.addEventListener('pointercancel', onUp, passive)
    document.documentElement.addEventListener('pointerleave', onLeave, passive)
    window.addEventListener('blur', onLeave)
    window.addEventListener('touchstart', onTouchStart, passive)
    window.addEventListener('touchmove', onTouchMove, passive)
    window.addEventListener('touchend', onTouchEnd, passive)
    if (tiltOk) window.addEventListener('deviceorientation', onOrient, passive)
  }
  window.addEventListener('resize', onResize, passive)

  let alive = true
  const api: HeroScene = {
    setActive(on) {
      if (!alive) return
      if (opts.reduced) on = false
      stats.running = on
      send({ t: 'active', on })
    },
    setScroll(v) {
      send({ t: 'scroll', v })
    },
    setCalm(rect) {
      send({ t: 'calm', r: rect ? [rect.left, rect.top, rect.right, rect.bottom] : null })
    },
    hint(c, on) {
      send({ t: 'hint', x: c.left + c.width / 2, y: c.top + c.height / 2, w: c.width / 2, h: c.height / 2, on })
    },
    portal(x, y) {
      send({ t: 'portal', x, y })
    },
    burst(x, y, strength = 1) {
      send({ t: 'burst', x, y, s: strength })
    },
    setName(pts, at, assemble) {
      send({ t: 'name', pts, at, assemble: assemble && !opts.reduced })
    },
    nameAt(x, y) {
      send({ t: 'nameAt', x, y })
    },
    scatter(on) {
      send({ t: 'scatter', on })
    },
    skip() {
      send({ t: 'skip' })
    },
    destroy() {
      if (!alive) return
      alive = false
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('deviceorientation', onOrient)
      window.removeEventListener('resize', onResize)
      send({ t: 'destroy' })
      p.close()
      stats.running = false
    },
  }
  onLost = () => {
    stats.running = false
    stats.webgl = false
    canvas.dispatchEvent(new CustomEvent('hero-lost'))
  }
  return api
}

export { sampleGlyphs } from '../nameGlyphs'
