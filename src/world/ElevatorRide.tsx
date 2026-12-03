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
 * Storyboard (4.00 s):
 *   0.00–0.70 s: DoorsClose (1.20 s clip scrubbed linearly over 0.70 s), Screen_Floor shows origin (L1 ↓ / B1 ↑).
 *   0.70–3.30 s: Doors clamped closed; ShaftLoopNear & ShaftLoopFar scroll modulo 8 m with parallax (+Y on descent, -Y on ascent);
 *                Screen_Floor flips cleanly at t = 2.00 s to destination floor (B1 / L1); subtle cab micro-vibration.
 *   3.30–3.90 s: DoorsOpen (1.20 s clip scrubbed linearly over 0.60 s) revealing the illuminated destination vestibule.
 *   3.90–4.00 s: Smooth hand-off releasing the player into the destination hall.
 */
export const ELEVATOR_ORIGIN = new THREE.Vector3(0, -400, 0)
/** Cab-local eye (CamElevator) and look targets (front doorway + Screen_Floor; rear smoked glass shaft view). */
export const CAB_EYE = new THREE.Vector3(0.05, 1.65, 0.85)
export const CAB_LOOK_DOOR = new THREE.Vector3(0, 1.78, -1.3)
export const CAB_EYE_REAR = new THREE.Vector3(0, 1.65, -0.25)
export const CAB_LOOK_REAR = new THREE.Vector3(0, 1.6, 1.335)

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
  sfxCloseFired: boolean
  sfxFlipFired: boolean
  sfxOpenFired: boolean
  endFired: boolean
}

export const RIDE_T = {
  closeEnd: 0.7,
  flip: 2.0,
  settleStart: 2.9,
  openStart: 3.3,
  openEnd: 3.9,
  end: 4.0,
} as const

/** Positive modulo: always returns [0, m). */
function posMod(v: number, m: number): number {
  return ((v % m) + m) % m
}

/** Smooth displacement integral f(u) = u - sin(2πu)/(2π) with zero velocity at u=0 and u=1. */
export function rideTravelProgress(t: number): { travelFrac: number; speedNorm: number } {
  const span = RIDE_T.openStart - RIDE_T.closeEnd
  if (t <= RIDE_T.closeEnd) return { travelFrac: 0, speedNorm: 0 }
  if (t >= RIDE_T.openStart) return { travelFrac: 1, speedNorm: 0 }
  const u = (t - RIDE_T.closeEnd) / span
  const travelFrac = u - Math.sin(Math.PI * 2 * u) / (Math.PI * 2)
  const s = Math.sin(Math.PI * u)
  return { travelFrac, speedNorm: s * s }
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

    if (!r) {
      if (portalLight.current) portalLight.current.intensity = 0
      if (portalMatRef.current) portalMatRef.current.opacity = 0
      activeClipRef.current = null
      return
    }

    const t = r.vt
    const idle = r.phase !== 'ride'

    // 1. Floor OLED indicator (Screen_Floor): origin -> flip at t = 2.0 s -> arrived settle at t >= 3.1 s
    const phase: 'closing' | 'moving' | 'arrived' = idle
      ? 'arrived'
      : t < RIDE_T.closeEnd ? 'closing' : t < RIDE_T.openStart - 0.15 ? 'moving' : 'arrived'
    const label = t < RIDE_T.flip ? r.fromLabel : r.toLabel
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
    const { travelFrac, speedNorm } = rideTravelProgress(t)
    const totalVerticalSpan = 24.0 // 3 full 8 m shaft cycles across the ride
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
    if (portalLight.current) {
      portalLight.current.color.setHex(r.destFloor === 'basement' ? 0x28c8f5 : 0xffd2a0)
      portalLight.current.intensity = reveal * 3.2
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

      {/* Subtle destination vestibule backdrop beyond the doorway so open doors never show a black void */}
      <mesh position={[0, 1.4, -3.4]}>
        <planeGeometry args={[5.2, 3.6]} />
        <meshBasicMaterial ref={portalMatRef} color={0x0b2c40} transparent opacity={0} />
      </mesh>
      <mesh position={[0, 0.01, -2.4]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.6, 2.2]} />
        <meshStandardMaterial color={0x141b24} roughness={0.35} metalness={0.35} />
      </mesh>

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
