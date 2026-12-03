/**
 * Device and URL rules for the landing page. Everyone lands on the About page (src/landing/About.tsx); the 3D lab is a
 * dynamic import started from its "Visit my lab" button, so the first load never includes three.js or any model.
 *
 * Phone-like (no lab button, a short "needs a computer" line instead):
 *   - touch-only devices: primary pointer is coarse AND it cannot hover (phones, tablets used by touch), or
 *   - a phone user agent (iPhone / iPod / Android "Mobile" / other mobile browsers), for odd media-query support.
 * Laptops and desktops (fine pointer or hover), touchscreen laptops included, get the button.
 *
 * `?view=3d` skips the About page and starts the lab transition right away (deep links, perf probes, phone QA of the 3D site).
 */
export function isPhoneLike(): boolean {
  if (typeof window === 'undefined') return false
  const mq = (q: string) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches
  const touchOnly = mq('(hover: none) and (pointer: coarse)')
  const ua = navigator.userAgent || ''
  const phoneUa = /iPhone|iPod|Android.+Mobile|Windows Phone|IEMobile|Opera Mini|Mobile Safari/i.test(ua)
  return touchOnly || phoneUa
}

export const labRequested = () => new URLSearchParams(window.location.search).get('view') === '3d'

/** The current URL with `view` set to 3d (entering the lab) or removed (the About page); other params (?qa, ?d03 …) are kept. */
export function urlFor(view: '3d' | 'about'): string {
  const u = new URL(window.location.href)
  if (view === '3d') u.searchParams.set('view', '3d')
  else u.searchParams.delete('view')
  return u.pathname + u.search + u.hash
}

export const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Leave the 3D lab for the About page: a fresh load of the light page (frees the GPU and every model). */
export function exitToAbout(): void {
  window.location.assign(urlFor('about'))
}
