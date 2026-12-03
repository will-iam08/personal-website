import type * as THREE from 'three'
import type { Geo } from './geo'

/**
 * District 03 building trial: one procedural SkylineCity block (seed 5, grid cell gx=-20, gz=-104) is replaced by the
 * authored `public/models/district03-building.glb` (Codex). All values are in OPENING space: SkylineCity is mounted
 * inside the `OPEN_OFFSET` group, so the offset is applied exactly once by that parent and never here.
 *
 * Toggle: on by default (since 2026-12-03); `?d03=0` keeps the baseline procedural block for comparison. Both come from the same build.
 */
export const D03 = {
  /** grid cell in SkylineCity's loop (before jitter) */
  gx: -20,
  gz: -104,
  /** jittered base centre of the original block, opening space (y = street level) */
  base: [-17.80845911512545, 0, -102.77234791348332] as const,
  /** world base after OPEN_OFFSET, for reference only */
  worldBase: [-79.80845911512545, -11.5, 198.0276520865167] as const,
  footprint: [17.722927128767097, 17.236253188567353] as const,
  height: 137.94749998349613,
  url: '/models/district03-building.glb',
}

/** The glb's lit-room glazing material (emissive RGB 0.8 over room_depth_trim_1k), boosted in the seated view. */
export const D03_GLAZING = 'D03 neutral room / opaque mobile glazing'
/** emissiveIntensity = 1 + D03_GLAZING_SEAT * seatView: effective emission 0.8 standing, 0.8 * 2.625 = 2.1 seated. */
export const D03_GLAZING_SEAT = 1.625
/** The loaded glazing material (shared by its meshes, never cloned), set by District03Building while mounted; StationOpening writes one uniform per frame. */
export const d03Glazing: { mat: THREE.MeshStandardMaterial | null } = { mat: null }

/** Default when the URL has no `d03` parameter: on since 2026-12-03 (approved by William); `?d03=0` is the opt-out for comparison. */
const D03_DEFAULT = true

export function d03Enabled(): boolean {
  if (typeof window === 'undefined') return D03_DEFAULT
  const v = new URLSearchParams(window.location.search).get('d03')
  if (v === null) return D03_DEFAULT
  return !(v === '0' || v === 'false' || v === 'off')
}

export const isD03Cell = (gx: number, gz: number) => gx === D03.gx && gz === D03.gz

/** Dev only: hashes of the city geometry with the District 03 cell cut out, so ?d03=0 and ?d03=1 can be compared exactly. */
export function exposeD03Debug(on: boolean, cell: { x: number; z: number; b: number[]; n: number[] }, B: Geo, N: Geo): void {
  const hash = (g: Geo, cut: number[]) => {
    // FNV-1a over the float32 bytes of position / uv / colour, skipping the cell's own vertices (cut = position-array range)
    let h = 0x811c9dc5
    const f = new Float32Array(1)
    const u8 = new Uint8Array(f.buffer)
    const eat = (arr: number[], per: number) => {
      const a = (cut[0] / 3) * per
      const b = (cut[1] / 3) * per
      for (let i = 0; i < arr.length; i++) {
        if (i >= a && i < b) continue
        f[0] = arr[i]
        for (let k = 0; k < 4; k++) h = Math.imul(h ^ u8[k], 0x01000193)
      }
    }
    eat(g.p, 3)
    eat(g.u, 2)
    eat(g.c, 3)
    return (h >>> 0).toString(16).padStart(8, '0')
  }
  ;(window as unknown as Record<string, unknown>).__d03 = {
    on,
    cell: { x: cell.x, z: cell.z, expected: [D03.base[0], D03.base[2]] },
    // with d03 on the cell went to the throwaway buffers, so nothing is cut; with it off the cell's own range is cut
    neighbours: { B: hash(B, on ? [0, 0] : cell.b), N: hash(N, on ? [0, 0] : cell.n) },
    cellVertices: { B: (cell.b[1] - cell.b[0]) / 3, N: (cell.n[1] - cell.n[0]) / 3 },
    vertices: { B: B.p.length / 3, N: N.p.length / 3 },
  }
}
