import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { LAB_Y, type AABB, type PlayerPose } from './layout'

/**
 * Optional authored lab (public/models/lab.glb, Astra). Contract: design/cinematics/CONTRACT.md §6.
 * Everything here is read from named nodes; when the file is missing or invalid `loadLabModel()` resolves null and the procedural lab ships.
 */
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

export function extractLab(root: THREE.Object3D): LabData | null {
  root.position.set(0, LAB_Y, 0)
  root.updateMatrixWorld(true)
  const byName = new Map<string, THREE.Object3D>()
  root.traverse((o) => {
    if (o.name) byName.set(norm(o.name), o)
  })
  const data: LabData = {
    root, stations: {}, colliders: [], bounds: null, entry: null, elevator: null, exitDoor: null, holo: null,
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
      const u = o.userData as { color?: string; intensity?: number; distance?: number }
      data.lights.push({
        pos: worldPos(o),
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
    return extractLab(gltf.scene)
  } catch {
    return null
  }
}
