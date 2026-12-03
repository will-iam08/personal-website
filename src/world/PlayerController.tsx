import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ChapterId, Floor, Screen, StationId } from '@/types/portfolio'
import { useAppStore } from '@/state'
import {
  getEyeHeightForY,
  BASEMENT_LANDING_POSE,
  getFloorForPose,
  LAB_PLAYER_SCALE,
  LAB_SCALE,
  resolvePlayerHorizontal,
  resolveTeleportPose,
  ROOF_Y,
  ROOFTOP_RETURN_POSE,
  ROOFTOP_SPAWN,
  type PlayerPose,
  type StationAnchor,
  type WorldLayout,
} from './layout'
import {
  CAB_EYE,
  CAB_LOOK_DOOR,
  ELEV_CODE,
  ELEV_LEVEL,
  type ElevFloor,
  ELEVATOR_ORIGIN,
  RIDE_T,
  rideEyeOffset,
  ridePath,
  type RideState,
} from './ElevatorRide'
import { isL2Pos, L2, scopeState } from './l2'
import type { MobileInputState } from './MobileControls'
import { LOOK, LOOK_UI_EVENT, type LookUiState, rayHitsShuttle, shuttleTarget } from './interact'
import { QA_HOOKS } from '@/state/qa'

export interface TeleportDetail {
  target: StationId | ChapterId
}

export const WORLD_TELEPORT_EVENT = 'pw:world-teleport'

const PLAY_BASE_FOV = 64
const PLAY_SPRINT_FOV = 70.4 // +10% sprint FOV
const FLY_IN_DURATION = 5.0
const FOCUS_EASE_DURATION = 0.8
const AUTO_FOCUS_IDLE_SEC = 0.6
const INTERACT_SWING_DURATION = 0.28
const FRONT_LOOK_PITCH = Math.atan2(
  CAB_LOOK_DOOR.y - CAB_EYE.y,
  Math.hypot(CAB_LOOK_DOOR.x - CAB_EYE.x, CAB_LOOK_DOOR.z - CAB_EYE.z),
)
/** the Esc that released pointer lock may reach the page a moment later (browser-dependent): swallow it for this long */
const LOCK_ESC_GRACE_MS = 350
const CENTER_NDC = new THREE.Vector2(0, 0)

function cubicEaseInOut(k: number): number {
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
}

