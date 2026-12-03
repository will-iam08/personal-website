import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Floor } from '@/types/portfolio'
import type { PlayerPose } from './layout'
import { whenLabReached } from './lazyGate'

/**
 * Elevator ride scene (`public/models/elevator.glb`, CONTRACT.md §7) with procedural fallback while loading or on error.
 *
 * Storyboard (5.45 s, 2026-12-03 "real lift" pass):
 *   0.00–1.20 s: DoorsClose at its authored speed (1.20 s clip), Screen_Floor shows the origin floor.
 *   1.20–1.45 s: doors shut, a short pause before the car moves.
 *   1.45–2.25 s: jerk-limited ease-in acceleration (velocity follows (1 - cos πu) / 2).
 *   2.25–3.15 s: constant speed; ShaftLoopNear / ShaftLoopFar scroll with parallax, light vibration scaled by speed.
 *   3.15–3.95 s: ease-out deceleration (mirror of the acceleration).
 *   3.95–4.25 s: the car settles with a small damped bounce; Screen_Floor shows the arrival diamond.
 *   4.25–5.45 s: DoorsOpen at its authored speed (1.20 s clip); the veil fades over the last 0.25 s and the visitor
 *                steps out on the destination floor.
 * The ride never turns the camera: the visitor keeps mouse look (pointer lock or drag) the whole time.
 */
export const ELEVATOR_ORIGIN = new THREE.Vector3(0, -400, 0)
/** Cab-local eye (CamElevator) and look targets (front doorway + Screen_Floor; rear smoked glass shaft view). */
export const CAB_EYE = new THREE.Vector3(0.05, 1.65, 0.85)
export const CAB_LOOK_DOOR = new THREE.Vector3(0, 1.78, -1.3)
export const CAB_EYE_REAR = new THREE.Vector3(0, 1.65, -0.25)
export const CAB_LOOK_REAR = new THREE.Vector3(0, 1.6, 1.335)

/** Light_Landing_<floor> lamp strength (the portal light keeps its decay/distance, so no shader variant changes) */
const HALL_LIGHT_INTENSITY = 6

export type ElevFloor = 'basement' | 'main' | 'l2'
export const ELEV_LEVEL: Record<ElevFloor, number> = { basement: 0, main: 1, l2: 2 }
export const ELEV_CODE: Record<ElevFloor, string> = { basement: 'B1', main: 'L1', l2: 'L2' }

export interface RideState {
  /** 'select' = standing in the cab with the floor panel open (doors open), 'reopen' = current floor picked (doors close + reopen),
   *  'ride' = the 4.0 s ride */
  phase: 'select' | 'reopen' | 'ride'
  /** seconds since the cab was entered (drives the entry fade) / since the reopen started */
  enterT: number
  /** where the visitor stepped into the cab (used when they walk out again) */
  origin: PlayerPose
  originFloor: ElevFloor
  /** visual ride time the cab renders (set by the player controller from phase + t) */
  vt: number
  t: number
  dest: PlayerPose
  destFloor: Floor
  /** +1 ascending (B1 -> L1), -1 descending (L1 -> B1) */
  dir: 1 | -1
  fromLabel: string
  toLabel: string
  /** floor codes from origin to destination; the indicator steps through them during the travel */
  path?: string[]
  sfxCloseFired: boolean
  sfxFlipFired: boolean
  sfxOpenFired: boolean
  endFired: boolean
}

export const RIDE_T = {
  closeEnd: 1.2,
  departStart: 1.45,
  accelEnd: 2.25,
  decelStart: 3.15,
  arrive: 3.95,
  openStart: 4.25,
  openEnd: 5.45,
  /** the hand-off veil fades in from here to `end` */
  fadeStart: 5.2,
  end: 5.45,
} as const

/** Positive modulo: always returns [0, m). */
function posMod(v: number, m: number): number {
  return ((v % m) + m) % m
}

const TA = RIDE_T.accelEnd - RIDE_T.departStart
const TC = RIDE_T.decelStart - RIDE_T.accelEnd
const TD = RIDE_T.arrive - RIDE_T.decelStart
/** distance covered over the trip at unit top speed */
const D_UNIT = TA / 2 + TC + TD / 2

/**
 * Car motion at ride time `t`: S-curve trapezoid (ease-in, constant speed, ease-out).
 * travelFrac 0..1 of the trip, speedNorm 0..1 of top speed, accelNorm -1..1 (+ speeding up, - slowing down).
 */
