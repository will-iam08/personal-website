import { memo } from 'react'
import { HeroCanvas } from './HeroCanvas'

/**
 * Backdrop for the About page. The WebGL hero scene (HeroCanvas, a soft view into the lab) mounts on top after idle and
 * draws everything while it runs. Underneath is the static fallback, plain CSS gradients that sketch the same room: the
 * oculus light shaft, the pool where it lands and two defocused strip lights in the theme accent. It shows without WebGL,
 * before the scene starts and under reduced motion. A fixed film-grain + vignette layer sits over both.
 */
export const Backdrop = memo(function Backdrop() {
  return (
    <div className="ab-bg" aria-hidden>
      <div className="ab-bg__still" data-testid="hero-still">
        <i className="ab-bg__shaft" />
        <i className="ab-bg__strip ab-bg__strip--l" />
        <i className="ab-bg__strip ab-bg__strip--r" />
      </div>
      <HeroCanvas />
      <div className="ab-spot" />
      <div className="ab-bg__grade" />
    </div>
  )
})
