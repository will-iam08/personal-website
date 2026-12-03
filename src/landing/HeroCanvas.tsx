import { useEffect, useRef } from 'react'
import type { HeroScene } from './scene/heroScene'
import { isPhoneLike, prefersReducedMotion } from './detect'

/**
 * Mounts the WebGL hero scene (./scene/heroScene, its own small chunk) inside the About backdrop, after the page is idle so
 * it never competes with the first paint. While it runs, the CSS rain and skyline step aside (data-scene on .ab-bg); if
 * WebGL is missing or fails, they simply stay (static gradient fallback). `?scene=0` turns it off (QA before/after).
 *
 * The loop only runs while the hero is on screen and the tab is visible. Window events drive the lab button link:
 *   pw:portal-hint {x, y, on}  hovering "Visit my lab"   pw:portal {x, y}  it was clicked (the scene pulls into that point)
 */

export const PORTAL_EVENT = 'pw:portal'
export const PORTAL_HINT_EVENT = 'pw:portal-hint'

// scene start timing (see the effect below); the towers' rise-in intro covers the wait
const AFTER_LCP_MS = 350
const NO_LCP_MS = 900
const START_CAP_MS = 3000

const sceneOff = () => new URLSearchParams(window.location.search).get('scene') === '0'

export function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const bg = canvas?.parentElement
    if (!canvas || !bg || sceneOff()) return
    let scene: HeroScene | null = null
    let dead = false
    let heroIn = true
    let leaving = false
    const cleanups: Array<() => void> = []

    const update = () => scene?.setActive(heroIn && !document.hidden && !leaving)

    const start = async () => {
      let mod: typeof import('./scene/heroScene')
      try {
        mod = await import('./scene/heroScene')
      } catch {
        return
      }
      if (dead) return
      try {
        const made = await mod.createHeroScene(canvas, { lite: isPhoneLike(), reduced: prefersReducedMotion() })
        // the page may have left while the shaders linked: release the context right away
        if (dead) return made?.destroy()
        scene = made
      } catch (e) {
        console.warn('[hero] scene failed', e)
        scene = null
      }
      if (!scene) return
      const s = scene
      bg.setAttribute('data-scene', '')
      canvas.setAttribute('data-on', '')
      canvas.addEventListener('hero-lost', () => {
        bg.removeAttribute('data-scene')
        canvas.removeAttribute('data-on')
      })

      const text = document.querySelector('.ab-hero__text')
      let pending = 0
      const onScroll = () => {
        if (pending) return
        pending = requestAnimationFrame(() => {
          pending = 0
          s.setScroll(window.scrollY / Math.max(1, window.innerHeight))
          s.setCalm(text?.getBoundingClientRect() ?? null)
        })
      }
      onScroll()
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('resize', onScroll, { passive: true })
      cleanups.push(() => {
        cancelAnimationFrame(pending)
        window.removeEventListener('scroll', onScroll)
        window.removeEventListener('resize', onScroll)
      })

      const hero = document.getElementById('top')
      if (hero && typeof IntersectionObserver !== 'undefined') {
        const io = new IntersectionObserver((en) => {
          heroIn = en.some((e) => e.isIntersecting)
          update()
        })
        io.observe(hero)
        cleanups.push(() => io.disconnect())
      }
      document.addEventListener('visibilitychange', update)
      cleanups.push(() => document.removeEventListener('visibilitychange', update))

      const onHint = (e: Event) => {
        const d = (e as CustomEvent<{ x: number; y: number; on: boolean }>).detail
        s.hint(d.x, d.y, d.on)
      }
      const onPortal = (e: Event) => {
        const d = (e as CustomEvent<{ x: number; y: number }>).detail
        s.portal(d.x, d.y)
        // keep it running through the pull even if the page has scrolled, then stop before the lab compiles its shaders
        heroIn = true
        update()
        const id = window.setTimeout(() => {
          leaving = true
          update()
        }, 900)
        cleanups.push(() => window.clearTimeout(id))
      }
      window.addEventListener(PORTAL_HINT_EVENT, onHint)
      window.addEventListener(PORTAL_EVENT, onPortal)
      cleanups.push(() => {
        window.removeEventListener(PORTAL_HINT_EVENT, onHint)
        window.removeEventListener(PORTAL_EVENT, onPortal)
      })
      update()
    }

    // Safari has no requestIdleCallback
    const hasRic = typeof window.requestIdleCallback === 'function'
    let idle = 0
    let wait = 0
    let cap = 0
    let lcpObs: PerformanceObserver | undefined
    // The scene is decoration: it starts once the page's own largest paint has settled (350 ms after the last LCP entry;
    // 900 ms after load where there is no LCP API, e.g. Safari; never later than 3 s), then on idle.
    const go = () => {
      if (idle || dead) return
      window.clearTimeout(wait)
      window.clearTimeout(cap)
      lcpObs?.disconnect()
      idle = hasRic ? window.requestIdleCallback(() => void start(), { timeout: 1500 }) : window.setTimeout(() => void start(), 50)
    }
    const arm = (ms: number) => {
      window.clearTimeout(wait)
      wait = window.setTimeout(go, ms)
    }
    const kick = () => {
      cap = window.setTimeout(go, START_CAP_MS)
      let lcp = false
      try {
        lcpObs = new PerformanceObserver(() => {
          lcp = true
          arm(AFTER_LCP_MS)
        })
        lcpObs.observe({ type: 'largest-contentful-paint', buffered: true })
      } catch {
        /* no LCP API */
      }
      if (!lcp) arm(NO_LCP_MS)
    }
    if (document.readyState === 'complete') kick()
    else window.addEventListener('load', kick, { once: true })

    return () => {
      dead = true
      window.removeEventListener('load', kick)
      window.clearTimeout(wait)
      window.clearTimeout(cap)
      lcpObs?.disconnect()
      if (hasRic) window.cancelIdleCallback(idle)
      else window.clearTimeout(idle)
      cleanups.forEach((c) => c())
      scene?.destroy()
      scene = null
      bg.removeAttribute('data-scene')
    }
  }, [])

  return <canvas ref={ref} className="ab-bg__scene" aria-hidden data-testid="hero-scene" />
}