export function rideTravelProgress(t: number): { travelFrac: number; speedNorm: number; accelNorm: number } {
  if (t <= RIDE_T.departStart) return { travelFrac: 0, speedNorm: 0, accelNorm: 0 }
  if (t >= RIDE_T.arrive) return { travelFrac: 1, speedNorm: 0, accelNorm: 0 }
  if (t < RIDE_T.accelEnd) {
    const u = (t - RIDE_T.departStart) / TA
    const x = TA * (u / 2 - Math.sin(Math.PI * u) / (2 * Math.PI))
    return { travelFrac: x / D_UNIT, speedNorm: (1 - Math.cos(Math.PI * u)) / 2, accelNorm: Math.sin(Math.PI * u) }
  }
  if (t < RIDE_T.decelStart) {
    return { travelFrac: (TA / 2 + (t - RIDE_T.accelEnd)) / D_UNIT, speedNorm: 1, accelNorm: 0 }
  }
  const u = (t - RIDE_T.decelStart) / TD
  const x = TA / 2 + TC + TD * (u / 2 + Math.sin(Math.PI * u) / (2 * Math.PI))
  return { travelFrac: x / D_UNIT, speedNorm: (1 + Math.cos(Math.PI * u)) / 2, accelNorm: -Math.sin(Math.PI * u) }
}

/**
 * Cab-relative eye offset in metres at ride time `t` for travel direction `dir` (+1 up): the body lags a little
 * under acceleration, light vibration while moving, and a damped settle bounce on arrival. Max ~1.3 cm; never rotates.
 */
export function rideEyeOffset(t: number, dir: 1 | -1, out: { x: number; y: number }): { x: number; y: number } {
  const { speedNorm, accelNorm } = rideTravelProgress(t)
  let y = -dir * accelNorm * 0.011
  let x = 0
  if (speedNorm > 0.002) {
    y += (Math.sin(t * 61) * 0.0011 + Math.sin(t * 97 + 0.8) * 0.0007) * speedNorm
    x += (Math.sin(t * 53 + 0.3) * 0.0008 + Math.sin(t * 83) * 0.0005) * speedNorm
  }
  if (t > RIDE_T.arrive) {
    const a = t - RIDE_T.arrive
    // the car overshoots a touch in the travel direction, then settles (~2.8 Hz, 0.13 s decay)
    y += dir * 0.012 * Math.exp(-a / 0.13) * Math.sin(2 * Math.PI * 2.8 * a)
  }
  out.x = x
  out.y = y
  return out
}

/** Floor codes from origin to destination, inclusive (L2 -> B1 passes L1). */
export function ridePath(from: ElevFloor, to: ElevFloor): string[] {
  const order: ElevFloor[] = ['basement', 'main', 'l2']
  const a = ELEV_LEVEL[from]
  const b = ELEV_LEVEL[to]
  const step = b >= a ? 1 : -1
  const out: string[] = []
  for (let i = a; ; i += step) {
    out.push(ELEV_CODE[order[i]])
    if (i === b) break
  }
  return out
}

interface FloorScreenRig {
  canvas: HTMLCanvasElement
  /** flipY = false for elevator.glb Screen_Floor (UV v=0 at top, v=1 at bottom) */
  glbTex: THREE.CanvasTexture
  /** flipY = true for procedural fallback PlaneGeometry */
  fallbackTex: THREE.CanvasTexture
  draw: (floorCode: string, dir: 1 | -1, phase: 'closing' | 'moving' | 'arrived') => void
  dispose: () => void
}

