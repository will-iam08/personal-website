import * as THREE from 'three'

/**
 * Shared world interaction state (2026-12-03):
 * - the parked shuttle on the lab pad is clickable in free play ("Board shuttle / 登船返回"). StationOpening owns the
 *   model and publishes it here; PlayerController raycasts against its hull box (one ray/box test, no mesh raycast).
 * - mouse-look tuning shared by the controller and the tests.
 */
export const shuttleTarget = {
  /** the shuttle's outer flight group (StationOpening `m.sh`) */
  obj: null as THREE.Object3D | null,
  /** hull bounds in `obj`-local space (bind pose; refreshed with the part boxes when the shuttle lands) */
  boxLocal: null as THREE.Box3 | null,
  /** per-part boxes in `obj`-local space, captured in the landed pose (the folded wings make a V the overall box can't follow) */
  parts: [] as THREE.Box3[],
  /** true only while the shuttle sits parked on the lab pad (StationOpening mode 'landed') */
  boardable: false,
  /** 0..1 hover highlight target, eased by StationOpening */
  highlight: 0,
}

const inv = new THREE.Matrix4()
const localRay = new THREE.Ray()
const hit = new THREE.Vector3()

/**
 * Capture the shuttle's part boxes in its current pose (call once when it lands): one box per opaque visible mesh,
 * in `obj`-local space. Cheap enough to run on a state change, never per frame.
 */
export function refreshShuttleBoxes(): void {
  const o = shuttleTarget.obj
  if (!o) return
  o.updateMatrixWorld(true)
  inv.copy(o.matrixWorld).invert()
  const all = new THREE.Box3()
  const parts: THREE.Box3[] = []
  o.traverse((c) => {
    const mesh = c as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry || !mesh.visible) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    // skip glow cards / light cones (additive or mostly transparent): they are not something you click
    if (mats.every((m) => m && (m.blending === THREE.AdditiveBlending || (m.transparent && m.opacity < 0.5)))) return
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    const bb = mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(inv)
    if (bb.isEmpty()) return
    parts.push(bb)
    all.union(bb)
  })
  if (parts.length) {
    shuttleTarget.parts = parts
    shuttleTarget.boxLocal = all
  }
}

/** Does `ray` (world space) hit the parked shuttle within `maxDist` metres? Overall box first, then the part boxes. */
export function rayHitsShuttle(ray: THREE.Ray, maxDist = 90): boolean {
  const o = shuttleTarget.obj
  const b = shuttleTarget.boxLocal
  if (!shuttleTarget.boardable || !o || !b || !o.visible) return false
  inv.copy(o.matrixWorld).invert()
  localRay.copy(ray).applyMatrix4(inv)
  if (!localRay.intersectBox(b, hit)) return false
  const parts = shuttleTarget.parts
  let best = Infinity
  if (parts.length) {
    for (const p of parts) {
      if (localRay.intersectBox(p, hit)) best = Math.min(best, hit.distanceTo(localRay.origin))
    }
  } else {
    best = hit.distanceTo(localRay.origin)
  }
  // obj has unit scale, so local distances are world distances
  return best <= maxDist
}

/** Mouse look: radians per pixel of pointer-lock movement / drag, pitch limit, smoothing time constant. */
export const LOOK = {
  lockSens: 0.0022,
  dragSens: 0.0042,
  touchSens: 0.0046,
  pitchMax: 1.25,
  pitchMin: -1.25,
  /** seconds; pending mouse deltas are applied with k = 1 - exp(-dt / smoothTau) per frame */
  smoothTau: 0.025,
  /** single pointer-lock events larger than this (px) are treated as browser glitches and dropped */
  spikePx: 400,
} as const

/** Overlay state, sent as `pw:look-ui` only when it changes. */
export interface LookUiState {
  mode: 'off' | 'free' | 'locked'
  hover: 'shuttle' | null
}
export const LOOK_UI_EVENT = 'pw:look-ui'
/** the look card was clicked: take the mouse (pointer lock) for looking around */
export const REQUEST_LOOK_EVENT = 'pw:request-look'
