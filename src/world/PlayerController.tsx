import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ChapterId, Floor, Screen, StationId, ViewMode } from '@/types/portfolio'
import { useAppStore } from '@/state'
import {
  getEyeHeightForY,
  getFloorForPose,
  LAB_ENTRY_SPAWN,
  LAB_PLAYER_SCALE,
  PLAYER_EYE_HEIGHT,
  resolvePlayerHorizontal,
  resolveTeleportPose,
  ROOF_Y,
  ROOFTOP_RETURN_POSE,
  ROOFTOP_SPAWN,
  type PlayerPose,
  type StationAnchor,
  type WorldLayout,
} from './layout'
import type { MobileInputState } from './MobileControls'
import { createPlayerModelResources, SKIN_PX, wrapAnglePi } from './playerModel'

export interface TeleportDetail {
  target: StationId | ChapterId
}

export type CameraPerspective = 'first' | 'behind' | 'front'

export const WORLD_TELEPORT_EVENT = 'pw:world-teleport'
export const WORLD_CAMERA_MODE_EVENT = 'pw:camera-mode'

const TITLE_FOV = 62
const PLAY_BASE_FOV = 64
const PLAY_SPRINT_FOV = 70.4 // +10% sprint FOV
const FLY_IN_DURATION = 5.0
const FLY_OUT_DURATION = 3.8
const FOCUS_EASE_DURATION = 0.8
const AUTO_FOCUS_IDLE_SEC = 0.6
const MAX_BODY_YAW_LAG = (50 * Math.PI) / 180
const INTERACT_SWING_DURATION = 0.28

function cubicEaseInOut(k: number): number {
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
}

interface PlayerControllerProps {
  layout: WorldLayout
  screen: Screen
  skipNonce: number
  reducedMotion: boolean
  viewMode: ViewMode
  paused: boolean
  poseRef: React.MutableRefObject<PlayerPose>
  camZRef: React.MutableRefObject<number>
  rainStretchRef: React.MutableRefObject<number>
  mobileInputRef: React.MutableRefObject<MobileInputState>
  raycastWorldRef: React.RefObject<THREE.Group | null>
  focusedStationRef: React.MutableRefObject<StationId | null>
  nearStationRef: React.MutableRefObject<StationId | null>
  onFocusChange: (id: StationId | null) => void
  onNearChange: (id: StationId | null) => void
  onInteractStation: (id: StationId) => void
  onFloorChange: (floor: Floor) => void
  onAirlockFlash?: () => void
  onTransitionEnd?: (to: 'play' | 'title') => void
  onPerspectiveChange?: (mode: CameraPerspective) => void
}

function findStationId(obj: THREE.Object3D | null): StationId | 'rooftop-door' | null {
  let cur: THREE.Object3D | null = obj
  while (cur) {
    if (cur.userData?.rooftopDoor) return 'rooftop-door'
    const id = cur.userData?.stationId as StationId | undefined
    if (id) return id
    cur = cur.parent
  }
  return null
}

function isOpaqueBlocker(obj: THREE.Object3D): boolean {
  const mesh = obj as THREE.Mesh
  if (!mesh.isMesh || !mesh.material) return false
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
  return mats.some((m) => !m.transparent || m.opacity > 0.85)
}