function createFloorScreenRig(): FloorScreenRig {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 106
  const g = canvas.getContext('2d')!

  const glbTex = new THREE.CanvasTexture(canvas)
  glbTex.colorSpace = THREE.SRGBColorSpace
  glbTex.flipY = false
  glbTex.minFilter = THREE.LinearFilter
  glbTex.magFilter = THREE.LinearFilter
  glbTex.generateMipmaps = false

  const fallbackTex = new THREE.CanvasTexture(canvas)
  fallbackTex.colorSpace = THREE.SRGBColorSpace
  fallbackTex.flipY = true
  fallbackTex.minFilter = THREE.LinearFilter
  fallbackTex.magFilter = THREE.LinearFilter
  fallbackTex.generateMipmaps = false

  let lastKey = ''
  const draw = (floorCode: string, dir: 1 | -1, phase: 'closing' | 'moving' | 'arrived') => {
    const key = `${floorCode}|${dir}|${phase}`
    if (key === lastKey) return
    lastKey = key

    // Crisp dark OLED panel background (moderate luminance to avoid bloom washout)
    g.fillStyle = '#040910'
    g.fillRect(0, 0, 256, 106)

    // Subtle horizontal OLED scanlines
    g.fillStyle = 'rgba(20, 48, 66, 0.22)'
    for (let y = 0; y < 106; y += 4) g.fillRect(0, y, 256, 1)

    // Perimeter bezel border
    const accent = phase === 'moving' ? '#24c8e8' : '#e69b28'
    g.strokeStyle = accent
    g.lineWidth = 3
    g.strokeRect(4, 4, 248, 98)

    // Left directional arrow box
    g.fillStyle = '#091521'
    g.fillRect(14, 14, 62, 78)
    g.strokeStyle = 'rgba(130, 180, 205, 0.35)'
    g.lineWidth = 1.5
    g.strokeRect(14, 14, 62, 78)

    // Directional chevron (↓ for descent, ↑ for ascent; steady diamond on arrival)
    g.fillStyle = accent
    g.beginPath()
    if (phase === 'arrived') {
      g.moveTo(45, 32)
      g.lineTo(62, 53)
      g.lineTo(45, 74)
      g.lineTo(28, 53)
    } else if (dir < 0) {
      // Down arrow ↓
      g.moveTo(45, 77)
      g.lineTo(64, 52)
      g.lineTo(52, 52)
      g.lineTo(52, 29)
      g.lineTo(38, 29)
      g.lineTo(38, 52)
      g.lineTo(26, 52)
    } else {
      // Up arrow ↑
      g.moveTo(45, 29)
      g.lineTo(64, 54)
      g.lineTo(52, 54)
      g.lineTo(52, 77)
      g.lineTo(38, 77)
      g.lineTo(38, 54)
      g.lineTo(26, 54)
    }
    g.closePath()
    g.fill()

    // Large floor code (L1 / B1)
    g.fillStyle = '#d6f2ff'
    g.font = '700 50px "Inter", sans-serif'
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillText(floorCode, 92, 46)

    // Subtitle label
    const sub = floorCode === 'B1' ? 'SERVER CORE' : floorCode === 'L2' ? 'OBSERVATORY' : 'MAIN LAB'
    g.fillStyle = accent
    g.font = '700 13px "Inter", sans-serif'
    g.fillText(sub, 94, 83)

    glbTex.needsUpdate = true
    fallbackTex.needsUpdate = true
  }

  draw('L1', -1, 'closing')

  return {
    canvas,
    glbTex,
    fallbackTex,
    draw,
    dispose: () => {
      glbTex.dispose()
      fallbackTex.dispose()
    },
  }
}

/** Floor code shown behind the cab doors (landings.glb roots `Landing_<code>`). */
type LandingCode = 'L2' | 'L1' | 'B1'

interface LandingsRig {
  /** landings.glb scene, mounted once inside the cab group (cab-local frame, CONNECTED_ENVIRONMENTS.md) */
  scene: THREE.Group
  roots: Partial<Record<LandingCode, THREE.Object3D>>
  /** Light_Landing_<code> anchor (cab-local) + its colour; the cab's portal light moves there, so the light set never changes */
  lights: Partial<Record<LandingCode, { pos: THREE.Vector3; color: THREE.Color }>>
  dispose: () => void
}

/**
 * Load public/models/landings.glb (astra, CONNECTED_ENVIRONMENTS.md): three overlapping cab-local halls, one per floor.
 * Names are looked up inside this file's scene only (observatory.glb has its own `Landing_L2`). COL_* boxes are never drawn.
 */
