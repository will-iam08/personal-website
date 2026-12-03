import type * as THREE from 'three'

/**
 * SkylineCity's merged far-city meshes (buildings, neon, ground, streets), published so other floors can draw the same city
 * again from another place without building or uploading anything new: they make their own THREE.Mesh objects that share
 * these geometries and materials (the owner, SkylineCity, disposes them). Coordinates are SkylineCity's opening space.
 */
type Listener = (meshes: readonly THREE.Mesh[] | null) => void

let current: readonly THREE.Mesh[] | null = null
const listeners = new Set<Listener>()

export const cityShare = {
  get: () => current,
  set(meshes: readonly THREE.Mesh[] | null) {
    current = meshes
    listeners.forEach((f) => f(meshes))
  },
  subscribe(fn: Listener): () => void {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
}
