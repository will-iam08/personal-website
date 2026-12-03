import { useEffect, useRef } from 'react'
import type { HeroScene } from './scene/heroScene'
import { isPhoneLike, prefersReducedMotion } from './detect'

/**
 * Mounts the WebGL hero scene (./scene/heroScene, its own small chunk) behind the About page, after the page is idle so it
 * never competes with the first paint. While it runs, the CSS rain and skyline step aside (data-scene on .ab-bg and .ab);
 * if WebGL is missing or fails, they simply stay (static gradient fallback). `?scene=0` turns it off (QA before/after).
 *
 * The name: once the scene is up, the h1's glyphs are sampled and the particles stream up out of the city into them. The h1
 * shows only its outline meanwhile (data-asm="run" → "land" → removed, ~1.8 s), so the particle letters read; scrolling,
 * the wheel or a key skips straight to the end. Hovering the name (a tap on phones) scatters the particles back into the
 * city (data-scatter) and they re-form when the cursor leaves.
 *
 * The loop only runs while the hero is on screen and the tab is visible. Window events drive the lab card link:
 *   pw:portal-hint {left, top, width, height, on}  hovering "Enter the lab" (the card's rect)
 *   pw:portal {x, y}  it was clicked (the scene spirals into that point)
 */

export const PORTAL_EVENT = 'pw:portal'
export const PORTAL_HINT_EVENT = 'pw:portal-hint'

// scene start timing (see the effect below); the towers' rise-in intro covers the wait
const AFTER_LCP_MS = 300
const NO_LCP_MS = 900
const START_CAP_MS = 3000
/** h1 outline-only while the particles fly in, then the fill fades back over them */
const ASM_LAND_MS = 1500
const ASM_END_MS = 2300
/** a tap on the name (phones) scatters it for this long */
const TAP_SCATTER_MS = 1100

const sceneOff = () => new URLSearchParams(window.location.search).get('scene') === '0'

