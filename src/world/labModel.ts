import { QA_HOOKS } from '@/state/qa'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { LAB_Y, type AABB, type PlayerPose } from './layout'

/**
 * Optional authored lab (public/models/lab.glb, Astra). Contract: design/cinematics/CONTRACT.md §6.
 * Everything here is read from named nodes; when the file is missing or invalid `loadLabModel()` resolves null and the procedural lab ships.
 */
/**
 * The authored `Basement` group (server room, at glb y = -60) is hidden while the procedural basement meshes + collision are active.
 * Flip to true once the code reads the basement's stations/colliders from lab.glb (Station_bay_<n>, COL_Basement*, Spawn_Basement).
 */
export const AUTHORED_BASEMENT = false

/** emissive intensity scale for the authored neon/lamp materials (KHR_materials_emissive_strength 2-3 reads washed out through bloom) */
const NEON_SCALE = 0.4

export interface LabStationData {
  anchor: [number, number, number]
  yaw: number
  radius: number
  eye?: [number, number, number]
  look?: [number, number, number]
}

export interface LabData {
  root: THREE.Object3D
  stations: Record<string, LabStationData>
  colliders: AABB[]
  bounds: AABB | null
  entry: PlayerPose | null
  elevator: PlayerPose | null
  exitDoor: [number, number, number] | null
  holo: [number, number, number] | null
  /** true when the baked atlas can actually be drawn (the meshes carry UVs); false = interim flat shading + real-time lights */
  baked: boolean
  lights: Array<{ pos: [number, number, number]; color: number; intensity: number; distance: number }>
  npcPaths: Record<string, Array<[number, number]>>
  screens: Record<string, THREE.Mesh>
  stationProxies: Array<{ id: string; pos: [number, number, number] }>
}

const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _f = new THREE.Vector3()
const worldPos = (o: THREE.Object3D): [number, number, number] => {
  o.getWorldPosition(_p)
  return [_p.x, _p.y, _p.z]
}
const poseOf = (o: THREE.Object3D, pitch = -0.05): PlayerPose => {
  o.getWorldQuaternion(_q)
  _f.set(0, 0, -1).applyQuaternion(_q)
  const p = worldPos(o)
  return { x: p[0], y: p[1], z: p[2], yaw: Math.atan2(-_f.x, -_f.z), pitch }
}
const norm = (n: string) => n.replace(/\./g, '_')

/**
 * The two baked atlases (Atrium_/Basement_BakedDiffuse) carry the Cycles lighting in their EMISSIVE texture (white emissive, near-black base).
 * Draw them unlit with that texture so the bake reads exactly like the stills; keep the authored neon materials emissive, a bit softer.
 */
function prepareLabMaterials(root: THREE.Object3D): boolean {
  const cache = new Map<THREE.Material, THREE.Material>()
  let bakedOk = true
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    const swap = (m: THREE.Material): THREE.Material => {
      const std = m as THREE.MeshStandardMaterial
      if (!std.isMeshStandardMaterial) return m
      const hit = cache.get(m)
      if (hit) return hit
      let out: THREE.Material = m
      const bakedMesh = /BakedDiffuse/.test(std.name) && !!std.emissiveMap
      const hasUv = !!mesh.geometry.attributes.uv
      if (bakedMesh && !hasUv) {
        // lab.glb v1 exports the baked hull without UVs (atlas cannot be mapped): flat cool-grey shading, lit by the real-time lights
        bakedOk = false
        out = new THREE.MeshStandardMaterial({ name: std.name, color: 0x8196ad, roughness: 0.62, metalness: 0.06, envMapIntensity: 0.7, side: std.side })
      } else if (bakedMesh) {
        const map = std.emissiveMap!
        map.colorSpace = THREE.SRGBColorSpace
        out = new THREE.MeshBasicMaterial({ name: std.name, map, side: std.side })
      } else if (std.emissiveIntensity > 1.01 || /light|lamp/i.test(std.name)) {
        std.emissiveIntensity *= NEON_SCALE
        std.envMapIntensity = 0.6
      } else {
        std.envMapIntensity = 0.5
      }
      cache.set(m, out)
      return out
    }
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material)
  })
  const bsm = root.getObjectByName('Basement')
  if (bsm) bsm.visible = AUTHORED_BASEMENT
  return bakedOk
}

