/**
 * Which experience to load. Decided once, before React mounts, so phones never download three.js or any .glb.
 *
 * About page (no 3D) when:
 *   - the URL says `?view=about`, or
 *   - the device is touch-only: primary pointer is coarse AND it cannot hover (phones, and tablets used by touch), or
 *   - the user agent is a phone (iPhone / iPod / Android "Mobile" / other mobile browsers), as a fallback for odd media-query support.
 * The 3D site always loads with `?view=3d`, and on laptops / desktops (fine pointer or hover), touchscreen laptops included.
 */
export type Experience = 'about' | '3d'

export function pickExperience(): Experience {
  if (typeof window === 'undefined') return '3d'
  const view = new URLSearchParams(window.location.search).get('view')
  if (view === 'about') return 'about'
  if (view === '3d') return '3d'
  const mq = (q: string) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches
  const touchOnly = mq('(hover: none) and (pointer: coarse)')
  const ua = navigator.userAgent || ''
  const phoneUa = /iPhone|iPod|Android.+Mobile|Windows Phone|IEMobile|Opera Mini|Mobile Safari/i.test(ua)
  return touchOnly || phoneUa ? 'about' : '3d'
}