export function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const bg = canvas?.parentElement
    const root = bg?.closest<HTMLElement>('.ab') ?? null
    if (!canvas || !bg || sceneOff()) return
    let scene: HeroScene | null = null
    let dead = false
    let heroIn = true
    let leaving = false
    const cleanups: Array<() => void> = []
    const lite = isPhoneLike()
    const reduced = prefersReducedMotion()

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
        const made = await mod.createHeroScene(canvas, { lite, reduced })
        // the page may have left while the shaders linked: release the context right away
        if (dead) return made?.destroy()
        scene = made
      } catch (e) {
        console.warn('[hero] scene failed', e)
        scene = null
      }
      if (!scene) return
      const s = scene
      const name = document.querySelector<HTMLElement>('.ab-name')
      bg.setAttribute('data-scene', '')
      root?.setAttribute('data-scene', '')
      canvas.setAttribute('data-on', '')
      canvas.addEventListener('hero-lost', () => {
        bg.removeAttribute('data-scene')
        root?.removeAttribute('data-scene')
        canvas.removeAttribute('data-on')
        name?.removeAttribute('data-asm')
        name?.removeAttribute('data-scatter')
      })

      // ---- the name ----
      const timers: number[] = []
      const endAsm = () => {
        timers.splice(0).forEach((t) => window.clearTimeout(t))
        name?.removeAttribute('data-asm')
      }
      let assembling = false
      const skip = () => {
        if (!assembling) return
        assembling = false
        s.skip()
        endAsm()
      }
      const sendName = (assemble: boolean) => {
        if (!name) return
        const g = mod.sampleGlyphs(name, lite ? 1500 : 3200)
        if (!g) return
        s.setName(g.pts, g.at, assemble)
        if (!assemble) return
        assembling = true
        name.setAttribute('data-asm', 'run')
        timers.push(
          window.setTimeout(() => name.setAttribute('data-asm', 'land'), ASM_LAND_MS),
          window.setTimeout(() => {
            assembling = false
            endAsm()
          }, ASM_END_MS),
        )
      }
      if (name) {
        // wait for the h1's own rise-in to finish so the glyphs are sampled where they rest
        const anims = typeof name.getAnimations === 'function' ? name.getAnimations() : []
        await Promise.race([Promise.all(anims.map((a) => a.finished)).catch(() => {}), new Promise((r) => setTimeout(r, 1200))])
        if (dead) return
        sendName(!reduced && window.scrollY < window.innerHeight * 0.4)
      }
      const skipKeys = (e: KeyboardEvent) => {
        if (e.key !== 'Tab' && e.key !== 'Shift') skip()
      }
      window.addEventListener('wheel', skip, { passive: true })
      window.addEventListener('keydown', skipKeys)
      cleanups.push(() => {
        window.removeEventListener('wheel', skip)
        window.removeEventListener('keydown', skipKeys)
        endAsm()
      })

      // hover (mouse) or tap (touch) on the name: scatter into the city, re-form after
      let tapTimer = 0
      const scatter = (on: boolean) => {
        if (!name) return
        if (on) skip()
        s.scatter(on)
        if (on) name.setAttribute('data-scatter', '')
        else name.removeAttribute('data-scatter')
      }
      const onNameEnter = (e: PointerEvent) => {
        if (e.pointerType !== 'touch') scatter(true)
      }
      const onNameLeave = (e: PointerEvent) => {
        if (e.pointerType !== 'touch') scatter(false)
      }
      const onNameTouch = () => {
        scatter(true)
        window.clearTimeout(tapTimer)
        tapTimer = window.setTimeout(() => scatter(false), TAP_SCATTER_MS)
      }
      if (name && !reduced) {
        name.addEventListener('pointerenter', onNameEnter)
        name.addEventListener('pointerleave', onNameLeave)
        name.addEventListener('touchstart', onNameTouch, { passive: true })
        cleanups.push(() => {
          window.clearTimeout(tapTimer)
          name.removeEventListener('pointerenter', onNameEnter)
          name.removeEventListener('pointerleave', onNameLeave)
          name.removeEventListener('touchstart', onNameTouch)
          name.removeAttribute('data-scatter')
        })
      }

      // ---- scroll / layout ----
      const text = document.querySelector('.ab-hero__text')
      let pending = 0
      const onScroll = () => {
        if (window.scrollY > 8) skip()
        if (pending) return
        pending = requestAnimationFrame(() => {
          pending = 0
          s.setScroll(window.scrollY / Math.max(1, window.innerHeight))
          s.setCalm(text?.getBoundingClientRect() ?? null)
          if (name) {
            const r = name.getBoundingClientRect()
            s.nameAt(r.left, r.top)
          }
        })
      }
      // a new layout (resize, rotation, language swap) gets freshly sampled glyphs, no replay
      let resample = 0
      const onLayout = () => {
        onScroll()
        window.clearTimeout(resample)
        resample = window.setTimeout(() => sendName(false), 220)
      }
      onScroll()
      window.addEventListener('scroll', onScroll, { passive: true })
      window.addEventListener('resize', onLayout, { passive: true })
      const swap = document.querySelector('.ab-swap')
      const mo = swap && typeof MutationObserver !== 'undefined' ? new MutationObserver(() => !swap.hasAttribute('data-swap') && onLayout()) : null
      if (swap && mo) mo.observe(swap, { attributes: true, attributeFilter: ['data-swap'] })
      cleanups.push(() => {
        cancelAnimationFrame(pending)
        window.clearTimeout(resample)
        mo?.disconnect()
        window.removeEventListener('scroll', onScroll)
        window.removeEventListener('resize', onLayout)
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
        const d = (e as CustomEvent<{ left: number; top: number; width: number; height: number; on: boolean }>).detail
        s.hint(d, d.on)
      }
      const onPortal = (e: Event) => {
        const d = (e as CustomEvent<{ x: number; y: number }>).detail
        skip()
        s.portal(d.x, d.y)
        // keep it running through the collapse even if the page has scrolled, then stop before the lab compiles its shaders
        heroIn = true
        update()
        const id = window.setTimeout(() => {
          leaving = true
          update()
        }, 1750)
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
    // The scene is decoration: it starts once the page's own largest paint has settled (300 ms after the last LCP entry;
    // 900 ms after load where there is no LCP API, e.g. Safari; never later than 3 s), then on idle.
    const go = () => {
      if (idle || dead) return
      window.clearTimeout(wait)
      window.clearTimeout(cap)
      lcpObs?.disconnect()
      idle = hasRic ? window.requestIdleCallback(() => void start(), { timeout: 1000 }) : window.setTimeout(() => void start(), 50)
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
      root?.removeAttribute('data-scene')
    }
  }, [])

  return <canvas ref={ref} className="ab-bg__scene" aria-hidden data-testid="hero-scene" />
}
