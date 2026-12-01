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

/** Fixed shuttle lane, station pad → lab pad. */
export const LANE: THREE.Vector3[] = [
  new THREE.Vector3(0, 41, -20.5),
  new THREE.Vector3(0, 52, -40),
  new THREE.Vector3(6, 72, -90),
  new THREE.Vector3(28, 80, -165),
  new THREE.Vector3(54, 74, -232),
  new THREE.Vector3(62, 66, -258),
  new THREE.Vector3(62, 60, -271.3),
]
export const laneCurve = new THREE.CatmullRomCurve3(LANE)
export const backCurve = new THREE.CatmullRomCurve3([...LANE].reverse())
const lanePts = laneCurve.getSpacedPoints(80)

/** Distance (xz) to the flight lane and the lane's altitude at the nearest point. */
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
