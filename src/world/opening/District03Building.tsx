import React, { useEffect, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { smoothTexture } from '../texQuality'
import { D03, D03_GLAZING, d03Enabled, d03Glazing } from './district03'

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
      if (m.name === D03_GLAZING) d03Glazing.mat = m as THREE.MeshStandardMaterial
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

let loading: Promise<THREE.Object3D | null> | null = null
let placed: Promise<void> | null = null
let markPlaced: () => void = () => {}

/**
 * Starts the District 03 glb download (once). World calls it as soon as the lab chunk runs, so the file loads alongside the other
 * models instead of after the scene mounts. One GET, no HEAD: it is registered with THREE.DefaultLoadingManager (itemStart/itemEnd)
 * before the request goes out, so the Visit-my-lab transit progress counts it from the start (its embedded textures are counted by
 * the same manager when GLTFLoader decodes them). A missing file (404, or the SPA's index.html) resolves to null, no console error.
 * The parsed scene is kept for the page's lifetime, so a second visit to the lab reuses it.
 */
export function loadD03(): Promise<THREE.Object3D | null> {
  if (loading) return loading
  placed = new Promise<void>((r) => (markPlaced = r))
  const mgr = THREE.DefaultLoadingManager
  mgr.itemStart(D03.url)
  loading = fetch(D03.url)
    .then(async (r) => {
      const ct = r.headers.get('content-type') || ''
      if (!r.ok || ct.includes('text/html')) return null
      const g = await new GLTFLoader().parseAsync(await r.arrayBuffer(), D03.url.slice(0, D03.url.lastIndexOf('/') + 1))
      g.scene.name = 'district03-building'
      prepare(g.scene)
      return g.scene
    })
    .catch((e) => {
      console.warn('[d03] building not loaded', e)
      return null
    })
    .then((o) => {
      mgr.itemEnd(D03.url)
      if (!o) markPlaced()
      return o
    })
  return loading
}

/**
 * Resolves once the building is in the scene, or right away when it never will be (toggle off, file missing). World waits for it
 * before it reports ready, so the transit loader's shader prewarm (StationOpening, first full run after ready) compiles and
 * draws the tower too and nothing loads or compiles mid-flight.
 */
export function d03Placed(): Promise<void> {
  if (!placed && d03Enabled()) void loadD03()
  return placed ?? Promise.resolve()
}

/**
 * The authored District 03 tower (`public/models/district03-building.glb`, Codex). Base-centre origin, +Y up, yaw 0,
 * unit scale; placed at the suppressed procedural block's base centre in opening space (the parent applies OPEN_OFFSET).
 * On by default; `?d03=0` keeps the procedural block for comparison. Phones never get the 3D lab, so they never request it.
 */
export const District03Building: React.FC<{ position: readonly [number, number, number] }> = ({ position }) => {
  const [obj, setObj] = useState<THREE.Object3D | null>(null)
  useEffect(() => {
    let alive = true
    void loadD03().then((o) => {
      if (alive && o) setObj(o)
    })
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (obj) markPlaced()
  }, [obj])
  return (
    <group position={position as [number, number, number]}>
      {obj && <primitive object={obj} />}
    </group>
  )
}