async function loadLandings(): Promise<LandingsRig | null> {
  const head = await fetch('/models/landings.glb', { method: 'HEAD' })
  const ct = head.headers.get('content-type') || ''
  if (!head.ok || ct.includes('text/html')) return null
  const gltf = await new GLTFLoader().loadAsync('/models/landings.glb')
  const scene = gltf.scene
  scene.name = 'pw-landings'
  const roots: LandingsRig['roots'] = {}
  const lights: LandingsRig['lights'] = {}
  const geos = new Set<THREE.BufferGeometry>()
  const mats = new Set<THREE.Material>()
  const textures = new Set<THREE.Texture>()
  scene.traverse((o) => {
    if (/^COL_/.test(o.name)) {
      o.visible = false
      return
    }
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh) return
    geos.add(mesh.geometry)
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      mats.add(m)
      const std = m as THREE.MeshStandardMaterial
      if (std.isMeshStandardMaterial) {
        std.envMapIntensity = 0.35
        if (std.map) textures.add(std.map)
      }
    }
  })
  scene.updateMatrixWorld(true)
  for (const code of ['L2', 'L1', 'B1'] as const) {
    const root = scene.getObjectByName(`Landing_${code}`)
    if (!root) continue
    root.visible = false
    roots[code] = root
    const anchor = scene.getObjectByName(`Light_Landing_${code}`)
    if (anchor) {
      const c = (anchor.userData as { color?: string }).color
      lights[code] = { pos: anchor.getWorldPosition(new THREE.Vector3()), color: new THREE.Color(c ?? '#ffd2a0') }
    }
  }
  if (!roots.L2 && !roots.L1 && !roots.B1) return null
  return {
    scene,
    roots,
    lights,
    dispose: () => {
      geos.forEach((g) => g.dispose())
      mats.forEach((m) => m.dispose())
      textures.forEach((t) => t.dispose())
    },
  }
}

interface ElevatorGlbRig {
  scene: THREE.Group
  mixer: THREE.AnimationMixer
  closeAction: THREE.AnimationAction | null
  openAction: THREE.AnimationAction | null
  closeDur: number
  openDur: number
  shaftNear: THREE.Object3D | null
  shaftFar: THREE.Object3D | null
  statusMat: THREE.MeshStandardMaterial | null
  screenMat: THREE.MeshBasicMaterial
  cabinLightPos: [number, number, number]
  thresholdLightPos: [number, number, number]
  dispose: () => void
}