interface PlayerControllerProps {
  layout: WorldLayout
  screen: Screen
  skipNonce: number
  reducedMotion: boolean
  paused: boolean
  poseRef: React.MutableRefObject<PlayerPose>
  camZRef: React.MutableRefObject<number>
  rainStretchRef: React.MutableRefObject<number>
  mobileInputRef: React.MutableRefObject<MobileInputState>
  raycastWorldRef: React.RefObject<THREE.Group | null>
  focusedStationRef: React.MutableRefObject<StationId | null>
  nearStationRef: React.MutableRefObject<StationId | null>
  rideRef: React.MutableRefObject<RideState | null>
  rideFadeRef?: React.RefObject<HTMLDivElement | null>
  onFocusChange: (id: StationId | null) => void
  onNearChange: (id: StationId | null) => void
  onInteractStation: (id: StationId) => void
  onFloorChange: (floor: Floor) => void
  onAirlockFlash?: () => void
  onTransitionEnd?: (to: 'play' | 'title') => void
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
  paused,
  poseRef,
  camZRef,
  rainStretchRef,
  mobileInputRef,
  raycastWorldRef,
  focusedStationRef,
  nearStationRef,
  rideRef,
  rideFadeRef,
  onFocusChange,
  onNearChange,
  onInteractStation,
  onFloorChange,
  onAirlockFlash,
  onTransitionEnd,
}) => {
  const { camera, gl } = useThree()

  const velYRef = useRef<number>(0)
  const groundedRef = useRef<boolean>(true)
  const floorRef = useRef<Floor>('rooftop')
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


  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster())
  const pointerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))
  const lerpEyeRef = useRef<THREE.Vector3>(new THREE.Vector3())
  const lerpLookRef = useRef<THREE.Vector3>(new THREE.Vector3())

  // Mouse look (2026-12-03): pointer lock after a click on the scene, drag-look as the fallback (touch, or before locking).
  // Mouse deltas collect here and are applied with light smoothing in useFrame, to the walking pose or, in the cab, to rideLook.
  const lookPendingRef = useRef({ yaw: 0, pitch: 0 })
  /** cab-relative look while in the elevator (yaw 0 = facing the doors) */
  const rideLookRef = useRef({ yaw: 0, pitch: FRONT_LOOK_PITCH })
  const rideEyeOffRef = useRef({ x: 0, y: 0 })
  /** the visitor had pointer lock when stepping into the cab: lock again on the floor pick (a user gesture) */
  const relockOnPickRef = useRef(false)
  const lockReleasedAtRef = useRef(-1e9)
  /** Space went down while the world was frozen (a flight / skip) and has not been released since */
  const spaceHeldOverRef = useRef(false)
  const requestLockRef = useRef<() => void>(() => {})
  /** last mouse position over the canvas (NDC) for hover; null when the pointer left or the last input was touch */
  const hoverNdcRef = useRef<THREE.Vector2 | null>(null)
  const hoverRef = useRef<'shuttle' | null>(null)
  const lookUiKeyRef = useRef('')
  const finePointerRef = useRef<boolean>(
    typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: fine)').matches,
  )

  const frozen = paused || screen !== 'play'
  const frozenRef = useRef(frozen)
  frozenRef.current = frozen
  const reducedMotionRef = useRef(reducedMotion)
  reducedMotionRef.current = reducedMotion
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
    const eh = getEyeHeightForY(p.y, layoutRef.current.hasLabModel)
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
    applyTeleport(layoutRef.current.labEntry)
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
      // v5: the visitor steps into the cab and chooses the floor on the panel (DOM overlay in World.tsx)
      if (rideRef.current) return
      clearFocusImmediate()
      onInteractRef.current('trapdoor')
      const here: ElevFloor = floorRef.current === 'basement' ? 'basement' : isL2Pos(poseRef.current.x) ? 'l2' : 'main'
      rideRef.current = {
        phase: 'select',
        enterT: 0,
        origin: { ...poseRef.current },
        originFloor: here,
        vt: 0,
        t: 0,
        dest: poseRef.current,
        destFloor: here === 'basement' ? 'basement' : 'main',
        dir: here === 'basement' ? 1 : -1,
        fromLabel: ELEV_CODE[here],
        toLabel: ELEV_CODE[here],
        sfxCloseFired: false,
        sfxFlipFired: false,
        sfxOpenFired: false,
        endFired: false,
      }
      rideLookRef.current.yaw = 0
      rideLookRef.current.pitch = FRONT_LOOK_PITCH
      lookPendingRef.current.yaw = lookPendingRef.current.pitch = 0
      // the floor panel needs the cursor; remember the lock so the pick (a click / key press) can take it back
      relockOnPickRef.current = !!document.pointerLockElement
      if (document.pointerLockElement) document.exitPointerLock()
      if (nearStationRef.current !== null) {
        nearStationRef.current = null
        onNearRef.current(null)
      }
      window.dispatchEvent(new CustomEvent('pw:elevator-panel', { detail: { open: true, current: here } }))
      window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'ramp-open' }))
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

  /** Return trip: board the parked shuttle (same as the HUD "back to station" chip and B). */
  const boardShuttle = () => {
    swingTimerRef.current = INTERACT_SWING_DURATION
    window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'click' }))
    useAppStore.getState().setScreen('leaving')
  }

  /**
   * Raycast at `ndc` (pointer position, or the screen centre under pointer lock) for something to click:
   * the parked shuttle (rooftop only), then station proxies (stopping at the first opaque blocker). Returns true if it acted.
   */
  const clickAt = (ndc: THREE.Vector2): boolean => {
    const rc = raycasterRef.current
    rc.far = 36
    rc.setFromCamera(ndc, camera)
    if (floorRef.current === 'rooftop' && rayHitsShuttle(rc.ray)) {
      boardShuttle()
      return true
    }
    if (!raycastWorldRef.current) return false
    const hits = rc.intersectObjects(raycastWorldRef.current.children, true)
    for (const hit of hits) {
      const targetId = findStationId(hit.object)
      if (targetId) {
        execTriggerRef.current(targetId)
        return true
      }
      if (isOpaqueBlocker(hit.object)) break
    }
    return false
  }

  const handlePrimaryInteractKeyOrTap = (): boolean => {
    if (rideRef.current) return true
    if (activeFocusRef.current) {
      unfocusStation()
      return true
    }
    if (floorRef.current === 'rooftop') {
      if (poseRef.current.z < 7.2 && Math.abs(poseRef.current.x) < 3.6) {
        enterLabFromRooftop()
        return true
      }
    }
    const near = nearStationRef.current
    if (near) {
      executeStationTrigger(near)
      return true
    }
    swingTimerRef.current = INTERACT_SWING_DURATION
    return false
  }

  const focusOnRef = useRef(focusOnStation)
  focusOnRef.current = focusOnStation
  const unfocusRef = useRef(unfocusStation)
  unfocusRef.current = unfocusStation
  const execTriggerRef = useRef(executeStationTrigger)
  execTriggerRef.current = executeStationTrigger
  const applyTeleportRef = useRef(applyTeleport)
  applyTeleportRef.current = applyTeleport
  const primaryInteractRef = useRef(handlePrimaryInteractKeyOrTap)
  primaryInteractRef.current = handlePrimaryInteractKeyOrTap
  const clickAtRef = useRef(clickAt)
  clickAtRef.current = clickAt

  // Initialize / switch curves whenever `screen` changes
  useEffect(() => {
    const prev = prevScreenRef.current
    prevScreenRef.current = screen

    if (screen === 'entering' || screen === 'leaving') {
      // v4: the station/shuttle opening (src/world/opening) owns the camera during transitions.
      clearFocusImmediate()
      transitionRef.current.kind = null
    } else if (screen === 'play') {
      transitionRef.current.kind = null
      rainStretchRef.current = 1
      if (prev === 'entering' || prev === 'title' || prev === 'boarding') {
        poseRef.current = { ...ROOFTOP_SPAWN }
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
      if (detail.target === 'trapdoor') {
        execTriggerRef.current('trapdoor')
        return
      }
      const pose = resolveTeleportPose(layoutRef.current, detail.target, floorRef.current)
      const stationAnchor = layoutRef.current.stationMap[detail.target] ?? null
      if (pose) applyTeleport(pose, stationAnchor)
    }
    const onPrimaryInteractEvent = () => {
      primaryInteractRef.current()
    }
    const onElevatorRideEvent = () => {
      execTriggerRef.current('trapdoor')
    }
    const onElevatorPick = (ev: Event) => {
      const r = rideRef.current
      const choice = (ev as CustomEvent<{ choice: ElevFloor | 'leave' }>).detail?.choice
      if (!r || r.phase !== 'select' || !choice) return
      const closePanel = () => window.dispatchEvent(new CustomEvent('pw:elevator-panel', { detail: { open: false, current: r.originFloor } }))
      if (choice === 'leave') {
        closePanel()
        rideRef.current = null
        if (rideFadeRef?.current) rideFadeRef.current.style.opacity = '0.88'
        applyTeleportRef.current(r.origin)
        window.setTimeout(() => { if (rideFadeRef?.current) rideFadeRef.current.style.opacity = '0' }, 60)
        return
      }
      if (choice === r.originFloor) {
        // current floor: the doors close and reopen
        r.phase = 'reopen'
        r.enterT = 0
        window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'ramp-close' }))
        return
      }
      const dest = choice === 'basement' ? BASEMENT_LANDING_POSE : choice === 'l2' ? L2.spawn : layoutRef.current.labElevator
      closePanel()
      if (reducedMotionRef.current) {
        rideRef.current = null
        applyTeleportRef.current(dest)
        return
      }
      const down = ELEV_LEVEL[choice] < ELEV_LEVEL[r.originFloor]
      r.phase = 'ride'
      r.t = 0
      r.dest = dest
      r.destFloor = choice === 'basement' ? 'basement' : 'main'
      r.dir = down ? -1 : 1
      r.fromLabel = ELEV_CODE[r.originFloor]
      r.toLabel = ELEV_CODE[choice]
      r.path = ridePath(r.originFloor, choice)
      r.sfxCloseFired = r.sfxFlipFired = r.sfxOpenFired = false
      if (relockOnPickRef.current) {
        relockOnPickRef.current = false
        requestLockRef.current()
      }
    }
    window.addEventListener(WORLD_TELEPORT_EVENT, onTeleport)
    window.addEventListener('pw:world-primary-interact', onPrimaryInteractEvent)
    window.addEventListener('pw:world-elevator-ride', onElevatorRideEvent)
    window.addEventListener('pw:elevator-pick', onElevatorPick)
    return () => {
      window.removeEventListener(WORLD_TELEPORT_EVENT, onTeleport)
      window.removeEventListener('pw:world-primary-interact', onPrimaryInteractEvent)
      window.removeEventListener('pw:world-elevator-ride', onElevatorRideEvent)
      window.removeEventListener('pw:elevator-pick', onElevatorPick)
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

      // Esc belongs to the browser: it releases the mouse and does nothing else in the world (no un-focus, no leaving,
      // no skip). When it ends a lock (or a moment after: some browsers deliver that keydown late) swallow it outright.
      if (e.key === 'Escape') {
        if (document.pointerLockElement === dom || performance.now() - lockReleasedAtRef.current < LOCK_ESC_GRACE_MS) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
        return
      }

      // a Space held through a flight (hold-to-skip) must not jump on landing: ignore it until it is released once
      if (e.code === 'Space' && (frozenRef.current || spaceHeldOverRef.current)) {
        spaceHeldOverRef.current = true
        return
      }
      if (frozenRef.current) return

      if (e.code === 'KeyE' || e.code === 'Enter') {
        if (primaryInteractRef.current()) {
          e.preventDefault()
          e.stopImmediatePropagation()
        }
        return
      }

      if (e.code.startsWith('Arrow')) e.preventDefault()
      keysRef.current.add(e.code)
    }

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeldOverRef.current = false
      keysRef.current.delete(e.code)
    }

    const onWindowBlur = () => {
      spaceHeldOverRef.current = false
      keysRef.current.clear()
    }

    let dragPointerId: number | null = null
    let lastClientX = 0
    let lastClientY = 0
    let travelPx = 0

    const requestLock = () => {
      if (document.pointerLockElement === dom || !dom.requestPointerLock) return
      try {
        // Chrome returns a promise that rejects if the visitor released the lock a moment ago; never surface that
        void Promise.resolve(dom.requestPointerLock()).catch(() => {})
      } catch {
        /* pointer lock unavailable: drag-look keeps working */
      }
    }
    requestLockRef.current = requestLock

    const onLockChange = () => {
      if (document.pointerLockElement !== dom) {
        lockReleasedAtRef.current = performance.now()
        lookPendingRef.current.yaw = lookPendingRef.current.pitch = 0
      } else {
        hoverNdcRef.current = null
      }
    }

    /** queue a look delta (applied with light smoothing in useFrame) */
    const addLook = (dx: number, dy: number, sens: number) => {
      lookPendingRef.current.yaw -= dx * sens
      lookPendingRef.current.pitch -= dy * sens
    }

    const onMouseMoveLocked = (e: MouseEvent) => {
      if (document.pointerLockElement !== dom) return
      if (frozenRef.current || activeFocusRef.current) return
      if (rideRef.current?.phase === 'select') return
      // Chrome occasionally reports one huge jump when the lock engages or the window regains focus
      if (Math.abs(e.movementX) > LOOK.spikePx || Math.abs(e.movementY) > LOOK.spikePx) return
      addLook(e.movementX, e.movementY, LOOK.lockSens)
    }

    const onPointerDown = (e: PointerEvent) => {
      if (frozenRef.current) return
      if (e.button !== 0 && e.pointerType === 'mouse') return

      if (document.pointerLockElement === dom) {
        // locked: click whatever is under the centre reticle, else the usual "interact with what I'm near"
        if (rideRef.current) return
        if (!clickAtRef.current(CENTER_NDC)) primaryInteractRef.current()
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
        if (e.pointerType === 'mouse' && document.pointerLockElement !== dom && e.target === dom) {
          const n = hoverNdcRef.current ?? new THREE.Vector2()
          n.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1)
          hoverNdcRef.current = n
        } else {
          hoverNdcRef.current = null
        }
      }
      if (e.pointerType === 'mouse') finePointerRef.current = true

      if (frozenRef.current || activeFocusRef.current) return
      if (dragPointerId !== e.pointerId) return
      if (document.pointerLockElement === dom) return

      const dx = e.clientX - lastClientX
      const dy = e.clientY - lastClientY
      lastClientX = e.clientX
      lastClientY = e.clientY
      travelPx += Math.hypot(dx, dy)

      addLook(dx, dy, e.pointerType === 'touch' ? LOOK.touchSens : LOOK.dragSens)
    }

    const onPointerUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return
      dragPointerId = null
      if (frozenRef.current) return
      if (e.pointerType !== 'mouse') finePointerRef.current = false

      if (travelPx < 8 && document.pointerLockElement !== dom) {
        const ride = rideRef.current
        if (ride) {
          // in the moving cab a click takes the mouse for looking around (the floor panel needs the cursor, so not while picking)
          if (ride.phase === 'ride' && e.pointerType === 'mouse') requestLock()
          return
        }
        const rect = dom.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          pointerNdcRef.current.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          )
          if (clickAtRef.current(pointerNdcRef.current)) return
        }
        if (activeFocusRef.current) {
          unfocusRef.current()
        } else if (e.pointerType === 'mouse' && !scopeState.active) {
          // a plain click on the scene: mouse look (Esc gives the cursor back)
          requestLock()
        } else {
          swingTimerRef.current = INTERACT_SWING_DURATION
        }
      }
    }

    const onPointerCancel = () => {
      dragPointerId = null
    }

    const onPointerLeave = () => {
      hoverNdcRef.current = null
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onWindowBlur)
    document.addEventListener('mousemove', onMouseMoveLocked)
    dom.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    document.addEventListener('pointerlockchange', onLockChange)
    dom.addEventListener('pointerleave', onPointerLeave)

    return () => {
      document.removeEventListener('pointerlockchange', onLockChange)
      dom.removeEventListener('pointerleave', onPointerLeave)
      if (document.pointerLockElement === dom) document.exitPointerLock()
      dom.style.cursor = ''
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

  const cursorRef = useRef('')
  /**
   * Per frame, cheap: one ray/box test against the parked shuttle while on the rooftop (pointer position, or the centre
   * reticle under pointer lock), the cursor, the hover highlight target and the overlay state (event only on change).
   */
  const updateLookUi = () => {
    const dom = gl.domElement
    const locked = document.pointerLockElement === dom
    const ride = rideRef.current
    const inFree =
      screen === 'play' && !paused && !activeFocusRef.current && !focusAnimRef.current && !scopeState.active && (!ride || ride.phase === 'ride')
    let hover: 'shuttle' | null = null
    if (inFree && !ride && floorRef.current === 'rooftop' && shuttleTarget.boardable) {
      const ndc = locked ? CENTER_NDC : hoverNdcRef.current
      if (ndc) {
        const rc = raycasterRef.current
        rc.setFromCamera(ndc, camera)
        if (rayHitsShuttle(rc.ray)) hover = 'shuttle'
      }
    }
    if (hover !== hoverRef.current) {
      hoverRef.current = hover
      shuttleTarget.highlight = hover ? 1 : 0
    }
    const cursor = hover && !locked ? 'pointer' : ''
    if (cursor !== cursorRef.current) {
      cursorRef.current = cursor
      dom.style.cursor = cursor
    }
    const mode: LookUiState['mode'] = !inFree ? 'off' : locked ? 'locked' : finePointerRef.current ? 'free' : 'off'
    const key = `${mode}|${hover ?? ''}`
    if (key !== lookUiKeyRef.current) {
      lookUiKeyRef.current = key
      window.dispatchEvent(new CustomEvent<LookUiState>(LOOK_UI_EVENT, { detail: { mode, hover } }))
    }
  }
  if (QA_HOOKS) {
    ;(window as unknown as Record<string, unknown>).__look = {
      rideLook: rideLookRef.current,
      ui: () => lookUiKeyRef.current,
      hover: () => hoverRef.current,
      locked: () => document.pointerLockElement === gl.domElement,
      shuttle: shuttleTarget,
    }
  }

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const pose = poseRef.current
    const perspCamera = camera as THREE.PerspectiveCamera
    const mt = mouseTargetRef.current
    mt.tx += (mt.mx - mt.tx) * Math.min(1, dt * 3.5)
    mt.ty += (mt.my - mt.ty) * Math.min(1, dt * 3.5)

    // ── mouse look: apply the queued deltas with light smoothing (to the cab look while riding, else the walking pose) ──
    {
      const pend = lookPendingRef.current
      if (pend.yaw !== 0 || pend.pitch !== 0) {
        const blocked = screen !== 'play' || paused || !!activeFocusRef.current || scopeState.active
        if (blocked) {
          pend.yaw = pend.pitch = 0
        } else {
          const k = reducedMotion ? 1 : 1 - Math.exp(-dt / LOOK.smoothTau)
          const dy = Math.abs(pend.yaw) < 1e-5 ? pend.yaw : pend.yaw * k
          const dp = Math.abs(pend.pitch) < 1e-5 ? pend.pitch : pend.pitch * k
          pend.yaw -= dy
          pend.pitch -= dp
          const tgt = rideRef.current ? rideLookRef.current : pose
          tgt.yaw += dy
          tgt.pitch = Math.max(LOOK.pitchMin, Math.min(LOOK.pitchMax, tgt.pitch + dp))
        }
      }
    }
    updateLookUi()

    // ── v4: every non-play screen is driven by the station opening director (src/world/opening) ──
    if (screen !== 'play') {
      scopeState.active = false
      if (rideRef.current) {
        rideRef.current = null
        window.dispatchEvent(new CustomEvent('pw:elevator-panel', { detail: { open: false, current: 'main' } }))
        window.dispatchEvent(new CustomEvent('pw:elevator-arrive', { detail: { floor: null } }))
        if (rideFadeRef?.current) rideFadeRef.current.style.opacity = '0'
      }
      rainStretchRef.current = 1
      return
    }

    // ── L2 telescope eyepiece: ObservatoryL2 owns the eye + look target while active ──
    if (scopeState.active && !rideRef.current) {
      camera.up.set(0, 1, 0)
      camera.position.copy(scopeState.eye)
      camera.lookAt(scopeState.look)
      if (perspCamera.isPerspectiveCamera && Math.abs(perspCamera.fov - 40) > 0.05) {
        perspCamera.fov = 40
        perspCamera.updateProjectionMatrix()
      }
      return
    }

    // ── v5: 4.0 s Elevator Ride Scene (`public/models/elevator.glb` at ELEVATOR_ORIGIN) ──
    const ride = rideRef.current
    if (ride) {
      const dtc = Math.min(dt, 0.05)
      if (!paused) {
        ride.enterT += dtc
        if (ride.phase === 'ride') ride.t += dtc
      }
      // visual ride time for the cab: select = doors open; reopen = close (0..0.7) then open (3.3..3.9); ride = real time
      let rt = ride.t
      if (ride.phase === 'select') {
        ride.vt = 0
        rt = 0
      } else if (ride.phase === 'reopen') {
        // doors close and reopen at the clips' own speed (1.2 s + 1.2 s)
        const u = Math.min(1, ride.enterT / (RIDE_T.closeEnd + (RIDE_T.openEnd - RIDE_T.openStart)))
        ride.vt = u < 0.5 ? (u / 0.5) * RIDE_T.closeEnd : RIDE_T.openStart + ((u - 0.5) / 0.5) * (RIDE_T.openEnd - RIDE_T.openStart)
        rt = 0
        if (u >= 1) {
          ride.phase = 'select'
          ride.enterT = 2
        }
      } else {
        ride.vt = ride.t
      }

      if (ride.phase === 'ride' && !ride.sfxCloseFired) {
        ride.sfxCloseFired = true
        window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'ramp-close' }))
      }
      if (ride.phase === 'ride' && !ride.sfxFlipFired && rt >= RIDE_T.arrive) {
        ride.sfxFlipFired = true
        window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'dialog-blip' }))
      }
      if (ride.phase === 'ride' && !ride.sfxOpenFired && rt >= RIDE_T.openStart) {
        ride.sfxOpenFired = true
        window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'ramp-open' }))
        // the HUD location label switches as the doors open on the new floor (the pose only moves there at the end of the ride)
        window.dispatchEvent(new CustomEvent('pw:elevator-arrive', { detail: { floor: ride.toLabel } }))
      }

      // The ride never turns the camera: the visitor looks around (pointer lock / drag) from the cab eye; the car's motion
      // only shows as a small body lag on acceleration, light vibration and a settle bounce (rideEyeOffset, max ~1.3 cm).
      lerpEyeRef.current.copy(CAB_EYE).add(ELEVATOR_ORIGIN)

      // stepping in: the first 1.3 s walk through the doorway into the cab (eased, slight head bob)
      if (ride.phase === 'select' && ride.enterT < 1.3 && !reducedMotion) {
        const k = cubicEaseInOut(Math.min(1, ride.enterT / 1.3))
        lerpEyeRef.current.z -= (1 - k) * 3.0
        lerpEyeRef.current.y += Math.sin(ride.enterT * 11) * 0.012 * (1 - k)
      }
      const rideYaw = rideLookRef.current.yaw
      const ridePitch = rideLookRef.current.pitch
      if (!reducedMotion && ride.phase === 'ride') {
        const off = rideEyeOffset(rt, ride.dir, rideEyeOffRef.current)
        // sideways vibration follows the view so it never reads as a turn
        lerpEyeRef.current.x += Math.cos(rideYaw) * off.x
        lerpEyeRef.current.z -= Math.sin(rideYaw) * off.x
        lerpEyeRef.current.y += off.y
      }

      camera.position.copy(lerpEyeRef.current)
      camera.rotation.order = 'YXZ'
      camera.rotation.set(ridePitch, rideYaw, 0)
      currentLookRef.current.set(
        camera.position.x - Math.sin(rideYaw) * Math.cos(ridePitch) * 4,
        camera.position.y + Math.sin(ridePitch) * 4,
        camera.position.z - Math.cos(rideYaw) * Math.cos(ridePitch) * 4,
      )
      if (perspCamera.isPerspectiveCamera && Math.abs(perspCamera.fov - PLAY_BASE_FOV) > 0.05) {
        perspCamera.fov = PLAY_BASE_FOV
        perspCamera.updateProjectionMatrix()
      }

      if (rideFadeRef?.current) {
        const fadeIn = ride.enterT < 0.3 && ride.phase !== 'reopen' ? 1 - ride.enterT / 0.3 : 0
        const fadeOut =
          ride.phase === 'ride' && rt > RIDE_T.fadeStart ? Math.min(1, (rt - RIDE_T.fadeStart) / (RIDE_T.end - RIDE_T.fadeStart)) : 0
        rideFadeRef.current.style.opacity = String(Math.max(fadeIn, fadeOut) * 0.88)
      }

      if (ride.phase === 'ride' && rt >= RIDE_T.end && !ride.endFired) {
        ride.endFired = true
        // step out looking where the visitor looked in the cab (cab yaw 0 = facing the doors = the landing pose's yaw)
        const destPose: PlayerPose = {
          ...ride.dest,
          yaw: ride.dest.yaw + rideLookRef.current.yaw,
          pitch: Math.max(-0.6, Math.min(0.6, rideLookRef.current.pitch)),
        }
        rideRef.current = null
        applyTeleport(destPose)
        window.dispatchEvent(new CustomEvent('pw:elevator-arrive', { detail: { floor: null } }))
        if (rideFadeRef?.current) {
          rideFadeRef.current.style.opacity = '0'
        }
      }
      return
    }

    // ── 3. Walkable Play Mode + v3.2 Auto-Focus Camera (`screen === 'play'`) ──
    const mobile = mobileInputRef.current
    const keys = keysRef.current

    let forwardInput = mobile.forward
    let strafeInput = mobile.strafe
    // WASD moves; the arrow keys mirror it (looking is the mouse only: pointer lock, or drag without it)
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
          return
      }
      focusAnimRef.current = null
    }

    const inLab = pose.y < 0 && pose.y >= -110.0
    // the authored lab.glb is real-scale metres: human eye, speed, collider and bob there; the procedural lab keeps its 2.28x scaled player
    const labScaled = inLab && !layout.hasLabModel
    const worldScale = labScaled ? LAB_PLAYER_SCALE : 1.0
    let realHorizSpeed = 0
    let isSprintingNow = false

    if (!paused) {
      if (mobile.lookDeltaX !== 0 || mobile.lookDeltaY !== 0) {
        pose.yaw -= mobile.lookDeltaX
        pose.pitch = Math.max(-0.85, Math.min(0.75, pose.pitch - mobile.lookDeltaY))
        mobile.lookDeltaX = 0
        mobile.lookDeltaY = 0
      }

      const mag = Math.hypot(forwardInput, strafeInput)
      if (mag > 1) {
        forwardInput /= mag
        strafeInput /= mag
      }

      const sprinting = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && forwardInput > 0.1
      const baseSpeed = labScaled ? 11.0 : 4.8
      const sprintSpeed = labScaled ? 19.5 : 7.0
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
        velYRef.current = 5.8 * (labScaled ? 1.4 : 1.0)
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
        velYRef.current -= 18.0 * (labScaled ? 1.5 : 1.0) * dt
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
      if (floorRef.current === 'main') {
        const exitDoor = layout.labExitDoor
        const exitX = exitDoor ? exitDoor[0] : 0
        const exitZ = exitDoor ? exitDoor[2] - 0.8 : 24.85 * LAB_SCALE
        if (pose.z > exitZ && Math.abs(pose.x - exitX) < 3.2) {
          exitLabToRooftop()
          return
        }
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

    if (swingTimerRef.current > 0) {
      swingTimerRef.current = Math.max(0, swingTimerRef.current - dt)
    }

    // ── First-person camera (third person was removed in v5) ──
    const eyeHeight = getEyeHeightForY(pose.y, layout.hasLabModel)
    const eyeX = pose.x
    const eyeY = pose.y + eyeHeight
    const eyeZ = pose.z
    const lookX = -Math.sin(pose.yaw) * Math.cos(pose.pitch)
    const lookY = Math.sin(pose.pitch)
    const lookZ = -Math.cos(pose.yaw) * Math.cos(pose.pitch)

    camera.rotation.order = 'YXZ'
    {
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
    }
    if (pose.y >= 0) {
      camZRef.current = camera.position.z
    }
    // First person only: no body, arms or hands are ever drawn.
  })

  return null
}