export const PlayerController: React.FC<PlayerControllerProps> = ({
  layout,
  screen,
  skipNonce,
  reducedMotion,
  viewMode,
  paused,
  poseRef,
  camZRef,
  rainStretchRef,
  mobileInputRef,
  raycastWorldRef,
  focusedStationRef,
  nearStationRef,
  onFocusChange,
  onNearChange,
  onInteractStation,
  onFloorChange,
  onAirlockFlash,
  onTransitionEnd,
  onPerspectiveChange,
}) => {
  const { camera, gl } = useThree()

  const [frontSubMode, setFrontSubMode] = useState<boolean>(false)

  const rawViewStr = viewMode as string
  const perspective: CameraPerspective =
    rawViewStr === 'first'
      ? 'first'
      : rawViewStr === 'third-front' || rawViewStr === 'front' || frontSubMode
        ? 'front'
        : 'behind'

  const perspectiveRef = useRef<CameraPerspective>(perspective)
  perspectiveRef.current = perspective

  useEffect(() => {
    if (rawViewStr === 'first') {
      setFrontSubMode(false)
    }
  }, [rawViewStr])

  useEffect(() => {
    onPerspectiveChange?.(perspective)
  }, [onPerspectiveChange, perspective])

  const model = useMemo(() => createPlayerModelResources(), [])
  useEffect(() => () => model.dispose(), [model])

  const velYRef = useRef<number>(0)
  const groundedRef = useRef<boolean>(true)
  const floorRef = useRef<Floor>('rooftop')
  const bodyYawRef = useRef<number>(ROOFTOP_SPAWN.yaw)
  const limbPhaseRef = useRef<number>(0)
  const moveDirXRef = useRef<number>(0)
  const moveDirZRef = useRef<number>(0)
  const limbAmpRef = useRef<number>(0)
  const stepDistAccumRef = useRef<number>(0)
  const swingTimerRef = useRef<number>(0)

  // v3.2 Auto-Focus Camera State (matches walk() / focusOn() / unfocus() in neon-noir-mockup.html)
  const idleTimeRef = useRef<number>(0)
  const lastUnfocusedRef = useRef<StationId | null>(null)
  const activeFocusRef = useRef<StationAnchor | null>(null)
  const currentLookRef = useRef<THREE.Vector3>(new THREE.Vector3(0, ROOF_Y + 2.4, 2.8))
  const focusAnimRef = useRef<{
    fromEye: THREE.Vector3
    fromLook: THREE.Vector3
    toEye: THREE.Vector3
    toLook: THREE.Vector3
    elapsed: number
    duration: number
    returningToFree: boolean
  } | null>(null)

  // Title Parallax & Fly-In / Fly-Out Curve State
  const mouseTargetRef = useRef<{ mx: number; my: number; tx: number; ty: number }>({
    mx: 0,
    my: 0,
    tx: 0,
    ty: 0,
  })
  const transitionRef = useRef<{
    kind: 'entering' | 'leaving' | null
    elapsed: number
    duration: number
    doneFired: boolean
    posCurve: THREE.CatmullRomCurve3 | null
    lookCurve: THREE.CatmullRomCurve3 | null
  }>({
    kind: null,
    elapsed: 0,
    duration: FLY_IN_DURATION,
    doneFired: false,
    posCurve: null,
    lookCurve: null,
  })

  const prevScreenRef = useRef<Screen>(screen)
  const prevSkipNonceRef = useRef<number>(skipNonce)
  const keysRef = useRef<Set<string>>(new Set())

  const fpRootRef = useRef<THREE.Group | null>(null)
  const fpArmPivotRef = useRef<THREE.Group | null>(null)
  const avatarRootRef = useRef<THREE.Group | null>(null)
  const headPivotRef = useRef<THREE.Group | null>(null)
  const torsoGroupRef = useRef<THREE.Group | null>(null)
  const rightArmPivotRef = useRef<THREE.Group | null>(null)
  const leftArmPivotRef = useRef<THREE.Group | null>(null)
  const rightLegPivotRef = useRef<THREE.Group | null>(null)
  const leftLegPivotRef = useRef<THREE.Group | null>(null)

  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster())
  const camRayOriginRef = useRef<THREE.Vector3>(new THREE.Vector3())
  const camRayDirRef = useRef<THREE.Vector3>(new THREE.Vector3())
  const pointerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))
  const lerpEyeRef = useRef<THREE.Vector3>(new THREE.Vector3())
  const lerpLookRef = useRef<THREE.Vector3>(new THREE.Vector3())

  const frozen = paused || screen !== 'play'
  const frozenRef = useRef(frozen)
  frozenRef.current = frozen
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const onFocusRef = useRef(onFocusChange)
  onFocusRef.current = onFocusChange
  const onNearRef = useRef(onNearChange)
  onNearRef.current = onNearChange
  const onFloorChangeRef = useRef(onFloorChange)
  onFloorChangeRef.current = onFloorChange
  const onInteractRef = useRef(onInteractStation)
  onInteractRef.current = onInteractStation
  const onFlashRef = useRef(onAirlockFlash)
  onFlashRef.current = onAirlockFlash
  const onTransitionEndRef = useRef(onTransitionEnd)
  onTransitionEndRef.current = onTransitionEnd

  const computeFreeEyeAndLook = (p: PlayerPose): { eye: THREE.Vector3; look: THREE.Vector3 } => {
    const eh = getEyeHeightForY(p.y)
    const eye = new THREE.Vector3(p.x, p.y + eh, p.z)
    const lx = -Math.sin(p.yaw) * Math.cos(p.pitch)
    const ly = Math.sin(p.pitch)
    const lz = -Math.cos(p.yaw) * Math.cos(p.pitch)
    const look = new THREE.Vector3(eye.x + lx * 8, eye.y + ly * 8, eye.z + lz * 8)
    return { eye, look }
  }

  const clearFocusImmediate = () => {
    activeFocusRef.current = null
    focusAnimRef.current = null
    idleTimeRef.current = 0
    if (focusedStationRef.current !== null) {
      focusedStationRef.current = null
      onFocusRef.current(null)
    }
  }

  const focusOnStation = (st: StationAnchor) => {
    const startEye = camera.position.clone()
    const startLook = currentLookRef.current.clone()
    activeFocusRef.current = st
    idleTimeRef.current = 0
    poseRef.current.x = st.anchor[0]
    poseRef.current.y = st.anchor[1]
    poseRef.current.z = st.anchor[2]
    poseRef.current.yaw = st.standPose.yaw
    poseRef.current.pitch = -0.06
    bodyYawRef.current = st.standPose.yaw

    focusAnimRef.current = {
      fromEye: startEye,
      fromLook: startLook,
      toEye: new THREE.Vector3(...st.eye),
      toLook: new THREE.Vector3(...st.look),
      elapsed: 0,
      duration: reducedMotion ? 0.01 : FOCUS_EASE_DURATION,
      returningToFree: false,
    }

    try {
      if (document.pointerLockElement) {
        void Promise.resolve(document.exitPointerLock?.()).catch(() => {})
      }
    } catch {
      /* ignore */
    }

    if (focusedStationRef.current !== st.id) {
      focusedStationRef.current = st.id
      onFocusRef.current(st.id)
    }
  }

  const unfocusStation = () => {
    const cur = activeFocusRef.current
    if (!cur) return
    lastUnfocusedRef.current = cur.id
    activeFocusRef.current = null
    idleTimeRef.current = 0
    const free = computeFreeEyeAndLook(poseRef.current)
    focusAnimRef.current = {
      fromEye: camera.position.clone(),
      fromLook: currentLookRef.current.clone(),
      toEye: free.eye,
      toLook: free.look,
      elapsed: 0,
      duration: reducedMotion ? 0.01 : FOCUS_EASE_DURATION,
      returningToFree: true,
    }
    if (focusedStationRef.current !== null) {
      focusedStationRef.current = null
      onFocusRef.current(null)
    }
  }

  const applyTeleport = (next: PlayerPose, autoFocusAnchor?: StationAnchor | null) => {
    clearFocusImmediate()
    lastUnfocusedRef.current = null
    poseRef.current = { ...next }
    bodyYawRef.current = next.yaw
    velYRef.current = 0
    groundedRef.current = true
    limbAmpRef.current = 0
    const free = computeFreeEyeAndLook(next)
    camera.position.copy(free.eye)
    currentLookRef.current.copy(free.look)
    camera.lookAt(free.look)

    const nextFloor = getFloorForPose(next.x, next.y, next.z)
    if (nextFloor !== floorRef.current) {
      floorRef.current = nextFloor
      onFloorChangeRef.current(nextFloor)
    }
    if (nearStationRef.current !== null) {
      nearStationRef.current = null
      onNearRef.current(null)
    }
    if (autoFocusAnchor && autoFocusAnchor.autoFocus) {
      focusOnStation(autoFocusAnchor)
    }
  }

  const enterLabFromRooftop = () => {
    onFlashRef.current?.()
    applyTeleport(LAB_ENTRY_SPAWN)
  }

  const exitLabToRooftop = () => {
    onFlashRef.current?.()
    applyTeleport(ROOFTOP_RETURN_POSE)
  }

  const executeStationTrigger = (id: StationId | 'rooftop-door') => {
    swingTimerRef.current = INTERACT_SWING_DURATION
    if (id === 'rooftop-door') {
      enterLabFromRooftop()
      return
    }
    if (id === 'exit') {
      exitLabToRooftop()
      return
    }
    if (id === 'trapdoor') {
      onInteractRef.current('trapdoor')
      const targetPose = resolveTeleportPose(layoutRef.current, 'trapdoor', floorRef.current)
      if (targetPose) {
        onFlashRef.current?.()
        applyTeleport(targetPose)
      }
      return
    }
    const anchor = layoutRef.current.stationMap[id]
    if (anchor && anchor.autoFocus) {
      if (activeFocusRef.current?.id === id) {
        // Already focused: secondary click action matching mockup line 518!
        if (id === 'hobbies') {
          useAppStore.getState().openModal('movie')
        } else if (id === 'project-screen') {
          onInteractRef.current('project-screen')
        } else if (id === 'sign-wall') {
          useAppStore.getState().openModal('guestbook')
        } else {
          unfocusStation()
        }
      } else {
        focusOnStation(anchor)
      }
      return
    }
    onInteractRef.current(id)
  }

  const handlePrimaryInteractKeyOrTap = () => {
    if (activeFocusRef.current) {
      unfocusStation()
      return
    }
    if (floorRef.current === 'rooftop') {
      if (poseRef.current.z < 7.2 && Math.abs(poseRef.current.x) < 3.6) {
        enterLabFromRooftop()
        return
      }
    }
    const near = nearStationRef.current
    if (near) {
      executeStationTrigger(near)
    } else {
      swingTimerRef.current = INTERACT_SWING_DURATION
    }
  }

  const cycleF5Perspective = () => {
    if (activeFocusRef.current) unfocusStation()
    const store = useAppStore.getState()
    const cur = perspectiveRef.current
    if (cur === 'first') {
      setFrontSubMode(false)
      store.setViewMode('third')
    } else if (cur === 'behind') {
      setFrontSubMode(true)
      store.setViewMode('third')
    } else {
      setFrontSubMode(false)
      store.setViewMode('first')
    }
  }

  const focusOnRef = useRef(focusOnStation)
  focusOnRef.current = focusOnStation
  const unfocusRef = useRef(unfocusStation)
  unfocusRef.current = unfocusStation
  const execTriggerRef = useRef(executeStationTrigger)
  execTriggerRef.current = executeStationTrigger
  const primaryInteractRef = useRef(handlePrimaryInteractKeyOrTap)
  primaryInteractRef.current = handlePrimaryInteractKeyOrTap
  const cycleF5Ref = useRef(cycleF5Perspective)
  cycleF5Ref.current = cycleF5Perspective

  // Initialize / switch curves whenever `screen` changes
  useEffect(() => {
    const prev = prevScreenRef.current
    prevScreenRef.current = screen

    if (screen === 'entering') {
      clearFocusImmediate()
      camZRef.current = 170
      camera.position.set(0, 8, 170)
      camera.lookAt(0, 12, 120)
      const persp = camera as THREE.PerspectiveCamera
      if (persp.isPerspectiveCamera) {
        persp.fov = TITLE_FOV
        persp.updateProjectionMatrix()
      }
      transitionRef.current = {
        kind: 'entering',
        elapsed: reducedMotion ? FLY_IN_DURATION : 0,
        duration: FLY_IN_DURATION,
        doneFired: false,
        posCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 8, 170),
          new THREE.Vector3(0, 12, 96),
          new THREE.Vector3(0, 28, 44),
          new THREE.Vector3(0, 56, 26),
          new THREE.Vector3(
            ROOFTOP_SPAWN.x,
            ROOFTOP_SPAWN.y + PLAYER_EYE_HEIGHT,
            ROOFTOP_SPAWN.z,
          ),
        ]),
        lookCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 12, 120),
          new THREE.Vector3(0, 26, 12),
          new THREE.Vector3(0, 29, 12),
          new THREE.Vector3(0, 50, 4),
          new THREE.Vector3(0, ROOF_Y + 2.4, 2.8),
        ]),
      }
    } else if (screen === 'leaving') {
      clearFocusImmediate()
      // Always lift off cleanly from the Lab Tower rooftop (even if leaving from inside the Lab!)
      const p0 = new THREE.Vector3(0, ROOF_Y + PLAYER_EYE_HEIGHT + 1.5, 11.5)
      transitionRef.current = {
        kind: 'leaving',
        elapsed: reducedMotion ? FLY_OUT_DURATION : 0,
        duration: FLY_OUT_DURATION,
        doneFired: false,
        posCurve: new THREE.CatmullRomCurve3([
          p0,
          new THREE.Vector3(0, p0.y + 12, p0.z + 14),
          new THREE.Vector3(0, 40, 90),
          new THREE.Vector3(0, 16, 150),
          new THREE.Vector3(0, 8, 210),
        ]),
        lookCurve: new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, ROOF_Y + 2.0, 0),
          new THREE.Vector3(0, 50, 0),
          new THREE.Vector3(0, 34, 0),
          new THREE.Vector3(0, 16, 0),
          new THREE.Vector3(0, 13, 160),
        ]),
      }
    } else if (screen === 'play') {
      transitionRef.current.kind = null
      rainStretchRef.current = 1
      if (prev === 'entering' || prev === 'title') {
        poseRef.current = { ...ROOFTOP_SPAWN }
        bodyYawRef.current = ROOFTOP_SPAWN.yaw
        velYRef.current = 0
        groundedRef.current = true
        floorRef.current = 'rooftop'
        onFloorChangeRef.current('rooftop')
      } else {
        const curFloor = getFloorForPose(poseRef.current.x, poseRef.current.y, poseRef.current.z)
        floorRef.current = curFloor
        onFloorChangeRef.current(curFloor)
      }
    } else {
      clearFocusImmediate()
      transitionRef.current.kind = null
      rainStretchRef.current = 1
    }
  }, [camera, camZRef, poseRef, rainStretchRef, reducedMotion, screen])

  useEffect(() => {
    if (skipNonce === prevSkipNonceRef.current) return
    prevSkipNonceRef.current = skipNonce
    const tr = transitionRef.current
    if (tr.kind === 'entering' || tr.kind === 'leaving') {
      tr.elapsed = tr.duration
    }
  }, [skipNonce])

  useEffect(() => {
    if (!frozen) return
    keysRef.current.clear()
    mobileInputRef.current.strafe = 0
    mobileInputRef.current.forward = 0
    mobileInputRef.current.lookDeltaX = 0
    mobileInputRef.current.lookDeltaY = 0
    mobileInputRef.current.jumpQueued = false
    try {
      if (document.pointerLockElement) {
        void Promise.resolve(document.exitPointerLock?.()).catch(() => {})
      }
    } catch {
      /* ignore */
    }
  }, [frozen, mobileInputRef])

  useEffect(() => {
    const onTeleport = (ev: Event) => {
      const detail = (ev as CustomEvent<TeleportDetail>).detail
      if (!detail?.target) return
      const pose = resolveTeleportPose(layoutRef.current, detail.target, floorRef.current)
      const stationAnchor = layoutRef.current.stationMap[detail.target] ?? null
      if (pose) applyTeleport(pose, stationAnchor)
    }
    const onCamMode = (ev: Event) => {
      const mode = (ev as CustomEvent<CameraPerspective>).detail
      if (activeFocusRef.current) unfocusRef.current()
      const store = useAppStore.getState()
      if (mode === 'first') {
        setFrontSubMode(false)
        store.setViewMode('first')
      } else if (mode === 'behind') {
        setFrontSubMode(false)
        store.setViewMode('third')
      } else if (mode === 'front') {
        setFrontSubMode(true)
        store.setViewMode('third')
      }
    }
    const onPrimaryInteractEvent = () => {
      primaryInteractRef.current()
    }
    window.addEventListener(WORLD_TELEPORT_EVENT, onTeleport)
    window.addEventListener(WORLD_CAMERA_MODE_EVENT, onCamMode)
    window.addEventListener('pw:world-primary-interact', onPrimaryInteractEvent)
    return () => {
      window.removeEventListener(WORLD_TELEPORT_EVENT, onTeleport)
      window.removeEventListener(WORLD_CAMERA_MODE_EVENT, onCamMode)
      window.removeEventListener('pw:world-primary-interact', onPrimaryInteractEvent)
    }
  }, [])

  // Keyboard + Drag-Look / Pointer-Lock / Click-on-Station
  useEffect(() => {
    const dom = gl.domElement

    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) {
        return
      }

      if (e.code === 'F5' && !frozenRef.current) {
        e.preventDefault()
        cycleF5Ref.current()
        return
      }

      if (frozenRef.current) return

      // Esc unfocuses an active station (UIRoot checks focusClearedAt so it won't leave to title!)
      if (e.key === 'Escape' && activeFocusRef.current) {
        e.preventDefault()
        unfocusRef.current()
        return
      }

      if (e.code === 'KeyE' || e.code === 'Enter') {
        e.preventDefault()
        primaryInteractRef.current()
        return
      }

      keysRef.current.add(e.code)
    }

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code)
    }

    const onWindowBlur = () => {
      keysRef.current.clear()
    }

    let dragPointerId: number | null = null
    let lastClientX = 0
    let lastClientY = 0
    let travelPx = 0

    const onMouseMoveLocked = (e: MouseEvent) => {
      if (frozenRef.current || activeFocusRef.current) return
      if (document.pointerLockElement !== dom) return
      poseRef.current.yaw -= e.movementX * 0.0022
      poseRef.current.pitch = Math.max(
        -1.15,
        Math.min(1.15, poseRef.current.pitch - e.movementY * 0.0022),
      )
    }

    const onPointerDown = (e: PointerEvent) => {
      if (frozenRef.current) return
      if (e.button !== 0 && e.pointerType === 'mouse') return

      if (document.pointerLockElement === dom) {
        primaryInteractRef.current()
        return
      }

      dragPointerId = e.pointerId
      lastClientX = e.clientX
      lastClientY = e.clientY
      travelPx = 0
    }

    const onPointerMove = (e: PointerEvent) => {
      const rect = dom.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        mouseTargetRef.current.mx = (e.clientX - rect.left) / rect.width - 0.5
        mouseTargetRef.current.my = (e.clientY - rect.top) / rect.height - 0.5
      }

      if (frozenRef.current || activeFocusRef.current) return
      if (dragPointerId !== e.pointerId) return
      if (document.pointerLockElement === dom) return

      const dx = e.clientX - lastClientX
      const dy = e.clientY - lastClientY
      lastClientX = e.clientX
      lastClientY = e.clientY
      travelPx += Math.hypot(dx, dy)

      const sensitivity = e.pointerType === 'touch' ? 0.0046 : 0.0042
      poseRef.current.yaw -= dx * sensitivity
      poseRef.current.pitch = Math.max(
        -0.85,
        Math.min(0.75, poseRef.current.pitch - dy * sensitivity),
      )
    }

    const onPointerUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return
      dragPointerId = null
      if (frozenRef.current) return

      if (travelPx < 8 && document.pointerLockElement !== dom) {
        const rect = dom.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0 && raycastWorldRef.current) {
          pointerNdcRef.current.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          )
          const rc = raycasterRef.current
          rc.far = 36
          rc.setFromCamera(pointerNdcRef.current, camera)
          const hits = rc.intersectObjects(raycastWorldRef.current.children, true)
          for (const hit of hits) {
            const targetId = findStationId(hit.object)
            if (targetId) {
              execTriggerRef.current(targetId)
              return
            }
            if (isOpaqueBlocker(hit.object)) break
          }
        }
        if (activeFocusRef.current) {
          unfocusRef.current()
        } else {
          swingTimerRef.current = INTERACT_SWING_DURATION
        }
      }
    }

    const onPointerCancel = () => {
      dragPointerId = null
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onWindowBlur)
    document.addEventListener('mousemove', onMouseMoveLocked)
    dom.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)

    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onWindowBlur)
      document.removeEventListener('mousemove', onMouseMoveLocked)
      dom.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [camera, gl, poseRef, raycastWorldRef])

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const elapsed = clock.getElapsedTime()
    const pose = poseRef.current
    const perspCamera = camera as THREE.PerspectiveCamera
    const mt = mouseTargetRef.current
    mt.tx += (mt.mx - mt.tx) * Math.min(1, dt * 3.5)
    mt.ty += (mt.my - mt.ty) * Math.min(1, dt * 3.5)

    // ── 1. Title Screen Street Glide (`screen === 'title'`) ──
    if (screen === 'title') {
      if (!reducedMotion) {
        camZRef.current -= 12.0 * dt
      }
      const cz = camZRef.current
      camera.position.set(mt.tx * 5, 8 - mt.ty * 4, cz)
      camera.lookAt(
        mt.tx * 3,
        13 - mt.ty * 8 + (reducedMotion ? 0 : Math.sin(elapsed * 0.6) * 0.5),
        cz - 40,
      )
      rainStretchRef.current = 1
      if (perspCamera.isPerspectiveCamera && Math.abs(perspCamera.fov - TITLE_FOV) > 0.05) {
        perspCamera.fov = TITLE_FOV
        perspCamera.updateProjectionMatrix()
      }
      if (fpRootRef.current) fpRootRef.current.visible = false
      if (avatarRootRef.current) avatarRootRef.current.visible = false
      return
    }

    // ── 2. Fly-In (`entering`, ~5s) & Fly-Out (`leaving`, ~3.8s) Transitions ──
    if (screen === 'entering' || screen === 'leaving') {
      const tr = transitionRef.current
      if (fpRootRef.current) fpRootRef.current.visible = false
      if (avatarRootRef.current) avatarRootRef.current.visible = false

      if (tr.posCurve && tr.lookCurve) {
        tr.elapsed = reducedMotion ? tr.duration : Math.min(tr.duration, tr.elapsed + dt)
        const k = tr.duration > 0 ? Math.min(1, tr.elapsed / tr.duration) : 1
        const e = cubicEaseInOut(k)

        camera.position.copy(tr.posCurve.getPoint(e))
        const lk = tr.lookCurve.getPoint(e)
        currentLookRef.current.copy(lk)
        camera.lookAt(lk)
        camZRef.current = camera.position.z

        const kickFov = screen === 'entering' ? 20 : 14
        if (perspCamera.isPerspectiveCamera) {
          perspCamera.fov = TITLE_FOV + kickFov * Math.sin(Math.PI * k)
          perspCamera.updateProjectionMatrix()
        }
        rainStretchRef.current = 1 + 2.5 * Math.sin(Math.PI * k)

        if (k >= 1 && !tr.doneFired) {
          tr.doneFired = true
          rainStretchRef.current = 1
          if (perspCamera.isPerspectiveCamera) {
            perspCamera.fov = screen === 'entering' ? PLAY_BASE_FOV : TITLE_FOV
            perspCamera.updateProjectionMatrix()
          }
          if (screen === 'entering') {
            poseRef.current = { ...ROOFTOP_SPAWN }
            bodyYawRef.current = ROOFTOP_SPAWN.yaw
            floorRef.current = 'rooftop'
            onFloorChangeRef.current('rooftop')
            onTransitionEndRef.current?.('play')
          } else {
            camZRef.current = 210
            onTransitionEndRef.current?.('title')
          }
        }
      }
      return
    }

    // ── 3. Walkable Play Mode + v3.2 Auto-Focus Camera (`screen === 'play'`) ──
    const mobile = mobileInputRef.current
    const keys = keysRef.current

    let forwardInput = mobile.forward
    let strafeInput = mobile.strafe
    if (keys.has('KeyW') || keys.has('ArrowUp')) forwardInput += 1
    if (keys.has('KeyS') || keys.has('ArrowDown')) forwardInput -= 1
    if (keys.has('KeyD') || keys.has('ArrowRight')) strafeInput += 1
    if (keys.has('KeyA') || keys.has('ArrowLeft')) strafeInput -= 1

    const hasMoveInput = !paused && Math.hypot(forwardInput, strafeInput) > 0.08

    // Moving while focused flies back to free control (DESIGN.md v3.2)
    if (activeFocusRef.current && hasMoveInput) {
      unfocusStation()
    }

    // Handle active station focus OR 0.8s smooth return-to-free ease
    const anim = focusAnimRef.current
    if (activeFocusRef.current && anim) {
      anim.elapsed = Math.min(anim.duration, anim.elapsed + dt)
      const k = anim.duration > 0 ? Math.min(1, anim.elapsed / anim.duration) : 1
      const e = cubicEaseInOut(k)
      lerpEyeRef.current.lerpVectors(anim.fromEye, anim.toEye, e)
      lerpLookRef.current.lerpVectors(anim.fromLook, anim.toLook, e)
      camera.position.copy(lerpEyeRef.current)
      currentLookRef.current.copy(lerpLookRef.current)
      camera.lookAt(lerpLookRef.current)
      if (perspCamera.isPerspectiveCamera && Math.abs(perspCamera.fov - PLAY_BASE_FOV) > 0.05) {
        perspCamera.fov = PLAY_BASE_FOV
        perspCamera.updateProjectionMatrix()
      }
      if (fpRootRef.current) fpRootRef.current.visible = false
      if (avatarRootRef.current) avatarRootRef.current.visible = false
      return
    }

    if (!activeFocusRef.current && anim && anim.returningToFree) {
      anim.elapsed += dt
      if (anim.elapsed < anim.duration) {
        const k = cubicEaseInOut(anim.elapsed / anim.duration)
        const free = computeFreeEyeAndLook(pose)
        lerpEyeRef.current.lerpVectors(anim.fromEye, free.eye, k)
        lerpLookRef.current.lerpVectors(anim.fromLook, free.look, k)
        camera.position.copy(lerpEyeRef.current)
        currentLookRef.current.copy(lerpLookRef.current)
        camera.lookAt(lerpLookRef.current)
        if (fpRootRef.current) fpRootRef.current.visible = false
        if (avatarRootRef.current) avatarRootRef.current.visible = false
        return
      }
      focusAnimRef.current = null
    }

    const inLab = pose.y < 0 && pose.y >= -110.0
    const worldScale = inLab ? LAB_PLAYER_SCALE : 1.0
    let realHorizSpeed = 0
    let isSprintingNow = false

    if (!paused) {
      if (mobile.lookDeltaX !== 0 || mobile.lookDeltaY !== 0) {
        pose.yaw -= mobile.lookDeltaX
        pose.pitch = Math.max(-0.85, Math.min(0.75, pose.pitch - mobile.lookDeltaY))
        mobile.lookDeltaX = 0
        mobile.lookDeltaY = 0
      }

      if (keys.has('KeyQ')) pose.yaw += 1.9 * dt
      if (keys.has('KeyR')) pose.yaw -= 1.9 * dt

      const mag = Math.hypot(forwardInput, strafeInput)
      if (mag > 1) {
        forwardInput /= mag
        strafeInput /= mag
      }

      const sprinting = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && forwardInput > 0.1
      const baseSpeed = inLab ? 8.0 : 4.8
      const sprintSpeed = inLab ? 14.4 : 7.0
      const targetMaxSpeed = sprinting ? sprintSpeed : baseSpeed

      const fwdX = -Math.sin(pose.yaw)
      const fwdZ = -Math.cos(pose.yaw)
      const rightX = Math.cos(pose.yaw)
      const rightZ = -Math.sin(pose.yaw)

      const prevX = pose.x
      const prevZ = pose.z
      const desiredX = prevX + (fwdX * forwardInput + rightX * strafeInput) * targetMaxSpeed * dt
      const desiredZ = prevZ + (fwdZ * forwardInput + rightZ * strafeInput) * targetMaxSpeed * dt

      const jumpPressed = keys.has('Space') || mobile.jumpQueued
      mobile.jumpQueued = false
      if (jumpPressed && groundedRef.current) {
        velYRef.current = 5.8 * (inLab ? 1.4 : 1.0)
        groundedRef.current = false
      }

      const [nextX, nextZ] = resolvePlayerHorizontal(
        layout,
        prevX,
        prevZ,
        desiredX,
        desiredZ,
        pose.y,
      )
      pose.x = nextX
      pose.z = nextZ

      const movedDist = Math.hypot(nextX - prevX, nextZ - prevZ)
      realHorizSpeed = dt > 1e-4 ? movedDist / dt / worldScale : 0
      if (movedDist > 1e-5) {
        moveDirXRef.current = (nextX - prevX) / movedDist
        moveDirZRef.current = (nextZ - prevZ) / movedDist
        idleTimeRef.current = 0
      } else {
        idleTimeRef.current += dt
      }
      isSprintingNow = sprinting && realHorizSpeed > 4.6

      const groundY = layout.sampleFloorY(pose.x, pose.z, pose.y)
      if (!groundedRef.current) {
        velYRef.current -= 18.0 * (inLab ? 1.5 : 1.0) * dt
        pose.y += velYRef.current * dt
        if (pose.y <= groundY) {
          pose.y = groundY
          velYRef.current = 0
          groundedRef.current = true
        }
      } else {
        pose.y = groundY
      }

      const detectedFloor = getFloorForPose(pose.x, pose.y, pose.z)
      if (detectedFloor !== floorRef.current) {
        floorRef.current = detectedFloor
        onFloorChange(detectedFloor)
      }

      // Doorway walk-through triggers:
      // 1) Rooftop Hexagonal Door -> Enter Grand Two-Hall Lab!
      if (floorRef.current === 'rooftop' && pose.z < 3.35 && Math.abs(pose.x) < 2.0) {
        enterLabFromRooftop()
        return
      }
      // 2) Lab Front Hall Exit Door -> Flash & Return to Rooftop!
      if (floorRef.current === 'main' && pose.z > 24.85 && Math.abs(pose.x) < 3.2) {
        exitLabToRooftop()
        return
      }

      // Nearest station anchor check (`< 3.4` units) + `0.6s` idle auto-focus
      let nearestAnchor: StationAnchor | null = null
      let bestDist = Infinity
      if (floorRef.current === 'main' || floorRef.current === 'basement') {
        for (const st of layout.stations) {
          if (st.floor !== floorRef.current) continue
          const d = Math.hypot(pose.x - st.anchor[0], pose.z - st.anchor[2])
          if (d < st.radius && d < bestDist) {
            bestDist = d
            nearestAnchor = st
          }
        }
      }

      const nextNearId = nearestAnchor?.id ?? null
      if (nextNearId !== nearStationRef.current) {
        nearStationRef.current = nextNearId
        onNearChange(nextNearId)
      }

      if (!nearestAnchor || nearestAnchor.id !== lastUnfocusedRef.current) {
        lastUnfocusedRef.current = null
      }
      if (
        nearestAnchor &&
        nearestAnchor.autoFocus &&
        idleTimeRef.current >= AUTO_FOCUS_IDLE_SEC &&
        nearestAnchor.id !== lastUnfocusedRef.current
      ) {
        focusOnStation(nearestAnchor)
        return
      }

      if (groundedRef.current && movedDist > 0.001) {
        stepDistAccumRef.current += movedDist / worldScale
        if (stepDistAccumRef.current >= 1.95) {
          stepDistAccumRef.current = 0
          window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'footstep' }))
        }
      }
    }

    // ── Sprint +10% Dynamic FOV Interpolation ──
    if (perspCamera.isPerspectiveCamera) {
      const targetFov = isSprintingNow ? PLAY_SPRINT_FOV : PLAY_BASE_FOV
      if (Math.abs(perspCamera.fov - targetFov) > 0.04) {
        perspCamera.fov += (targetFov - perspCamera.fov) * Math.min(1, dt * 10)
        perspCamera.updateProjectionMatrix()
      }
    }

    // ── Java-Edition Humanoid Animation Curves ──
    const speedPerTick = realHorizSpeed / 20
    const tickFrac = dt * 20
    const targetLimbAmount = groundedRef.current ? Math.min(speedPerTick * 4, 1) : 0
    limbAmpRef.current += (targetLimbAmount - limbAmpRef.current) * (1 - Math.pow(0.6, tickFrac))
    if (limbAmpRef.current < 0.002) limbAmpRef.current = 0
    limbPhaseRef.current += speedPerTick * 4 * tickFrac
    const ageTicks = elapsed * 20

    if (swingTimerRef.current > 0) {
      swingTimerRef.current = Math.max(0, swingTimerRef.current - dt)
    }
    const swingProgress =
      swingTimerRef.current > 0 ? 1 - swingTimerRef.current / INTERACT_SWING_DURATION : 0
    const swingPulse = swingTimerRef.current > 0 ? Math.sin(swingProgress * Math.PI) : 0

    if (realHorizSpeed > 0.25) {
      let heading = Math.atan2(-moveDirXRef.current, -moveDirZRef.current)
      if (Math.cos(wrapAnglePi(heading - pose.yaw)) < 0) heading += Math.PI
      bodyYawRef.current += wrapAnglePi(heading - bodyYawRef.current) * Math.min(1, dt * 12)
    } else if (swingPulse > 0.1) {
      bodyYawRef.current += wrapAnglePi(pose.yaw - bodyYawRef.current) * Math.min(1, dt * 10)
    }
    const headDiff = wrapAnglePi(pose.yaw - bodyYawRef.current)
    if (Math.abs(headDiff) > MAX_BODY_YAW_LAG) {
      bodyYawRef.current = wrapAnglePi(pose.yaw - Math.sign(headDiff) * MAX_BODY_YAW_LAG)
    }
    const clampedHeadYaw = wrapAnglePi(pose.yaw - bodyYawRef.current)

    // ── F5 3-Mode Camera Placement (`first` -> `behind` -> `front`) ──
    const eyeHeight = getEyeHeightForY(pose.y)
    const eyeX = pose.x
    const eyeY = pose.y + eyeHeight
    const eyeZ = pose.z

    const lookX = -Math.sin(pose.yaw) * Math.cos(pose.pitch)
    const lookY = Math.sin(pose.pitch)
    const lookZ = -Math.cos(pose.yaw) * Math.cos(pose.pitch)
    const thirdDist = 4.0 * worldScale

    const raycastWallDistance = (dx: number, dy: number, dz: number, maxDist: number): number => {
      let best = maxDist
      if (raycastWorldRef.current) {
        camRayOriginRef.current.set(eyeX, eyeY, eyeZ)
        camRayDirRef.current.set(dx, dy, dz).normalize()
        const rc = raycasterRef.current
        rc.far = maxDist + 0.4
        rc.set(camRayOriginRef.current, camRayDirRef.current)
        const hits = rc.intersectObjects(raycastWorldRef.current.children, true)
        for (const h of hits) {
          if (findStationId(h.object)) continue
          if (isOpaqueBlocker(h.object)) {
            best = Math.min(best, Math.max(0.6, h.distance - 0.3))
            break
          }
        }
      }
      return best
    }

    camera.rotation.order = 'YXZ'
    if (perspective === 'first') {
      const bobScale = reducedMotion ? 0 : Math.min(1, limbAmpRef.current)
      const bobY = Math.abs(Math.cos(limbPhaseRef.current * 0.6662)) * 0.042 * worldScale * bobScale
      const bobX = Math.sin(limbPhaseRef.current * 0.6662) * 0.028 * worldScale * bobScale
      camera.position.set(
        eyeX + Math.cos(pose.yaw) * bobX,
        eyeY + bobY,
        eyeZ - Math.sin(pose.yaw) * bobX,
      )
      camera.rotation.y = pose.yaw
      camera.rotation.x = pose.pitch
      camera.rotation.z = reducedMotion
        ? 0
        : Math.sin(limbPhaseRef.current * 0.6662) * 0.004 * bobScale
      currentLookRef.current.set(eyeX + lookX * 8, eyeY + lookY * 8, eyeZ + lookZ * 8)
    } else if (perspective === 'behind') {
      const safeDist = raycastWallDistance(-lookX, -lookY, -lookZ, thirdDist)
      camera.position.set(
        eyeX - lookX * safeDist,
        eyeY - lookY * safeDist,
        eyeZ - lookZ * safeDist,
      )
      camera.rotation.y = pose.yaw
      camera.rotation.x = pose.pitch
      camera.rotation.z = 0
      currentLookRef.current.set(eyeX, eyeY, eyeZ)
    } else {
      const safeDist = raycastWallDistance(lookX, lookY, lookZ, thirdDist)
      camera.position.set(
        eyeX + lookX * safeDist,
        eyeY + lookY * safeDist,
        eyeZ + lookZ * safeDist,
      )
      currentLookRef.current.set(eyeX, eyeY - 0.1 * worldScale, eyeZ)
      camera.lookAt(currentLookRef.current)
    }
    if (pose.y >= 0) {
      camZRef.current = camera.position.z
    }

    // ── Animate 3rd-Person 64x64 Cyber-Jacket Humanoid ──
    if (avatarRootRef.current) {
      const showAvatar = perspective !== 'first'
      avatarRootRef.current.visible = showAvatar
      if (showAvatar) {
        avatarRootRef.current.position.set(pose.x, pose.y, pose.z)
        avatarRootRef.current.scale.setScalar(worldScale)
        avatarRootRef.current.rotation.y = bodyYawRef.current

        if (headPivotRef.current) {
          headPivotRef.current.rotation.y = clampedHeadYaw
          headPivotRef.current.rotation.x = pose.pitch
        }

        if (torsoGroupRef.current) {
          const targetLean = isSprintingNow ? 0.14 : 0
          torsoGroupRef.current.rotation.x +=
            (targetLean - torsoGroupRef.current.rotation.x) * Math.min(1, dt * 10)
        }

        const amp = limbAmpRef.current * (isSprintingNow ? 1.3 : 1)
        const swing = limbPhaseRef.current * 0.6662
        const legX = Math.cos(swing) * 1.4 * amp
        const armX = Math.cos(swing + Math.PI) * 2.0 * amp * 0.5 * (isSprintingNow ? 1.25 : 1)
        const idleZ = reducedMotion ? 0.04 : Math.cos(ageTicks * 0.09) * 0.05 + 0.05
        const idleX = reducedMotion ? 0 : Math.sin(ageTicks * 0.067) * 0.05
        const airPose = groundedRef.current ? 0 : 0.22

        if (leftLegPivotRef.current && rightLegPivotRef.current) {
          rightLegPivotRef.current.rotation.x = legX
          leftLegPivotRef.current.rotation.x = -legX
        }
        if (leftArmPivotRef.current) {
          leftArmPivotRef.current.rotation.x = -armX - idleX + airPose
          leftArmPivotRef.current.rotation.z = -idleZ
        }
        if (rightArmPivotRef.current) {
          rightArmPivotRef.current.rotation.x =
            armX + idleX + airPose + Math.sin(swingProgress * Math.PI) * 1.6
          rightArmPivotRef.current.rotation.y = -Math.sin(swingProgress * Math.PI) * 0.3
          rightArmPivotRef.current.rotation.z = idleZ
        }
      }
    }

    // ── Animate 1st-Person Cyber-Jacket Right Arm ──
    if (fpRootRef.current && fpArmPivotRef.current) {
      const showFp = perspective === 'first'
      fpRootRef.current.visible = showFp
      if (showFp) {
        fpRootRef.current.position.copy(camera.position)
        fpRootRef.current.quaternion.copy(camera.quaternion)

        const bobAmp = reducedMotion ? 0 : Math.min(1, limbAmpRef.current)
        const armWalkX = Math.sin(limbPhaseRef.current * 0.6662 * 0.5) * 0.028 * bobAmp
        const armWalkY = -Math.abs(Math.cos(limbPhaseRef.current * 0.6662 * 0.5)) * 0.03 * bobAmp
        const idleY = reducedMotion ? 0 : Math.sin(elapsed * 1.4) * 0.005

        fpArmPivotRef.current.position.set(
          0.44 + armWalkX - swingPulse * 0.14,
          -0.42 + armWalkY + idleY + swingPulse * 0.08,
          -0.48 - swingPulse * 0.12,
        )
        fpArmPivotRef.current.rotation.set(
          1.12 + swingPulse * 0.85,
          0.32 + swingPulse * 0.42,
          -0.24 - swingPulse * 0.24,
        )
      }
    }
  })

  return (
    <>
      <group ref={fpRootRef} renderOrder={20}>
        <group ref={fpArmPivotRef}>
          <mesh geometry={model.geos.rightArm} material={model.fpInnerMat} renderOrder={20} />
          <mesh geometry={model.geos.rightSleeve} material={model.fpOuterMat} renderOrder={21} />
        </group>
      </group>

      <group ref={avatarRootRef} visible={perspective !== 'first' && screen === 'play'}>
        <group ref={headPivotRef} position={[0, 24 * SKIN_PX, 0]}>
          <mesh position={[0, 4 * SKIN_PX, 0]} geometry={model.geos.head} material={model.innerMat} />
          <mesh position={[0, 4 * SKIN_PX, 0]} geometry={model.geos.hat} material={model.outerMat} />
        </group>

        <group ref={torsoGroupRef} position={[0, 18 * SKIN_PX, 0]}>
          <mesh geometry={model.geos.torso} material={model.innerMat} />
          <mesh geometry={model.geos.jacket} material={model.outerMat} />
        </group>

        <group ref={rightArmPivotRef} position={[6 * SKIN_PX, 22 * SKIN_PX, 0]}>
          <mesh
            position={[0, -4 * SKIN_PX, 0]}
            geometry={model.geos.rightArm}
            material={model.innerMat}
          />
          <mesh
            position={[0, -4 * SKIN_PX, 0]}
            geometry={model.geos.rightSleeve}
            material={model.outerMat}
          />
        </group>

        <group ref={leftArmPivotRef} position={[-6 * SKIN_PX, 22 * SKIN_PX, 0]}>
          <mesh
            position={[0, -4 * SKIN_PX, 0]}
            geometry={model.geos.leftArm}
            material={model.innerMat}
          />
          <mesh
            position={[0, -4 * SKIN_PX, 0]}
            geometry={model.geos.leftSleeve}
            material={model.outerMat}
          />
        </group>

        <group ref={rightLegPivotRef} position={[2 * SKIN_PX, 12 * SKIN_PX, 0]}>
          <mesh
            position={[0, -6 * SKIN_PX, 0]}
            geometry={model.geos.rightLeg}
            material={model.innerMat}
          />
          <mesh
            position={[0, -6 * SKIN_PX, 0]}
            geometry={model.geos.rightPants}
            material={model.outerMat}
          />
        </group>

        <group ref={leftLegPivotRef} position={[-2 * SKIN_PX, 12 * SKIN_PX, 0]}>
          <mesh
            position={[0, -6 * SKIN_PX, 0]}
            geometry={model.geos.leftLeg}
            material={model.innerMat}
          />
          <mesh
            position={[0, -6 * SKIN_PX, 0]}
            geometry={model.geos.leftPants}
            material={model.outerMat}
          />
        </group>
      </group>
    </>
  )
}
