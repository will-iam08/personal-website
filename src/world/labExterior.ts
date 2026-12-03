import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { AABB } from './layout'

/**
 * Lab tower exterior and rooftop forecourt (`public/models/lab_exterior.glb`, design/cinematics/LAB_EXTERIOR_HANDOFF.md).
 * Root `LabExterior` is rooftop-local (floor y = 0, entry threshold z = 2.8, pad seam z = 11.8) and is mounted once at world
 * LAB_EXTERIOR_ORIGIN, identity rotation, scale 1. It replaces the procedural tower body, rooftop pavilion, rails and
 * exterior props in LabTowerAndStations (the invisible rooftopDoor proxy stays). Its hidden COL_* boxes become the rooftop
 * colliders (see `collideWithLayout`); while it is missing the legacy exterior and its colliders stay.
 */
export const LAB_EXTERIOR_ORIGIN = new THREE.Vector3(0, 48.5, 0)

export const labExterior = {
  /** world-space rooftop obstacles from the glb's COL_* boxes (empty = use the legacy rooftop colliders) */
  colliders: [] as AABB[],
}

export interface LabExteriorRig {
  scene: THREE.Group
  dispose: () => void
}

export async function loadLabExterior(): Promise<LabExteriorRig | null> {
  // ?ext=0 keeps the legacy procedural exterior (before/after comparisons, fallback check)
  if (new URLSearchParams(location.search).get('ext') === '0') return null
  const head = await fetch('/models/lab_exterior.glb', { method: 'HEAD' })
  const ct = head.headers.get('content-type') || ''
  if (!head.ok || ct.includes('text/html')) return null
  const gltf = await new GLTFLoader().loadAsync('/models/lab_exterior.glb')
  const scene = gltf.scene
  scene.position.copy(LAB_EXTERIOR_ORIGIN)
  scene.updateMatrixWorld(true)
  const geos = new Set<THREE.BufferGeometry>()
  const mats = new Set<THREE.Material>()
  const tex = new Set<THREE.Texture>()
  const cols: AABB[] = []
  const bx = new THREE.Box3()
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (/^COL_/.test(o.name)) {
      bx.setFromObject(o)
      cols.push({ minX: bx.min.x, maxX: bx.max.x, minY: bx.min.y, maxY: bx.max.y, minZ: bx.min.z, maxZ: bx.max.z })
      o.visible = false
      if (mesh.isMesh) geos.add(mesh.geometry)
      return
    }
    if (!mesh.isMesh) return
    geos.add(mesh.geometry)
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      mats.add(m)
      const std = m as THREE.MeshStandardMaterial
      if (std.isMeshStandardMaterial) {
        std.envMapIntensity = 0.45
        if (std.map) tex.add(std.map)
      }
    }
  })
  labExterior.colliders = cols
  return {
    scene,
    dispose: () => {
      labExterior.colliders = []
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      tex.forEach((t) => t.dispose())
    },
  }
}
