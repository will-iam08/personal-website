import React, { useEffect, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { smoothTexture } from '../texQuality'
import { D03 } from './district03'

const TEX_SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap'] as const
const SRGB_SLOTS = new Set<string>(['map', 'emissiveMap'])

/** Realistic-renderer settings for the static glb: sRGB colour/emission, linear data maps, trilinear + anisotropy; no per-frame matrix work. */
function prepare(root: THREE.Object3D): void {
  root.traverse((o) => {
    o.matrixAutoUpdate = false
    o.updateMatrix()
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const rec = m as unknown as Record<string, THREE.Texture | null | undefined>
      for (const slot of TEX_SLOTS) {
        const t = rec[slot]
        if (!t) continue
        t.colorSpace = SRGB_SLOTS.has(slot) ? THREE.SRGBColorSpace : THREE.NoColorSpace
        smoothTexture(t)
      }
    }
  })
}

function dispose(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const m of mats) {
      const rec = m as unknown as Record<string, THREE.Texture | null | undefined>
      for (const slot of TEX_SLOTS) rec[slot]?.dispose()
      m.dispose()
    }
  })
}

/**
 * The authored District 03 tower (`public/models/district03-building.glb`, Codex). Base-centre origin, +Y up, yaw 0,
 * unit scale; placed at the suppressed procedural block's base centre in opening space (the parent applies OPEN_OFFSET).
 * Loaded lazily, only when the trial toggle is on; if the file is missing nothing is shown and nothing is logged as an error.
 */
export const District03Building: React.FC<{ position: readonly [number, number, number] }> = ({ position }) => {
  const [obj, setObj] = useState<THREE.Object3D | null>(null)
  useEffect(() => {
    let alive = true
    let loaded: THREE.Object3D | null = null
    fetch(D03.url, { method: 'HEAD' })
      .then((r) => {
        const ct = r.headers.get('content-type') || ''
        if (!r.ok || ct.includes('text/html')) return
        return new GLTFLoader().loadAsync(D03.url).then((g) => {
          loaded = g.scene
          loaded.name = 'district03-building'
          prepare(loaded)
          if (alive) setObj(loaded)
          else dispose(loaded)
        })
      })
      .catch((e) => console.warn('[d03] building not loaded', e))
    return () => {
      alive = false
      if (loaded) dispose(loaded)
    }
  }, [])
  return (
    <group position={position as [number, number, number]}>
      {obj && <primitive object={obj} />}
      {import.meta.env.DEV && new URLSearchParams(window.location.search).has('d03box') && (
        // dev-only footprint check: a box of the authored footprint and height (never in a production build)
        <mesh position={[0, D03.height / 2, 0]}>
          <boxGeometry args={[D03.footprint[0], D03.height, D03.footprint[1]]} />
          <meshBasicMaterial color={0xff7a1a} wireframe toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}
