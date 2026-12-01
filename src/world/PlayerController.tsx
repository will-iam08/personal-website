import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ChapterId, Floor, Screen, StationId, ViewMode } from '@/types/portfolio'
import { useAppStore } from '@/state'
import {
  getFloorForPose,
  PLAYER_EYE_HEIGHT,
  resolvePlayerHorizontal,
  resolveTeleportPose,
  ROOF_Y,
  ROOFTOP_SPAWN,
  type PlayerPose,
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
const PLAY_BASE_FOV = 68
const PLAY_SPRINT_FOV = 74.8 // +10% sprint FOV per DESIGN.md
const FLY_IN_DURATION = 5.0
const FLY_OUT_DURATION = 3.8
const MAX_BODY_YAW_LAG = (50 * Math.PI) / 180 // 50° head-to-body yaw lag
const THIRD_PERSON_DIST = 4.0 // 4 blocks behind/in-front of eye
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
  onFocusChange: (id: StationId | null) => void
  onInteractStation: (id: StationId) => void
  onFloorChange: (floor: Floor) => void
  onTransitionEnd?: (to: 'play' | 'title') => void
  onPerspectiveChange?: (mode: CameraPerspective) => void
}

function findStationId(obj: THREE.Object3D | null): StationId | null {
  let cur: THREE.Object3D | null = obj
  while (cur) {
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
  onFocusChange,
  onInteractStation,
  onFloorChange,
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

  // 64x64 Skin-mapped Cyber-Jacket Humanoid Resources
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
  const raycastAccumRef = useRef<number>(0)
  const swingTimerRef = useRef<number>(0)

  // Title Parallax & Fly-In / Fly-Out Curve State
  const mouseTargetRef = useRef<{ mx: number; my: number; tx: number; ty: number }>({
    mx: 0,
    my: 0,
    tx: 0,
    ty: 0,
  })
  const hoverNdcRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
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

  // Scene Refs: 1st-Person Right Arm & 3rd-Person Full 64x64 Humanoid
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
  const centerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))
  const pointerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))

  const applyTeleport = (next: PlayerPose) => {
    poseRef.current = { ...next }
    bodyYawRef.current = next.yaw
    velYRef.current = 0
    groundedRef.current = true
    limbAmpRef.current = 0
    const nextFloor = getFloorForPose(next.x, next.y, next.z)
    if (nextFloor !== floorRef.current) {
      floorRef.current = nextFloor
      onFloorChange(nextFloor)
    }
  }

  const triggerStation = (id: StationId) => {
    swingTimerRef.current = INTERACT_SWING_DURATION
    onInteractStation(id)
    if (id === 'trapdoor') {
      const targetPose = resolveTeleportPose(layout, 'trapdoor', floorRef.current)
      if (targetPose) applyTeleport(targetPose)
    }
  }

  const cycleF5Perspective = () => {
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

  const frozen = paused || screen !== 'play'
  const frozenRef = useRef(frozen)
  frozenRef.current = frozen
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const triggerRef = useRef(triggerStation)
  triggerRef.current = triggerStation
  const onFocusRef = useRef(onFocusChange)
  onFocusRef.current = onFocusChange
  const onFloorChangeRef = useRef(onFloorChange)
  onFloorChangeRef.current = onFloorChange
  const onTransitionEndRef = useRef(onTransitionEnd)
  onTransitionEndRef.current = onTransitionEnd
  const cycleF5Ref = useRef(cycleF5Perspective)
  cycleF5Ref.current = cycleF5Perspective

  // Initialize / switch curves whenever `screen` changes
  useEffect(() => {
    const prev = prevScreenRef.current
    prevScreenRef.current = screen

    if (screen === 'entering') {
      // Snap to street title pose first (supports both 'title' -> 'entering' AND 'play' -> 'entering' REPLAY INTRO!)
      camZRef.current = 170
      camera.position.set(0, 8, 170)
      camera.lookAt(0, 12, 125)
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
      const p0 =
        prev === 'play'
          ? new THREE.Vector3(
              poseRef.current.x,
              Math.max(ROOF_Y + PLAYER_EYE_HEIGHT, poseRef.current.y + PLAYER_EYE_HEIGHT),
              Math.max(4.5, poseRef.current.z),
            )
          : camera.position.clone()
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
          new THREE.Vector3(0, ROOF_Y + 2.0, -2.0),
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
      // 'title'
      transitionRef.current.kind = null
      rainStretchRef.current = 1
    }
  }, [camera, camZRef, poseRef, rainStretchRef, reducedMotion, screen])

  // Handle Skip (Esc / Space / SKIP button increments `skipNonce`)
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
    if (focusedStationRef.current !== null) {
      focusedStationRef.current = null
      onFocusRef.current(null)
    }
    try {
      if (document.pointerLockElement) {
        void Promise.resolve(document.exitPointerLock?.()).catch(() => {})
      }
    } catch {
      /* ignore headless lock restrictions */
    }
  }, [focusedStationRef, frozen, mobileInputRef])

  useEffect(() => {
    const onTeleport = (ev: Event) => {
      const detail = (ev as CustomEvent<TeleportDetail>).detail
      if (!detail?.target) return
      const pose = resolveTeleportPose(layoutRef.current, detail.target, floorRef.current)
      if (pose) applyTeleport(pose)
    }
    const onCamMode = (ev: Event) => {
      const mode = (ev as CustomEvent<CameraPerspective>).detail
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
    window.addEventListener(WORLD_TELEPORT_EVENT, onTeleport)
    window.addEventListener(WORLD_CAMERA_MODE_EVENT, onCamMode)
    return () => {
      window.removeEventListener(WORLD_TELEPORT_EVENT, onTeleport)
      window.removeEventListener(WORLD_CAMERA_MODE_EVENT, onCamMode)
    }
  }, [])

  // Keyboard (including F5 camera cycle!) + Mouse Parallax + PointerLock / Drag-Look / Click-on-Station
  useEffect(() => {
    const dom = gl.domElement

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.code === 'F5' && !frozenRef.current) {
        e.preventDefault()
        cycleF5Ref.current()
        return
      }

      if (frozenRef.current) return

      if (e.code === 'KeyE' || e.code === 'Enter') {
        const focused = focusedStationRef.current
        if (focused) {
          e.preventDefault()
          triggerRef.current(focused)
        } else {
          swingTimerRef.current = INTERACT_SWING_DURATION
        }
        return
      }
      keysRef.current.add(e.code)
    }

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code)
    }

    const onWindowBlur = () => {
      keysRef.current.clear()
      hoverNdcRef.current.active = false
    }

    let dragPointerId: number | null = null
    let lastClientX = 0
    let lastClientY = 0
    let travelPx = 0

    const onMouseMoveLocked = (e: MouseEvent) => {
      if (frozenRef.current) return
      if (document.pointerLockElement !== dom) return
      poseRef.current.yaw -= e.movementX * 0.0022
      poseRef.current.pitch = Math.max(
        -1.42,
        Math.min(1.42, poseRef.current.pitch - e.movementY * 0.0022),
      )
    }

    const onPointerDown = (e: PointerEvent) => {
      if (frozenRef.current) return
      if (e.button !== 0 && e.pointerType === 'mouse') return

      if (document.pointerLockElement === dom) {
        swingTimerRef.current = INTERACT_SWING_DURATION
        const focused = focusedStationRef.current
        if (focused) triggerRef.current(focused)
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
        if (e.pointerType === 'mouse' && document.pointerLockElement !== dom) {
          hoverNdcRef.current.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
          hoverNdcRef.current.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
          hoverNdcRef.current.active = true
        }
      }

      if (frozenRef.current) return
      if (dragPointerId !== e.pointerId) return
      if (document.pointerLockElement === dom) return

      const dx = e.clientX - lastClientX
      const dy = e.clientY - lastClientY
      lastClientX = e.clientX
      lastClientY = e.clientY
      travelPx += Math.hypot(dx, dy)

      const sensitivity = e.pointerType === 'touch' ? 0.0042 : 0.0032
      poseRef.current.yaw -= dx * sensitivity
      poseRef.current.pitch = Math.max(
        -1.42,
        Math.min(1.42, poseRef.current.pitch - dy * sensitivity),
      )
    }

    const onPointerUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return
      dragPointerId = null
      if (frozenRef.current) return

      if (travelPx < 8 && document.pointerLockElement !== dom) {
        swingTimerRef.current = INTERACT_SWING_DURATION
        const rect = dom.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0 && raycastWorldRef.current) {
          pointerNdcRef.current.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          )
          const rc = raycasterRef.current
          rc.far = 14
          rc.setFromCamera(pointerNdcRef.current, camera)
          const hits = rc.intersectObjects(raycastWorldRef.current.children, true)
          for (const hit of hits) {
            const stationId = findStationId(hit.object)
            if (stationId) {
              if (focusedStationRef.current !== stationId) {
                focusedStationRef.current = stationId
                onFocusRef.current(stationId)
              }
              triggerRef.current(stationId)
              return
            }
            if (isOpaqueBlocker(hit.object)) break
          }
        }

        if (e.pointerType === 'mouse') {
          try {
            void Promise.resolve(dom.requestPointerLock?.()).catch(() => {})
          } catch {
            /* ignore unsupported pointer lock */
          }
        }
      }
    }

    const onPointerCancel = () => {
      dragPointerId = null
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onWindowBlur)
    document.addEventListener('mousemove', onMouseMoveLocked)
    dom.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)

    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onWindowBlur)
      document.removeEventListener('mousemove', onMouseMoveLocked)
      dom.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
    }
  }, [camera, focusedStationRef, gl, poseRef, raycastWorldRef])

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

    // ── 2. Fly-In (`entering`, ~5s) & Fly-Out (`leaving`, ~4s) Transitions ──
    if (screen === 'entering' || screen === 'leaving') {
      const tr = transitionRef.current
      if (fpRootRef.current) fpRootRef.current.visible = false
      if (avatarRootRef.current) avatarRootRef.current.visible = false

      if (tr.posCurve && tr.lookCurve) {
        tr.elapsed = reducedMotion ? tr.duration : Math.min(tr.duration, tr.elapsed + dt)
        const k = tr.duration > 0 ? Math.min(1, tr.elapsed / tr.duration) : 1
        const e = cubicEaseInOut(k)

        camera.position.copy(tr.posCurve.getPoint(e))
        camera.lookAt(tr.lookCurve.getPoint(e))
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

    // ── 3. Walkable Play Mode (`screen === 'play'`) ──
    const mobile = mobileInputRef.current
    let realHorizSpeed = 0
    let isSprintingNow = false

    if (!paused) {
      if (mobile.lookDeltaX !== 0 || mobile.lookDeltaY !== 0) {
        pose.yaw -= mobile.lookDeltaX
        pose.pitch = Math.max(-1.42, Math.min(1.42, pose.pitch - mobile.lookDeltaY))
        mobile.lookDeltaX = 0
        mobile.lookDeltaY = 0
      }

      const keys = keysRef.current
      let forwardInput = mobile.forward
      let strafeInput = mobile.strafe

      if (keys.has('KeyW') || keys.has('ArrowUp')) forwardInput += 1
      if (keys.has('KeyS') || keys.has('ArrowDown')) forwardInput -= 1
      if (keys.has('KeyD') || keys.has('ArrowRight')) strafeInput += 1
      if (keys.has('KeyA') || keys.has('ArrowLeft')) strafeInput -= 1

      const mag = Math.hypot(forwardInput, strafeInput)
      if (mag > 1) {
        forwardInput /= mag
        strafeInput /= mag
      }

      const sprinting = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && forwardInput > 0.1
      const targetMaxSpeed = sprinting ? 6.8 : 4.6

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
        velYRef.current = 5.8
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
      realHorizSpeed = dt > 1e-4 ? movedDist / dt : 0
      if (movedDist > 1e-5) {
        moveDirXRef.current = (nextX - prevX) / movedDist
        moveDirZRef.current = (nextZ - prevZ) / movedDist
      }
      isSprintingNow = sprinting && realHorizSpeed > 5.0

      const groundY = layout.sampleFloorY(pose.x, pose.z, pose.y)
      if (!groundedRef.current) {
        velYRef.current -= 18.0 * dt
        pose.y += velYRef.current * dt
        if (pose.y <= groundY) {
          pose.y = groundY
          velYRef.current = 0
          groundedRef.current = true
        }
      } else {
        const diff = groundY - pose.y
        if (Math.abs(diff) < 1.05) {
          pose.y += diff * Math.min(1, dt * 18)
        } else {
          groundedRef.current = false
        }
      }

      const detectedFloor = getFloorForPose(pose.x, pose.y, pose.z)
      if (detectedFloor !== floorRef.current) {
        floorRef.current = detectedFloor
        onFloorChange(detectedFloor)
      }

      if (groundedRef.current && movedDist > 0.001) {
        stepDistAccumRef.current += movedDist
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

    // ── Body yaw lags head by <= 50°, snaps toward movement direction while walking ──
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

    // ── F5 3-Mode Camera Placement (`first` -> `behind` 4 blocks -> `front` 4 blocks) ──
    const eyeX = pose.x
    const eyeY = pose.y + PLAYER_EYE_HEIGHT
    const eyeZ = pose.z

    const lookX = -Math.sin(pose.yaw) * Math.cos(pose.pitch)
    const lookY = Math.sin(pose.pitch)
    const lookZ = -Math.cos(pose.yaw) * Math.cos(pose.pitch)

    const raycastWallDistance = (dx: number, dy: number, dz: number, maxDist: number): number => {
      let best = maxDist

      // 1. Three.js mesh raycast against opaque world geometry
      if (raycastWorldRef.current) {
        camRayOriginRef.current.set(eyeX, eyeY, eyeZ)
        camRayDirRef.current.set(dx, dy, dz).normalize()
        const rc = raycasterRef.current
        rc.far = maxDist + 0.3
        rc.set(camRayOriginRef.current, camRayDirRef.current)
        const hits = rc.intersectObjects(raycastWorldRef.current.children, true)
        for (const h of hits) {
          if (findStationId(h.object)) continue
          if (isOpaqueBlocker(h.object)) {
            best = Math.min(best, Math.max(0.45, h.distance - 0.22))
            break
          }
        }
      }

      // 2. AABB step guard against layout colliders & ceiling
      const steps = 28
      for (let i = 1; i <= steps; i++) {
        const d = (maxDist * i) / steps
        if (d >= best) break
        const tx = eyeX + dx * d
        const ty = eyeY + dy * d
        const tz = eyeZ + dz * d
        if (pose.y >= 41.0 && tz < 2.75 && ty > ROOF_Y + 5.7) {
          best = Math.min(best, Math.max(0.45, d - 0.2))
          break
        }
        let hitBox = false
        for (const box of layout.colliders) {
          if (
            tx >= box.minX &&
            tx <= box.maxX &&
            ty >= box.minY &&
            ty <= box.maxY &&
            tz >= box.minZ &&
            tz <= box.maxZ
          ) {
            hitBox = true
            break
          }
        }
        if (hitBox) {
          best = Math.min(best, Math.max(0.45, d - 0.2))
          break
        }
      }

      return best
    }

    camera.rotation.order = 'YXZ'
    if (perspective === 'first') {
      const bobScale = reducedMotion ? 0 : Math.min(1, limbAmpRef.current)
      const bobY = Math.abs(Math.cos(limbPhaseRef.current * 0.6662)) * 0.042 * bobScale
      const bobX = Math.sin(limbPhaseRef.current * 0.6662) * 0.028 * bobScale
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
    } else if (perspective === 'behind') {
      const safeDist = raycastWallDistance(-lookX, -lookY, -lookZ, THIRD_PERSON_DIST)
      camera.position.set(
        eyeX - lookX * safeDist,
        eyeY - lookY * safeDist,
        eyeZ - lookZ * safeDist,
      )
      camera.rotation.y = pose.yaw
      camera.rotation.x = pose.pitch
      camera.rotation.z = 0
    } else {
      const safeDist = raycastWallDistance(lookX, lookY, lookZ, THIRD_PERSON_DIST)
      camera.position.set(
        eyeX + lookX * safeDist,
        eyeY + lookY * safeDist,
        eyeZ + lookZ * safeDist,
      )
      camera.lookAt(eyeX, eyeY - 0.1, eyeZ)
    }
    camZRef.current = camera.position.z

    // ── Animate 3rd-Person 64x64 Cyber-Jacket Humanoid ──
    if (avatarRootRef.current) {
      const showAvatar = perspective !== 'first'
      avatarRootRef.current.visible = showAvatar
      if (showAvatar) {
        avatarRootRef.current.position.set(pose.x, pose.y, pose.z)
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

    // ── 20 Hz Station Focus Raycast (View Ray + Unlocked Pointer Hover + Proximity Fallback) ──
    raycastAccumRef.current += dt
    if (raycastAccumRef.current >= 0.05) {
      raycastAccumRef.current = 0
      let nextFocused: StationId | null = null

      if (!paused && raycastWorldRef.current) {
        const rc = raycasterRef.current

        // 1. Unlocked mouse hover raycast (highlights neon station outline on hover!)
        if (hoverNdcRef.current.active && document.pointerLockElement !== gl.domElement) {
          pointerNdcRef.current.set(hoverNdcRef.current.x, hoverNdcRef.current.y)
          rc.far = 9.5
          rc.setFromCamera(pointerNdcRef.current, camera)
          const hoverHits = rc.intersectObjects(raycastWorldRef.current.children, true)
          for (const hit of hoverHits) {
            const sid = findStationId(hit.object)
            if (sid) {
              nextFocused = sid
              break
            }
            if (isOpaqueBlocker(hit.object)) break
          }
        }

        // 2. Forward eye raycast
        if (!nextFocused) {
          rc.far = 6.2
          if (perspective === 'first') {
            rc.setFromCamera(centerNdcRef.current, camera)
          } else {
            camRayOriginRef.current.set(eyeX, eyeY, eyeZ)
            camRayDirRef.current.set(lookX, lookY, lookZ).normalize()
            rc.set(camRayOriginRef.current, camRayDirRef.current)
          }
          const hits = rc.intersectObjects(raycastWorldRef.current.children, true)
          for (const hit of hits) {
            const sid = findStationId(hit.object)
            if (sid) {
              nextFocused = sid
              break
            }
            if (isOpaqueBlocker(hit.object)) break
          }
        }
      }

      // 3. Proximity + facing cone fallback
      if (!paused && !nextFocused) {
        const flatLookX = -Math.sin(pose.yaw)
        const flatLookZ = -Math.cos(pose.yaw)
        let bestScore = -Infinity
        const activeFloorCheck = floorRef.current === 'basement' ? 'basement' : 'main'
        for (const st of layout.stations) {
          if (st.floor !== activeFloorCheck) continue
          const dx = st.focusPos[0] - pose.x
          const dz = st.focusPos[2] - pose.z
          const dist = Math.hypot(dx, dz)
          if (dist > st.maxDistance || dist < 0.05) continue
          const dot = (dx / dist) * flatLookX + (dz / dist) * flatLookZ
          if (dot > 0.52) {
            const score = dot - dist * 0.16
            if (score > bestScore) {
              bestScore = score
              nextFocused = st.id
            }
          }
        }
      }

      if (nextFocused !== focusedStationRef.current) {
        focusedStationRef.current = nextFocused
        onFocusChange(nextFocused)
      }
    }
  })

  return (
    <>
      {/* ── First-Person Lower-Right Cyber-Jacket Right Arm + Sleeve Overlay ── */}
      <group ref={fpRootRef} renderOrder={20}>
        <group ref={fpArmPivotRef}>
          <mesh geometry={model.geos.rightArm} material={model.fpInnerMat} renderOrder={20} />
          <mesh geometry={model.geos.rightSleeve} material={model.fpOuterMat} renderOrder={21} />
        </group>
      </group>

      {/* ── Standard 64x64 Skin-Layout Blocky Humanoid (8x8x8 head, 8x12x4 body, 4x12x4 limbs + 2nd layers) ── */}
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
