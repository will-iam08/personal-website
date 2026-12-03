import { useEffect, type RefObject } from 'react'
import { prefersReducedMotion } from './detect'

/**
 * Pointer-driven hover life for the About page (mouse / trackpad only, motion allowed):
 *   [data-magnet]  buttons lean toward the cursor when it comes within ~28 px (CSS `translate`, so it composes with the
 *                  hover / press `transform`s already in landing.css)
 *   [data-tilt]    cards tilt a few degrees toward the cursor (CSS `rotate`, the parent supplies `perspective`) and a soft
 *                  glare follows it (--gx / --gy, drawn by ::after)
 *   .ab-spot       a soft light that follows the cursor over the sections below the hero (lights the backdrop through
 *                  the translucent cards); transform only, so it is compositor work
 * One delegated pointermove, batched to one rAF; nothing per frame when the pointer is still.
 */
const REACH = 28

export function useHoverFx(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el || typeof window.matchMedia !== 'function') return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches || prefersReducedMotion()) return
    let raf = 0
    let x = 0
    let y = 0
    let tilted: HTMLElement | null = null
    const pulled = new Set<HTMLElement>()
    const spot = el.querySelector<HTMLElement>('.ab-spot')

    const resetTilt = (t: HTMLElement) => {
      t.style.rotate = ''
      t.removeAttribute('data-fx-on')
    }
    const apply = () => {
      raf = 0
      for (const m of el.querySelectorAll<HTMLElement>('[data-magnet]')) {
        const b = m.getBoundingClientRect()
        if (!b.width) continue
        const inside = x > b.left - REACH && x < b.right + REACH && y > b.top - REACH && y < b.bottom + REACH
        if (inside) {
          const k = Number(m.dataset.magnet) || 0.25
          const dx = Math.max(-10, Math.min(10, (x - (b.left + b.width / 2)) * k))
          const dy = Math.max(-7, Math.min(7, (y - (b.top + b.height / 2)) * k))
          m.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`
          pulled.add(m)
        } else if (pulled.has(m)) {
          m.style.translate = ''
          pulled.delete(m)
        }
      }
      const hit = document.elementFromPoint(x, y)
      if (spot) {
        spot.style.transform = `translate3d(${x.toFixed(0)}px, ${y.toFixed(0)}px, 0)`
        spot.toggleAttribute('data-on', hit instanceof Element && !!hit.closest('.ab-sec, .ab-foot'))
      }
      const t = hit instanceof Element ? hit.closest<HTMLElement>('[data-tilt]') : null
      if (tilted && tilted !== t) resetTilt(tilted)
      tilted = t
      if (t && el.contains(t)) {
        const b = t.getBoundingClientRect()
        const nx = ((x - b.left) / b.width) * 2 - 1
        const ny = ((y - b.top) / b.height) * 2 - 1
        const max = Number(t.dataset.tilt) || 4
        const ang = Math.min(1, Math.hypot(nx, ny)) * max
        t.style.rotate = `${(-ny).toFixed(3)} ${nx.toFixed(3)} 0 ${ang.toFixed(2)}deg`
        t.style.setProperty('--gx', `${((nx + 1) * 50).toFixed(1)}%`)
        t.style.setProperty('--gy', `${((ny + 1) * 50).toFixed(1)}%`)
        t.setAttribute('data-fx-on', '')
      }
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      x = e.clientX
      y = e.clientY
      if (!raf) raf = requestAnimationFrame(apply)
    }
    const onLeave = () => {
      spot?.removeAttribute('data-on')
      pulled.forEach((m) => (m.style.translate = ''))
      pulled.clear()
      if (tilted) resetTilt(tilted)
      tilted = null
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('scroll', onLeave, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('scroll', onLeave)
      onLeave()
    }
  }, [root])
}
