import * as THREE from 'three'

/**
 * v4 opening layout (ported from design/v4/station-opening.html).
 * All coordinates here are in the mockup's "opening space". The scene root applies `OPEN_OFFSET`
 * so the lab's landing pad ends up exactly in front of the rooftop forecourt (ROOF_Y, z = 29.5).
 */

/** Opening-space → world translation (lab pad (62,60,-271.3) → world (0,48.5,29.5)). */
export const OPEN_OFFSET = new THREE.Vector3(-62, -11.5, 300.8)

export const ST = { x: 0, y: 40, z: 0 }
export const STPAD = new THREE.Vector3(0, 40, -20.5)
export const LAB = { x: 62, z: -300 }
export const LPAD = new THREE.Vector3(62, 60, -271.3)

/** Camera eye on the station platform. */
export const STCAM = new THREE.Vector3(0, 41.75, 3.5)
/** Researcher stops here when asking. */
export const SPEECH_POS = new THREE.Vector3(0, 40, -4.2)

import { loadCinematic, samplePath } from './cinematics'

/**
 * The flown lane is DATA: it is sampled from the cinematics' shuttle tracks (design/cinematics/flight_in|out.json, or the placeholders),
 * so the city's lane-safety rules automatically follow whatever path is authored.
 */
const lanePts: THREE.Vector3[] = [
  ...samplePath(loadCinematic('flight_in'), 0.25),
  ...samplePath(loadCinematic('flight_out'), 0.25),
]

/** Distance (xz) to the flown lane and the lane's altitude at the nearest point. */
export function laneInfo(x: number, z: number): { d: number; y: number } {
  let bd = 1e9
  let by = 0
  for (const p of lanePts) {
    const d = Math.hypot(p.x - x, p.z - z)
    if (d < bd) {
      bd = d
      by = p.y
    }
  }
  return { d: bd, y: by }
}

/** Horizontal clearance kept between any building footprint and the flown lane (shuttle wingspan ~9 m + margin). */
export const LANE_CLEARANCE = 12
/**
 * Lowest lane altitude among the lane points that pass within `LANE_CLEARANCE` of the footprint box (null if none).
 * Buildings under such a point must be capped below it; buildings further out may stay tall (a canyon).
 */
export function laneAltitudeOver(minX: number, maxX: number, minZ: number, maxZ: number): number | null {
  let best: number | null = null
  const c = LANE_CLEARANCE
  for (const p of lanePts) {
    if (p.x < minX - c || p.x > maxX + c || p.z < minZ - c || p.z > maxZ + c) continue
    if (best === null || p.y < best) best = p.y
  }
  return best
}

export const ARRIVE = new THREE.CatmullRomCurve3([
  new THREE.Vector3(160, 92, -170),
  new THREE.Vector3(70, 70, -110),
  new THREE.Vector3(18, 54, -52),
  new THREE.Vector3(0, 47, -24),
  new THREE.Vector3(0, 40, -20.5),
])
export const DEPART = new THREE.CatmullRomCurve3([
  new THREE.Vector3(0, 40, -20.5),
  new THREE.Vector3(0, 48, -26),
  new THREE.Vector3(-20, 62, -70),
  new THREE.Vector3(-90, 84, -150),
  new THREE.Vector3(-220, 110, -260),
])

/** Sky-traffic lanes. None crosses the shuttle's lane band (see laneInfo cap in the city builder). */
export const SKY_LANES = [
  { a: 'z', x: -42, y: 58, v: -1 },
  { a: 'z', x: -34, y: 64, v: 1 },
  { a: 'z', x: 104, y: 70, v: -1 },
  { a: 'z', x: 112, y: 78, v: 1 },
  { a: 'x', z: -118, y: 96, v: 1 },
  { a: 'x', z: -126, y: 102, v: -1 },
  { a: 'x', z: -205, y: 54, v: 1 },
  { a: 'x', z: -212, y: 58, v: -1 },
  { a: 'z', x: -90, y: 88, v: 1 },
  { a: 'x', z: -40, y: 22, v: 1 },
  { a: 'x', z: -330, y: 90, v: -1 },
] as const
