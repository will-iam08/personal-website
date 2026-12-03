import { QA_HOOKS } from '@/state/qa'
import * as THREE from 'three'
import type { AABB, PlayerPose } from './layout'

/**
 * L2 observation deck: shared runtime registry (layout collision, ObservatoryL2 scene and PlayerController read it).
 * The deck lives far east of the lab (x = 600) so it never overlaps the tower or the city; its floor is at y = -30.
 * `ObservatoryL2.tsx` fills the anchors from the procedural deck, or from public/models/observatory.glb when that file exists.
 */
export const L2_X = 600
export const L2_Y = -30
export const isL2Pos = (x: number): boolean => x > 300

export interface L2Registry {
  /** walkable rectangle (absolute x/z) */
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number }
  colliders: AABB[]
  /** pose where the visitor steps out of the elevator (−Z = facing) */
  spawn: PlayerPose
  /** the elevator call button: stand within `callRadius` and press E */
  callAnchor: [number, number, number]
  callRadius: number
  /** the telescope: stand within `scopeRadius` of `scopeStand` and press E */
  scopeStand: [number, number, number]
  scopeRadius: number
  /** outdoor terrace floor point facing the city (Spawn_ObservatoryTerrace), null until observatory.glb provides it */
  terrace: PlayerPose | null
  /** true once observatory.glb replaced the procedural deck */
  glb: boolean
}

export const L2: L2Registry = {
  bounds: { minX: L2_X - 8.5, maxX: L2_X + 8.5, minZ: -7.4, maxZ: 4.6 },
  colliders: [],
  spawn: { x: L2_X, y: L2_Y, z: 3.0, yaw: 0, pitch: 0.02 },
  callAnchor: [L2_X, L2_Y, 4.4],
  callRadius: 3.4,
  scopeStand: [L2_X, L2_Y, -0.1],
  scopeRadius: 3.0,
  terrace: null,
  glb: false,
}

/** while `active` the player controller points the camera here (the telescope eyepiece) */
export const scopeState = {
  active: false,
  eye: new THREE.Vector3(),
  look: new THREE.Vector3(),
}

/** UI hint published by the scene (null, 'scope' or 'call') */
export type L2Prompt = null | 'scope' | 'call'
type Listener = () => void
export const l2Ui = {
  prompt: null as L2Prompt,
  targetIndex: 0,
  slewing: false,
  scope: false,
  listeners: new Set<Listener>(),
  emit() {
    this.listeners.forEach((f) => f())
  },
}

if (QA_HOOKS) (window as unknown as Record<string, unknown>).__l2 = L2