export function extractLab(root: THREE.Object3D): LabData | null {
  const baked = prepareLabMaterials(root)
  root.position.set(0, LAB_Y, 0)
  root.updateMatrixWorld(true)
  const byName = new Map<string, THREE.Object3D>()
  root.traverse((o) => {
    if (o.name) byName.set(norm(o.name), o)
  })
  const data: LabData = {
    root, baked, stations: {}, colliders: [], bounds: null, entry: null, elevator: null, exitDoor: null, holo: null,
    lights: [], npcPaths: {}, screens: {}, stationProxies: [],
  }
  const box = new THREE.Box3()
  const unit = new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1))
  const npcTmp: Record<string, Array<[number, number, number]>> = {}
  root.traverse((o) => {
    const n = norm(o.name || '')
    if (n === 'Spawn_Entry') data.entry = poseOf(o, -0.06)
    else if (n === 'Spawn_Elevator') data.elevator = poseOf(o, -0.04)
    else if (n === 'Spawn_ExitDoor') data.exitDoor = worldPos(o)
    else if (n === 'Holo_Center') data.holo = worldPos(o)
    else if (n.startsWith('Station_') && !n.startsWith('Station_bay_') && n !== 'Station_tunnel') {
      const id = n.slice(8)
      const ps = poseOf(o)
      const radius = Number((o.userData as { radius?: number }).radius) || 4.4
      data.stations[id] = { ...(data.stations[id] ?? {}), anchor: [ps.x, ps.y, ps.z], yaw: ps.yaw, radius }
    } else if (n.startsWith('Focus_') && !n.startsWith('Focus_bay_')) {
      const id = n.slice(6)
      const prev = data.stations[id] ?? ({} as LabStationData)
      data.stations[id] = { ...prev, eye: worldPos(o) }
    } else if (n.startsWith('FocusLook_') && !n.startsWith('FocusLook_bay_')) {
      const id = n.slice(10)
      const prev = data.stations[id] ?? ({} as LabStationData)
      const l = worldPos(o)
      data.stations[id] = { ...prev, look: l }
      data.stationProxies.push({ id, pos: l })
    } else if (n.startsWith('Light_')) {
      const pos = worldPos(o)
      if (!AUTHORED_BASEMENT && pos[1] < LAB_Y - 30) return
      const u = o.userData as { color?: string; intensity?: number; distance?: number }
      data.lights.push({
        pos,
        color: u.color ? parseInt(String(u.color).replace('#', ''), 16) : 0xcfeaff,
        intensity: Number(u.intensity) || 6,
        distance: Number(u.distance) || 24,
      })
    } else if (n.startsWith('NPC_')) {
      const m = /^NPC_(.+)_(\d+)$/.exec(n)
      if (m) {
        const arr = (npcTmp[m[1]] ??= [])
        arr[Number(m[2]) - 1] = worldPos(o)
      }
    } else if (n.startsWith('Screen_')) {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) data.screens[n.slice(7)] = mesh
    } else if (n.startsWith('COL_')) {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) box.setFromObject(mesh)
      else box.copy(unit).applyMatrix4(o.matrixWorld)
      const aabb: AABB = { minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, minZ: box.min.z, maxZ: box.max.z }
      if (n === 'COL_Bounds') data.bounds = aabb
      else if (aabb.maxY > LAB_Y - 30) data.colliders.push(aabb) // main-floor colliders only (basement ones sit ~60 m lower)
      o.visible = false
    }
  })
  for (const [id, pts] of Object.entries(npcTmp)) {
    data.npcPaths[id] = pts.filter(Boolean).map((p) => [p[0], p[2]] as [number, number])
  }
  // a usable lab needs bounds, an entry spawn and at least the exit + one auto-focus station
  if (!data.bounds || !data.entry || !data.stations['exit'] || !data.stations['skills']) return null
  return data
}

/** Probe + load; resolves null (never throws) when the file is absent or does not satisfy the contract. */
export async function loadLabModel(): Promise<LabData | null> {
  try {
    const head = await fetch('/models/lab.glb', { method: 'HEAD' })
    const ct = head.headers.get('content-type') || ''
    if (!head.ok || ct.includes('text/html')) return null
    const gltf = await new GLTFLoader().loadAsync('/models/lab.glb')
    const d = extractLab(gltf.scene)
    if (QA_HOOKS) (window as unknown as Record<string, unknown>).__lab = d
    return d
  } catch {
    return null
  }
}
