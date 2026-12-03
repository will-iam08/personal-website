/**
 * Load progress of the 3D lab, reported by the world as it boots and read by the landing page's transition (src/landing/LabLoader).
 * No dependencies (no three.js, no zustand), so the light landing chunk can import it. Test hook: window.__boot (dev or ?qa).
 *
 * Reporters:
 *   - src/landing/Site.tsx: `code` (lab JS chunks resolved)
 *   - src/world/World.tsx: `code` = 1 once the world chunk runs; `items*` from THREE.DefaultLoadingManager (every glb / texture / file)
 *   - src/state/store.ts (setWorldReady): `ready` when the world reports ready
 *   - src/world/opening/StationOpening.tsx: `prewarm` steps of the first shader prewarm that starts after `ready`
 */
import { QA_HOOKS } from './qa'

export interface BootProgress {
  /** 0..1: lab code downloaded (App chunk, then world chunk) */
  code: number
  itemsLoaded: number
  itemsTotal: number
  /** the world reported ready (models in the scene) */
  ready: boolean
  /** shader prewarm after ready: steps done / total (null until it starts) */
  prewarm: number | null
  prewarmDone: boolean
}

let state: BootProgress = { code: 0, itemsLoaded: 0, itemsTotal: 0, ready: false, prewarm: null, prewarmDone: false }
const listeners = new Set<(s: BootProgress) => void>()

export const boot = {
  get: () => state,
  set(patch: Partial<BootProgress>) {
    const next = { ...state, ...patch }
    // never go backwards (a later lazy batch may grow itemsTotal; that is fine, the loader keeps its own monotonic display)
    next.code = Math.max(state.code, next.code)
    next.ready = state.ready || next.ready
    next.prewarmDone = state.prewarmDone || next.prewarmDone
    state = next
    listeners.forEach((f) => f(state))
  },
  subscribe(f: (s: BootProgress) => void) {
    listeners.add(f)
    return () => {
      listeners.delete(f)
    }
  },
}

if (QA_HOOKS) (window as unknown as Record<string, unknown>).__boot = boot
