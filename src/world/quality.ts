/**
 * Render quality tiers + the user's choice (Auto / Low / High).
 *
 * The fill cost of this site is dominated by full-screen work: every pixel goes through PBR lighting, fog, a half-float
 * scene target, bloom and the output pass. On a Retina laptop (devicePixelRatio 2) the canvas is 4x the pixels of the CSS
 * size, so the tier mostly decides how many pixels we shade (a pixel budget, not a fixed dpr) and whether MSAA is on.
 * Changing tiers never changes a shader (same passes, same lights), so a switch costs no shader compile.
 *
 * Auto starts from a conservative guess based on the GPU name and is then steered by QualityGovernor (frame time over
 * several seconds, continuously, so thermal throttling on a fanless laptop also steps it down).
 * URL overrides for testing: ?q=low|medium|high|ultra (fixed tier).
 */
export type QualityPref = 'auto' | 'low' | 'high'
export type TierName = 'low' | 'medium' | 'high' | 'ultra'

export interface TierSpec {
  name: TierName
  /** never render above this device pixel ratio */
  maxDpr: number
  /** never shade more than this many pixels per frame (canvas width × height after dpr) */
  pixelBudget: number
  /** MSAA samples of the scene target */
  msaa: 0 | 4
  /** bloom target resolution relative to the canvas (UnrealBloomPass halves it again internally) */
  bloomScale: number
}

export const TIERS: readonly TierSpec[] = [
  { name: 'low', maxDpr: 1, pixelBudget: 1.0e6, msaa: 0, bloomScale: 0.5 },
  { name: 'medium', maxDpr: 1.25, pixelBudget: 2.0e6, msaa: 0, bloomScale: 0.5 },
  { name: 'high', maxDpr: 1.5, pixelBudget: 3.7e6, msaa: 4, bloomScale: 0.75 },
  { name: 'ultra', maxDpr: 2, pixelBudget: 8.3e6, msaa: 4, bloomScale: 1 },
]

const PREF_KEY = 'pw.quality'

function readPref(): QualityPref {
  try {
    const v = localStorage.getItem(PREF_KEY)
    if (v === 'low' || v === 'high' || v === 'auto') return v
  } catch {
    /* private mode */
  }
  return 'auto'
}

function urlTier(): number | null {
  if (typeof location === 'undefined') return null
  const q = new URLSearchParams(location.search).get('q')
  const i = TIERS.findIndex((t) => t.name === q)
  return i >= 0 ? i : null
}

/** First guess from the GPU name: discrete GPUs start high, Apple silicon medium, everything else (integrated, software) low. */
export function initialTierFor(renderer: string): number {
  const r = renderer.toLowerCase()
  if (/swiftshader|llvmpipe|software|microsoft basic/.test(r)) return 0
  if (/nvidia|geforce|rtx|quadro|radeon rx|radeon pro|arc\(tm\) a|arc a\d/.test(r)) return 2
  if (/apple m\d (pro|max|ultra)/.test(r)) return 2
  if (/apple/.test(r)) return 1
  return 0
}

type Listener = () => void

class QualityState {
  pref: QualityPref = readPref()
  /** index into TIERS actually in use */
  tier = 0
  /** tier the GPU guess suggested (Auto starts here) */
  guess = 0
  readonly forced = urlTier()
  private listeners = new Set<Listener>()

  get spec(): TierSpec {
    return TIERS[this.tier]
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emit() {
    for (const fn of this.listeners) fn()
  }

  /** called once the WebGL renderer exists */
  init(rendererName: string) {
    this.guess = initialTierFor(rendererName)
    this.apply()
  }

  /** tier for the current preference (Auto keeps whatever the governor chose, starting from the guess) */
  private apply(autoTier = this.guess) {
    const t = this.forced ?? (this.pref === 'low' ? 0 : this.pref === 'high' ? 2 : autoTier)
    if (t !== this.tier) {
      this.tier = t
      this.emit()
    } else this.emit()
  }

  setPref(p: QualityPref) {
    this.pref = p
    try {
      localStorage.setItem(PREF_KEY, p)
    } catch {
      /* private mode */
    }
    this.apply()
  }

  /** governor steps (Auto only) */
  get auto(): boolean {
    return this.forced === null && this.pref === 'auto'
  }

  setAutoTier(t: number) {
    if (!this.auto) return
    const c = Math.max(0, Math.min(TIERS.length - 1, t))
    if (c === this.tier) return
    this.tier = c
    this.emit()
  }
}

export const quality = new QualityState()

/** device pixel ratio for a canvas of cssW × cssH under a tier: capped by the tier's dpr and pixel budget */
export function dprFor(spec: TierSpec, cssW: number, cssH: number, deviceDpr: number): number {
  const byBudget = Math.sqrt(spec.pixelBudget / Math.max(1, cssW * cssH))
  return Math.max(0.6, Math.min(deviceDpr, spec.maxDpr, byBudget))
}
