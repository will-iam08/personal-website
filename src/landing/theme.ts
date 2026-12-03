/**
 * Landing palettes (v4). All three are refinements of the 3D lab's own palette (design/art-direction/ART_DIRECTION.md §6 and
 * the lab renders): a slate charcoal base (lab bulkheads #1C222B, honed deck), satin titanium neutrals (#6E757B), the cool
 * overhead light of the atrium, and exactly one accent taken from the lab's emissives:
 *   a  Door strip (default): tungsten amber of the lab doors / pad strips (#E87A14, #FFA048), desaturated toward champagne
 *   b  Screen: the lab's cyan screens and mezzanine strips (#19C8F0), desaturated toward steel-cyan
 *   c  Titanium: no colour accent at all, satin titanium with a muted steel-blue (the coolest, quietest variant)
 * Pick with `?theme=a|b|c` (kept for the session). The hero background is `?bg=atrium|grid` (atrium is the default).
 * Colours are linear-ish RGB 0..1 for the WebGL scene and hex for CSS (landing.css reads the data-lt attribute on <html>).
 */
export type ThemeId = 'a' | 'b' | 'c'
export type BgId = 'atrium' | 'grid'

export interface ScenePalette {
  /** page background (the scene draws it, so the canvas is opaque) */
  bg: [number, number, number]
  /** the cool overhead light: light shaft, ceiling panels, dust */
  light: [number, number, number]
  /** the one accent: strips, instrument glows, edge light */
  acc: [number, number, number]
}

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export const THEMES: Record<ThemeId, { name: string; css: { bg: string; acc: string }; scene: ScenePalette }> = {
  a: { name: 'Door strip', css: { bg: '#0b0e12', acc: '#d6a66e' }, scene: { bg: hex('#0b0e12'), light: hex('#dfe7ee'), acc: hex('#e3a35f') } },
  b: { name: 'Screen', css: { bg: '#0a0e12', acc: '#8cc6d4' }, scene: { bg: hex('#0a0e12'), light: hex('#dde8f0'), acc: hex('#5fc3dc') } },
  c: { name: 'Titanium', css: { bg: '#0c0d10', acc: '#a9b7c6' }, scene: { bg: hex('#0c0d10'), light: hex('#e4e7ea'), acc: hex('#93a7bd') } },
}

const KEY = 'pw.lt'

function param(name: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(name)
  } catch {
    return null
  }
}

export function themeId(): ThemeId {
  const q = param('theme')
  if (q === 'a' || q === 'b' || q === 'c') {
    try {
      sessionStorage.setItem(KEY, q)
    } catch {
      /* storage blocked */
    }
    return q
  }
  try {
    const s = sessionStorage.getItem(KEY)
    if (s === 'a' || s === 'b' || s === 'c') return s
  } catch {
    /* storage blocked */
  }
  return 'a'
}

export const bgId = (): BgId => (param('bg') === 'grid' ? 'grid' : 'atrium')

/** set the palette on <html> before the first paint of the landing (the loader overlay reads it too) */
export function applyTheme(): ThemeId {
  const t = themeId()
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-lt', t)
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[t].css.bg)
  }
  return t
}