export const ElevatorCab: React.FC<{
  rideRef: React.MutableRefObject<RideState | null>
  reducedMotion: boolean
}> = ({ rideRef, reducedMotion }) => {
  const [glbRig, setGlbRig] = useState<ElevatorGlbRig | null>(null)
  const [landings, setLandings] = useState<LandingsRig | null>(null)
  const shownLandingRef = useRef<LandingCode | null>(null)
  const backdropRef = useRef<THREE.Group>(null)
  const activeClipRef = useRef<'close' | 'open' | null>(null)

  const doorL = useRef<THREE.Mesh>(null)
  const doorR = useRef<THREE.Mesh>(null)
  const bands = useRef<THREE.Group>(null)
  const cabinLight = useRef<THREE.PointLight>(null)
  const lightsRef = useRef<THREE.Group>(null)
  const cabRef = useRef<THREE.Group>(null)
  const thresholdLight = useRef<THREE.PointLight>(null)
  const shaftLight = useRef<THREE.PointLight>(null)
  const portalLight = useRef<THREE.PointLight>(null)
  const portalMatRef = useRef<THREE.MeshBasicMaterial>(null)

  const screenRig = useMemo(() => createFloorScreenRig(), [])
  useEffect(() => () => screenRig.dispose(), [screenRig])

  // Load authored public/models/elevator.glb asynchronously (graceful procedural fallback until ready or if missing)
  useEffect(() => {
    let alive = true
    let created: ElevatorGlbRig | null = null

    const load = async () => {
      await whenLabReached() // deferred: the cab is only used inside the lab
      if (!alive) return
      try {
        const head = await fetch('/models/elevator.glb', { method: 'HEAD' })
        const ct = head.headers.get('content-type') || ''
        if (!head.ok || ct.includes('text/html')) return
        const gltf = await new GLTFLoader().loadAsync('/models/elevator.glb')
        if (!alive) return

        const root = gltf.scene
        // Hide standalone landing door modules parked at x = 5 m and 9 m in the GLB
        const outMain = root.getObjectByName('DoorOutside_Main')
        if (outMain) outMain.visible = false
        const outBase = root.getObjectByName('DoorOutside_Basement')
        if (outBase) outBase.visible = false

        const disposables: THREE.Material[] = []

        // Calibrate PBR materials so surfaces read cleanly without bloom washout
        root.traverse((o) => {
          const mesh = o as THREE.Mesh
          if (!mesh.isMesh || !mesh.material) return
          const tuneMat = (m: THREE.Material) => {
            const std = m as THREE.MeshStandardMaterial
            if (!std.isMeshStandardMaterial) return
            std.envMapIntensity = 0.35
            if (std.emissiveIntensity > 0.9) {
              std.emissiveIntensity *= 0.4
            }
          }
          if (Array.isArray(mesh.material)) mesh.material.forEach(tuneMat)
          else tuneMat(mesh.material)
        })

        // Clone Light_Status material before runtime color updates so jamb lights keep their own amber
        let statusMat: THREE.MeshStandardMaterial | null = null
        const statusObj = root.getObjectByName('Light_Status') as THREE.Mesh | undefined
        if (statusObj?.isMesh && statusObj.material) {
          const baseMat = Array.isArray(statusObj.material) ? statusObj.material[0] : statusObj.material
          if ((baseMat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            statusMat = (baseMat as THREE.MeshStandardMaterial).clone()
            statusObj.material = statusMat
            disposables.push(statusMat)
          }
        }

        // Bind live OLED canvas (flipY = false, SRGBColorSpace, toneMapped = true) onto Screen_Floor
        const screenMat = new THREE.MeshBasicMaterial({
          map: screenRig.glbTex,
          toneMapped: true,
        })
        disposables.push(screenMat)
        const screenObj = root.getObjectByName('Screen_Floor') as THREE.Mesh | undefined
        if (screenObj?.isMesh) {
          screenObj.material = screenMat
        }

        // Read authored point light anchors
        const pTmp = new THREE.Vector3()
        root.updateMatrixWorld(true)
        const readAnchor = (name: string, fallback: [number, number, number]): [number, number, number] => {
          const n = root.getObjectByName(name)
          if (!n) return fallback
          n.getWorldPosition(pTmp)
          return [pTmp.x, pTmp.y, pTmp.z]
        }
        const cabinLightPos = readAnchor('Light_Cabin', [0, 2.43, 0.15])
        const thresholdLightPos = readAnchor('Light_Threshold', [0, 2.22, -1.05])

        // Filter DoorsClose and DoorsOpen tracks strictly to DoorCab_L / DoorCab_R
        const elevatorRoot = root.getObjectByName('Elevator') ?? root
        const mixer = new THREE.AnimationMixer(elevatorRoot)
        const filterCabClip = (name: string): THREE.AnimationClip | null => {
          const src = gltf.animations.find((c) => c.name === name)
          if (!src) return null
          const tracks = src.tracks.filter((tr) => tr.name.startsWith('DoorCab_'))
          if (tracks.length === 0) return null
          return new THREE.AnimationClip(`${name}_Cab`, src.duration, tracks)
        }
        const closeClip = filterCabClip('DoorsClose')
        const openClip = filterCabClip('DoorsOpen')
        const prepAction = (clip: THREE.AnimationClip | null) => {
          if (!clip) return null
          const act = mixer.clipAction(clip)
          act.setLoop(THREE.LoopOnce, 1)
          act.clampWhenFinished = true
          return act
        }
        const closeAction = prepAction(closeClip)
        const openAction = prepAction(openClip)

        const shaftNear = root.getObjectByName('ShaftLoopNear') ?? null
        const shaftFar = root.getObjectByName('ShaftLoopFar') ?? null

        created = {
          scene: root,
          mixer,
          closeAction,
          openAction,
          closeDur: closeClip?.duration ?? 1.2,
          openDur: openClip?.duration ?? 1.2,
          shaftNear,
          shaftFar,
          statusMat,
          screenMat,
          cabinLightPos,
          thresholdLightPos,
          dispose: () => {
            mixer.stopAllAction()
            disposables.forEach((m) => m.dispose())
          },
        }
        setGlbRig(created)
      } catch {
        // Keep procedural fallback cab
      }
    }

    void load()
    return () => {
      alive = false
      created?.dispose()
    }
  }, [screenRig])

  // Load public/models/landings.glb: the real hall behind the doors on each floor (falls back to the plain backdrop)
  useEffect(() => {
    let alive = true
    let created: LandingsRig | null = null
    void (async () => {
      await whenLabReached()
      if (!alive) return
      try {
        created = await loadLandings()
        if (!alive) {
          created?.dispose()
          created = null
          return
        }
        if (created) setLandings(created)
      } catch {
        // keep the plain backdrop
      }
    })()
    return () => {
      alive = false
      created?.dispose()
    }
  }, [])

  // Procedural fallback resources (only rendered if elevator.glb hasn't loaded yet or fails)
  const fallback = useMemo(() => {
    const mats = {
      wall: new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.44, metalness: 0.55 }),
      floor: new THREE.MeshStandardMaterial({ color: 0x151a26, roughness: 0.36, metalness: 0.35 }),
      door: new THREE.MeshStandardMaterial({ color: 0x627082, roughness: 0.38, metalness: 0.65 }),
      glass: new THREE.MeshStandardMaterial({ color: 0x143346, roughness: 0.15, transparent: true, opacity: 0.25, metalness: 0.2 }),
      cyan: new THREE.MeshBasicMaterial({ color: 0x24c8e8 }),
      amber: new THREE.MeshBasicMaterial({ color: 0xe69b28 }),
      lamp: new THREE.MeshBasicMaterial({ color: 0xdff2ff }),
      band: new THREE.MeshBasicMaterial({ color: 0x38d8ff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }),
      bandAmber: new THREE.MeshBasicMaterial({ color: 0xffa020, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false }),
      ind: new THREE.MeshBasicMaterial({ map: screenRig.fallbackTex, toneMapped: true }),
    }
    const geo = { box: new THREE.BoxGeometry(1, 1, 1), plane: new THREE.PlaneGeometry(1, 1) }
    const bandData = Array.from({ length: 24 }, (_, i) => ({
      y: ((i * 7.31) % 16) - 8,
      x: ((i * 3.17) % 3.8) - 1.9,
      z: 2.15 + ((i * 1.9) % 2.4),
      w: 0.8 + ((i * 0.37) % 1.8),
      sp: 0.7 + ((i * 0.23) % 0.7),
      amber: i % 5 === 0,
    }))
    return { mats, geo, bandData }
  }, [screenRig])

  useEffect(
    () => () => {
      Object.values(fallback.mats).forEach((m) => m.dispose())
      Object.values(fallback.geo).forEach((g) => g.dispose())
    },
    [fallback],
  )

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const r = rideRef.current
    const active = r !== null
    // a light that is merely dark still costs every lit pixel on every floor; only count these while the camera is in the cab
    // (same rule as the floors' light sets in StationOpening, so the shader prewarm covers it)
    const inCab = state.camera.position.y < -300
    if (lightsRef.current) lightsRef.current.visible = inCab
    // the cab is its own little scene 400 m down; draw it only while the camera is in it
    if (cabRef.current) cabRef.current.visible = inCab

    if (cabinLight.current) cabinLight.current.intensity = active ? 5 : 0
    if (thresholdLight.current) thresholdLight.current.intensity = active ? 1.6 : 0
    if (shaftLight.current) shaftLight.current.intensity = active ? 4 : 0

    // Which hall is behind the doors: the origin floor while choosing and until the doors are shut, then the destination
    // (switched while the doors are closed, CONNECTED_ENVIRONMENTS.md). Only one root is ever visible.
    if (landings) {
      let want: LandingCode | null = null
      if (r) {
        const doorsShut = r.phase === 'ride' && r.vt >= RIDE_T.closeEnd
        want = (doorsShut ? r.toLabel : r.fromLabel) as LandingCode
      }
      if (want !== shownLandingRef.current) {
        for (const [code, root] of Object.entries(landings.roots)) root.visible = code === want
        shownLandingRef.current = want
        const lt = want ? landings.lights[want] : undefined
        if (lt && portalLight.current) {
          portalLight.current.position.copy(lt.pos)
          portalLight.current.color.copy(lt.color)
        }
      }
      // the old reveal backdrop + floor plane would occlude the hall and its flush threshold
      if (backdropRef.current) backdropRef.current.visible = !(want && landings.roots[want])
    }

    if (!r) {
      if (portalLight.current) portalLight.current.intensity = 0
      if (portalMatRef.current) portalMatRef.current.opacity = 0
      activeClipRef.current = null
      return
    }

    const t = r.vt
    const idle = r.phase !== 'ride'

    // 1. Floor OLED indicator (Screen_Floor): origin, each floor passed during the travel, arrival diamond on the settle
    const { travelFrac, speedNorm } = rideTravelProgress(idle ? 0 : t)
    const phase: 'closing' | 'moving' | 'arrived' = idle
      ? 'arrived'
      : t < RIDE_T.departStart ? 'closing' : t < RIDE_T.arrive ? 'moving' : 'arrived'
    const path = r.path && r.path.length > 1 ? r.path : [r.fromLabel, r.toLabel]
    const label = idle ? r.fromLabel : path[Math.min(path.length - 1, Math.round(travelFrac * (path.length - 1)))]
    screenRig.draw(label, r.dir, phase)

    // 2. DoorsOpen / DoorsClose progress (0 = closed, 1 = open)
    let doorOpenAmt = 0
    if (t < RIDE_T.closeEnd) {
      const u = Math.min(1, Math.max(0, t / RIDE_T.closeEnd))
      doorOpenAmt = 1 - u
      if (glbRig?.closeAction) {
        if (activeClipRef.current !== 'close') {
          glbRig.openAction?.stop()
          glbRig.closeAction.reset().play()
          glbRig.closeAction.paused = true
          activeClipRef.current = 'close'
        }
        glbRig.closeAction.time = u * glbRig.closeDur
        glbRig.mixer.update(0)
      }
    } else if (t < RIDE_T.openStart) {
      doorOpenAmt = 0
      if (glbRig?.closeAction) {
        if (activeClipRef.current !== 'close') {
          glbRig.openAction?.stop()
          glbRig.closeAction.reset().play()
          glbRig.closeAction.paused = true
          activeClipRef.current = 'close'
        }
        glbRig.closeAction.time = glbRig.closeDur
        glbRig.mixer.update(0)
      }
    } else {
      const u = Math.min(1, Math.max(0, (t - RIDE_T.openStart) / (RIDE_T.openEnd - RIDE_T.openStart)))
      doorOpenAmt = u
      if (glbRig?.openAction) {
        if (activeClipRef.current !== 'open') {
          glbRig.closeAction?.stop()
          glbRig.openAction.reset().play()
          glbRig.openAction.paused = true
          activeClipRef.current = 'open'
        }
        glbRig.openAction.time = u * glbRig.openDur
        glbRig.mixer.update(0)
      }
    }

    // 3. Shaft scrolling (positive modulo 8 m; +Y on descent dir=-1, -Y on ascent dir=+1; held still on reducedMotion)
    // 10 m per floor travelled: ~5.9 m/s top speed for one floor, like a fast office lift
    const totalVerticalSpan = 10.0 * Math.max(1, path.length - 1)
    const signedTravel = -r.dir * totalVerticalSpan * travelFrac
    if (glbRig) {
      if (glbRig.shaftNear) {
        glbRig.shaftNear.position.y = reducedMotion ? 0 : posMod(signedTravel, 8.0)
      }
      if (glbRig.shaftFar) {
        glbRig.shaftFar.position.y = reducedMotion ? 0 : posMod(signedTravel * 0.56, 8.0)
      }
      // Status header strip color: amber during interlock/arrival, telemetry cyan while riding
      if (glbRig.statusMat) {
        if (phase === 'moving') {
          glbRig.statusMat.color.setHex(0x16a8d0)
          glbRig.statusMat.emissive.setHex(0x1cc8f0)
          glbRig.statusMat.emissiveIntensity = 1.15
        } else {
          glbRig.statusMat.color.setHex(0xd86214)
          glbRig.statusMat.emissive.setHex(0xf07818)
          glbRig.statusMat.emissiveIntensity = 1.05
        }
      }
    } else {
      // Procedural fallback doors & light bands
      if (doorL.current) doorL.current.position.x = -0.42 - doorOpenAmt * 0.82
      if (doorR.current) doorR.current.position.x = 0.42 + doorOpenAmt * 0.82
      if (bands.current && !reducedMotion && speedNorm > 0.001) {
        bands.current.children.forEach((c, i) => {
          const b = fallback.bandData[i]
          c.position.y -= r.dir * (4 + 22 * speedNorm) * b.sp * dt
          if (c.position.y < -8) c.position.y += 16
          if (c.position.y > 8) c.position.y -= 16
        })
      }
    }

    // 4. Destination vestibule illumination behind the opening front door
    const reveal = idle ? doorOpenAmt : t >= RIDE_T.openStart ? doorOpenAmt : 0
    const hall = landings && shownLandingRef.current ? landings.lights[shownLandingRef.current] : undefined
    if (portalLight.current) {
      if (hall) {
        // the hall's own lamp (Light_Landing_<floor>), on while the doors are open
        portalLight.current.intensity = reveal * HALL_LIGHT_INTENSITY
      } else {
        portalLight.current.color.setHex(r.destFloor === 'basement' ? 0x28c8f5 : 0xffd2a0)
        portalLight.current.intensity = reveal * 3.2
      }
    }
    if (portalMatRef.current) {
      portalMatRef.current.color.setHex(r.destFloor === 'basement' ? 0x06151f : 0x121821)
      portalMatRef.current.opacity = reveal > 0.01 ? 0.96 : 0
    }
  })

  const cabinPos = glbRig?.cabinLightPos ?? [0, 2.43, 0.15]
  const thresholdPos = glbRig?.thresholdLightPos ?? [0, 2.22, -1.05]

  return (
    <group ref={cabRef} position={ELEVATOR_ORIGIN} name="elevator-cab">
      {/* Cab PBR lights (only active during a ride) */}
      <group ref={lightsRef} name="pw-elevator-lights" visible={false}>
      <pointLight ref={cabinLight} color={0xfff0dc} intensity={0} distance={9} decay={1.7} position={cabinPos} />
      <pointLight ref={thresholdLight} color={0xcfe6ff} intensity={0} distance={7} decay={1.7} position={thresholdPos} />
      <pointLight ref={shaftLight} color={0x38d8ff} intensity={0} distance={10} decay={1.5} position={[0, 2.15, 3.15]} />
      <pointLight ref={portalLight} color={0x28c8f5} intensity={0} distance={9} decay={1.6} position={[0, 1.8, -2.5]} />
      </group>

      {/* Fallback vestibule backdrop beyond the doorway (only while landings.glb is missing) so open doors never show a black void */}
      <group ref={backdropRef} name="elevator-backdrop">
        <mesh position={[0, 1.4, -3.4]}>
          <planeGeometry args={[5.2, 3.6]} />
          <meshBasicMaterial ref={portalMatRef} color={0x0b2c40} transparent opacity={0} />
        </mesh>
        <mesh position={[0, 0.01, -2.4]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3.6, 2.2]} />
          <meshStandardMaterial color={0x141b24} roughness={0.35} metalness={0.35} />
        </mesh>
      </group>
      {/* the real hall on each floor (landings.glb, cab-local, exactly one root visible) */}
      {landings && <primitive object={landings.scene} />}

      {glbRig ? (
        <primitive object={glbRig.scene} />
      ) : (
        /* Graceful procedural fallback while public/models/elevator.glb loads or if missing */
        <group name="elevator-fallback">
          <mesh geometry={fallback.geo.box} material={fallback.mats.floor} position={[0, -0.05, 0]} scale={[2.6, 0.1, 2.7]} />
          <mesh geometry={fallback.geo.box} material={fallback.mats.wall} position={[0, 2.75, 0]} scale={[2.6, 0.1, 2.7]} />
          <mesh geometry={fallback.geo.box} material={fallback.mats.wall} position={[-1.3, 1.35, 0]} scale={[0.1, 2.7, 2.7]} />
          <mesh geometry={fallback.geo.box} material={fallback.mats.wall} position={[1.3, 1.35, 0]} scale={[0.1, 2.7, 2.7]} />
          <mesh geometry={fallback.geo.plane} material={fallback.mats.glass} position={[0, 1.55, 1.33]} scale={[2.2, 1.6, 1]} rotation={[0, Math.PI, 0]} />
          <mesh geometry={fallback.geo.box} material={fallback.mats.wall} position={[0, 2.55, -1.3]} scale={[2.6, 0.45, 0.2]} />
          <mesh geometry={fallback.geo.box} material={fallback.mats.wall} position={[-1.12, 1.3, -1.3]} scale={[0.35, 2.6, 0.2]} />
          <mesh geometry={fallback.geo.box} material={fallback.mats.wall} position={[1.12, 1.3, -1.3]} scale={[0.35, 2.6, 0.2]} />
          <mesh ref={doorL} geometry={fallback.geo.box} material={fallback.mats.door} position={[-0.42, 1.18, -1.33]} scale={[0.84, 2.34, 0.08]} />
          <mesh ref={doorR} geometry={fallback.geo.box} material={fallback.mats.door} position={[0.42, 1.18, -1.33]} scale={[0.84, 2.34, 0.08]} />
          <mesh geometry={fallback.geo.box} material={fallback.mats.lamp} position={[0, 2.68, 0]} scale={[1.4, 0.03, 1.1]} />
          <mesh geometry={fallback.geo.plane} material={fallback.mats.ind} position={[0, 2.53, -1.16]} scale={[0.66, 0.27, 1]} />
          <group ref={bands}>
            {fallback.bandData.map((b, i) => (
              <mesh
                key={i}
                geometry={fallback.geo.box}
                material={b.amber ? fallback.mats.bandAmber : fallback.mats.band}
                position={[b.x, b.y + 1.5, b.z]}
                scale={[b.w, 0.06, 0.06]}
              />
            ))}
          </group>
        </group>
      )}
    </group>
  )
}
