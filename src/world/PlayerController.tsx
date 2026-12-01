import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ChapterId, Floor, StationId, ViewMode } from '@/types/portfolio'
import {
  getFloorForY,
  MAIN_SPAWN,
  PLAYER_EYE_HEIGHT,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  resolveTeleportPose,
  type PlayerPose,
  type WorldLayout,
} from './layout'
import type { MobileInputState } from './MobileControls'

export interface TeleportDetail {
  target: StationId | ChapterId
}

export const WORLD_TELEPORT_EVENT = 'pw:world-teleport'

interface PlayerControllerProps {
  layout: WorldLayout
  viewMode: ViewMode
  paused: boolean
  mobileInputRef: React.MutableRefObject<MobileInputState>
  stationsGroupRef: React.RefObject<THREE.Group | null>
  focusedStationRef: React.MutableRefObject<StationId | null>
  onFocusChange: (id: StationId | null) => void
  onInteractStation: (id: StationId) => void
  onFloorChange: (floor: Floor) => void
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
  viewMode,
  paused,
  mobileInputRef,
  stationsGroupRef,
  focusedStationRef,
  onFocusChange,
  onInteractStation,
  onFloorChange,
}) => {
  const { camera, gl } = useThree()

  const poseRef = useRef<PlayerPose>({ ...MAIN_SPAWN })
  const velYRef = useRef<number>(0)
  const groundedRef = useRef<boolean>(true)
  const floorRef = useRef<Floor>('main')
  const walkPhaseRef = useRef<number>(0)
  const stepSoundTimerRef = useRef<number>(0)
  const raycastAccumRef = useRef<number>(0)

  const keysRef = useRef<Set<string>>(new Set())
  const avatarGroupRef = useRef<THREE.Group | null>(null)
  const leftArmRef = useRef<THREE.Mesh | null>(null)
  const rightArmRef = useRef<THREE.Mesh | null>(null)
  const leftLegRef = useRef<THREE.Mesh | null>(null)
  const rightLegRef = useRef<THREE.Mesh | null>(null)

  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster())
  const centerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))
  const pointerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))

  const applyTeleport = (next: PlayerPose) => {
    poseRef.current = { ...next }
    velYRef.current = 0
    groundedRef.current = true
    const nextFloor = getFloorForY(next.y)
    if (nextFloor !== floorRef.current) {
      floorRef.current = nextFloor
      onFloorChange(nextFloor)
    }
  }

  const triggerStation = (id: StationId) => {
    onInteractStation(id)
    if (id === 'trapdoor') {
      const targetPose = resolveTeleportPose(layout, 'trapdoor', floorRef.current)
      if (targetPose) applyTeleport(targetPose)
    }
  }

  // Keep latest callbacks in refs for DOM listeners
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const triggerRef = useRef(triggerStation)
  triggerRef.current = triggerStation
  const onFocusRef = useRef(onFocusChange)
  onFocusRef.current = onFocusChange

  // Release pointer lock and halt all movement immediately when paused becomes true
  useEffect(() => {
    if (!paused) return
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
      /* ignore headless lock restrictions */
    }
  }, [paused, mobileInputRef])

  // Listen for external teleport requests (e.g. "Visit Bay in 3D" from Book mode)
  useEffect(() => {
    const onTeleport = (ev: Event) => {
      const detail = (ev as CustomEvent<TeleportDetail>).detail
      if (!detail?.target) return
      const pose = resolveTeleportPose(layoutRef.current, detail.target, floorRef.current)
      if (pose) applyTeleport(pose)
    }
    window.addEventListener(WORLD_TELEPORT_EVENT, onTeleport)
    return () => window.removeEventListener(WORLD_TELEPORT_EVENT, onTeleport)
  }, [])

  // Keyboard + Mouse PointerLock / Drag-Look / Direct Click-on-Station Raycast
  useEffect(() => {
    const dom = gl.domElement

    const onKeyDown = (e: KeyboardEvent) => {
      if (pausedRef.current) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.code === 'KeyE' || e.code === 'Enter') {
        const focused = focusedStationRef.current
        if (focused) {
          e.preventDefault()
          triggerRef.current(focused)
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
    }

    let dragPointerId: number | null = null
    let lastClientX = 0
    let lastClientY = 0
    let travelPx = 0

    const onMouseMoveLocked = (e: MouseEvent) => {
      if (pausedRef.current) return
      if (document.pointerLockElement !== dom) return
      poseRef.current.yaw -= e.movementX * 0.0022
      poseRef.current.pitch = Math.max(
        -1.32,
        Math.min(1.32, poseRef.current.pitch - e.movementY * 0.0022),
      )
    }

    const onPointerDown = (e: PointerEvent) => {
      if (pausedRef.current) return
      if (e.button !== 0 && e.pointerType === 'mouse') return

      if (document.pointerLockElement === dom) {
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
      if (pausedRef.current) return
      if (dragPointerId !== e.pointerId) return
      if (document.pointerLockElement === dom) return

      const dx = e.clientX - lastClientX
      const dy = e.clientY - lastClientY
      lastClientX = e.clientX
      lastClientY = e.clientY
      travelPx += Math.hypot(dx, dy)

      const sensitivity = e.pointerType === 'touch' ? 0.0042 : 0.0032
      poseRef.current.yaw -= dx * sensitivity
      poseRef.current.pitch = Math.max(-1.32, Math.min(1.32, poseRef.current.pitch - dy * sensitivity))
    }

    const onPointerUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return
      dragPointerId = null
      if (pausedRef.current) return

      // Short click/tap without dragging -> raycast directly under pointer first!
      if (travelPx < 8 && document.pointerLockElement !== dom) {
        const rect = dom.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0 && stationsGroupRef.current) {
          pointerNdcRef.current.set(
            ((e.clientX - rect.left) / rect.width) * 2 - 1,
            -((e.clientY - rect.top) / rect.height) * 2 + 1,
          )
          const rc = raycasterRef.current
          rc.far = 16
          rc.setFromCamera(pointerNdcRef.current, camera)
          const hits = rc.intersectObjects(stationsGroupRef.current.children, true)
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

        // Clicked empty scenery on desktop -> request pointer lock for smooth FPS look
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
  }, [camera, focusedStationRef, gl, stationsGroupRef])

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05)
    const pose = poseRef.current
    const mobile = mobileInputRef.current

    let movingAmount = 0

    if (!paused) {
      // Consume accumulated mobile look deltas
      if (mobile.lookDeltaX !== 0 || mobile.lookDeltaY !== 0) {
        pose.yaw -= mobile.lookDeltaX
        pose.pitch = Math.max(-1.32, Math.min(1.32, pose.pitch - mobile.lookDeltaY))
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
      movingAmount = Math.min(1, mag)

      const sprinting = keys.has('ShiftLeft') || keys.has('ShiftRight')
      const speed = sprinting ? 7.0 : 4.9

      // Camera-relative XZ movement vectors
      const fwdX = -Math.sin(pose.yaw)
      const fwdZ = -Math.cos(pose.yaw)
      const rightX = Math.cos(pose.yaw)
      const rightZ = -Math.sin(pose.yaw)

      let nextX = pose.x + (fwdX * forwardInput + rightX * strafeInput) * speed * dt
      let nextZ = pose.z + (fwdZ * forwardInput + rightZ * strafeInput) * speed * dt

      // Jump / Hop
      const jumpPressed = keys.has('Space') || mobile.jumpQueued
      mobile.jumpQueued = false
      if (jumpPressed && groundedRef.current) {
        velYRef.current = 5.4
        groundedRef.current = false
      }

      // Horizontal AABB collision resolution (2 passes for crisp corner sliding)
      for (let pass = 0; pass < 2; pass++) {
        for (const box of layout.colliders) {
          if (pose.y + PLAYER_HEIGHT <= box.minY + 0.1 || pose.y + 0.35 >= box.maxY) continue
          const cx = Math.max(box.minX, Math.min(nextX, box.maxX))
          const cz = Math.max(box.minZ, Math.min(nextZ, box.maxZ))
          const dx = nextX - cx
          const dz = nextZ - cz
          const distSq = dx * dx + dz * dz

          if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq)
              const push = PLAYER_RADIUS - dist
              nextX += (dx / dist) * push
              nextZ += (dz / dist) * push
            } else {
              const penLeft = Math.abs(nextX - box.minX)
              const penRight = Math.abs(box.maxX - nextX)
              const penBack = Math.abs(nextZ - box.minZ)
              const penFront = Math.abs(box.maxZ - nextZ)
              const minPen = Math.min(penLeft, penRight, penBack, penFront)
              if (minPen === penLeft) nextX = box.minX - PLAYER_RADIUS
              else if (minPen === penRight) nextX = box.maxX + PLAYER_RADIUS
              else if (minPen === penBack) nextZ = box.minZ - PLAYER_RADIUS
              else nextZ = box.maxZ + PLAYER_RADIUS
            }
          }
        }
      }

      pose.x = nextX
      pose.z = nextZ

      // Vertical floor & stairwell tracking + gravity
      const groundY = layout.sampleFloorY(pose.x, pose.z, pose.y)
      if (!groundedRef.current) {
        velYRef.current -= 16.5 * dt
        pose.y += velYRef.current * dt
        if (pose.y <= groundY) {
          pose.y = groundY
          velYRef.current = 0
          groundedRef.current = true
        }
      } else {
        // Smooth stair step interpolation
        const diff = groundY - pose.y
        if (Math.abs(diff) < 0.9) {
          pose.y += diff * Math.min(1, dt * 18)
        } else {
          groundedRef.current = false
        }
      }

      const detectedFloor = getFloorForY(pose.y)
      if (detectedFloor !== floorRef.current) {
        floorRef.current = detectedFloor
        onFloorChange(detectedFloor)
      }

      // Walk cycle & subtle footstep event pulse
      if (movingAmount > 0.08 && groundedRef.current) {
        walkPhaseRef.current += dt * (sprinting ? 13 : 9.5) * movingAmount
        stepSoundTimerRef.current += dt * (sprinting ? 2.7 : 2.0)
        if (stepSoundTimerRef.current >= 1) {
          stepSoundTimerRef.current = 0
          window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'footstep' }))
        }
      } else {
        stepSoundTimerRef.current = 0.7
      }
    }

    // Update 1st-person or 3rd-person camera transform
    camera.rotation.order = 'YXZ'
    if (viewMode === 'first') {
      const bobY = movingAmount > 0.08 ? Math.sin(walkPhaseRef.current) * 0.032 * movingAmount : 0
      const bobX = movingAmount > 0.08 ? Math.cos(walkPhaseRef.current * 0.5) * 0.016 * movingAmount : 0
      camera.position.set(
        pose.x + Math.cos(pose.yaw) * bobX,
        pose.y + PLAYER_EYE_HEIGHT + bobY,
        pose.z - Math.sin(pose.yaw) * bobX,
      )
      camera.rotation.y = pose.yaw
      camera.rotation.x = pose.pitch
      camera.rotation.z = 0
    } else {
      // Collision-clamped 3rd-person spring arm
      const pivotX = pose.x
      const pivotY = pose.y + 1.5
      const pivotZ = pose.z
      const armPitch = Math.max(-0.55, Math.min(0.65, pose.pitch * 0.75))
      const backX = Math.sin(pose.yaw) * Math.cos(armPitch)
      const backY = Math.sin(-armPitch) + 0.24
      const backZ = Math.cos(pose.yaw) * Math.cos(armPitch)
      const len = Math.hypot(backX, backY, backZ) || 1
      const dirX = backX / len
      const dirY = backY / len
      const dirZ = backZ / len

      let safeDist = 2.85
      const steps = 10
      for (let i = 1; i <= steps; i++) {
        const d = (2.85 * i) / steps
        const tx = pivotX + dirX * d
        const ty = pivotY + dirY * d
        const tz = pivotZ + dirZ * d

        // Ceiling clamps for Main Hall, Stairwell, and Basement
        const maxCeiling =
          tz >= -5.0 ? 4.85 : tz > -13.0 ? layout.sampleFloorY(tx, tz, pose.y) + 3.15 : -0.85
        if (ty > maxCeiling) {
          safeDist = Math.max(0.75, ((i - 1) * 2.85) / steps)
          break
        }

        let blocked = false
        for (const box of layout.colliders) {
          if (
            tx > box.minX - 0.18 &&
            tx < box.maxX + 0.18 &&
            ty > box.minY - 0.12 &&
            ty < box.maxY + 0.12 &&
            tz > box.minZ - 0.18 &&
            tz < box.maxZ + 0.18
          ) {
            blocked = true
            break
          }
        }
        if (blocked) {
          safeDist = Math.max(0.75, ((i - 1) * 2.85) / steps)
          break
        }
      }

      camera.position.set(pivotX + dirX * safeDist, pivotY + dirY * safeDist, pivotZ + dirZ * safeDist)
      camera.lookAt(pivotX - Math.sin(pose.yaw) * 1.4, pivotY + Math.sin(pose.pitch) * 1.1, pivotZ - Math.cos(pose.yaw) * 1.4)
    }

    // Animate 3rd-person Voxel Engineer Avatar
    if (avatarGroupRef.current) {
      avatarGroupRef.current.visible = viewMode === 'third'
      avatarGroupRef.current.position.set(pose.x, pose.y, pose.z)
      avatarGroupRef.current.rotation.y = pose.yaw
      const swing = movingAmount > 0.05 ? Math.sin(walkPhaseRef.current * 0.7) * 0.55 * movingAmount : 0
      if (leftArmRef.current) leftArmRef.current.rotation.x = swing
      if (rightArmRef.current) rightArmRef.current.rotation.x = -swing
      if (leftLegRef.current) leftLegRef.current.rotation.x = -swing
      if (rightLegRef.current) rightLegRef.current.rotation.x = swing
    }

    // 20 Hz Station Focus Detection (center crosshair raycast + close-proximity cone fallback)
    raycastAccumRef.current += dt
    if (raycastAccumRef.current >= 0.05) {
      raycastAccumRef.current = 0
      let nextFocused: StationId | null = null

      if (!paused && stationsGroupRef.current) {
        const rc = raycasterRef.current
        rc.far = viewMode === 'third' ? 8.4 : 5.6
        rc.setFromCamera(centerNdcRef.current, camera)
        const hits = rc.intersectObjects(stationsGroupRef.current.children, true)
        for (const hit of hits) {
          const sid = findStationId(hit.object)
          if (sid) {
            nextFocused = sid
            break
          }
          if (isOpaqueBlocker(hit.object)) break
        }
      }

      if (!paused && !nextFocused) {
        const lookX = -Math.sin(pose.yaw)
        const lookZ = -Math.cos(pose.yaw)
        let bestScore = -Infinity
        for (const st of layout.stations) {
          if (st.floor !== floorRef.current) continue
          const dx = st.focusPos[0] - pose.x
          const dz = st.focusPos[2] - pose.z
          const dist = Math.hypot(dx, dz)
          if (dist > 3.25 || dist < 0.05) continue
          const dot = (dx / dist) * lookX + (dz / dist) * lookZ
          if (dot > 0.55) {
            const score = dot - dist * 0.2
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

  // Voxel UWaterloo ECE Engineer Character (visible in 3rd-person view)
  return (
    <group ref={avatarGroupRef} visible={viewMode === 'third'}>
      {/* Head + Hair + Pixel Glasses */}
      <group position={[0, 1.44, 0]}>
        <mesh castShadow>
          <boxGeometry args={[0.44, 0.44, 0.44]} />
          <meshLambertMaterial color="#f1c29b" />
        </mesh>
        {/* Dark hair cap */}
        <mesh position={[0, 0.16, 0.01]}>
          <boxGeometry args={[0.46, 0.16, 0.46]} />
          <meshLambertMaterial color="#1c1917" />
        </mesh>
        {/* Back hair */}
        <mesh position={[0, 0.02, 0.2]}>
          <boxGeometry args={[0.46, 0.3, 0.08]} />
          <meshLambertMaterial color="#1c1917" />
        </mesh>
      </group>

      {/* UWaterloo Black & Gold Jacket Torso */}
      <mesh position={[0, 0.96, 0]} castShadow>
        <boxGeometry args={[0.46, 0.54, 0.26]} />
        <meshLambertMaterial color="#1f2430" />
      </mesh>
      {/* Gold ECE Trim Stripe */}
      <mesh position={[0, 1.02, -0.135]}>
        <boxGeometry args={[0.47, 0.09, 0.02]} />
        <meshLambertMaterial color="#f59e0b" />
      </mesh>
      <mesh position={[0, 1.02, 0.135]}>
        <boxGeometry args={[0.47, 0.09, 0.02]} />
        <meshLambertMaterial color="#f59e0b" />
      </mesh>

      {/* Left & Right Arms */}
      <mesh ref={leftArmRef} position={[-0.33, 0.96, 0]} castShadow>
        <boxGeometry args={[0.18, 0.52, 0.2]} />
        <meshLambertMaterial color="#272d3d" />
      </mesh>
      <mesh ref={rightArmRef} position={[0.33, 0.96, 0]} castShadow>
        <boxGeometry args={[0.18, 0.52, 0.2]} />
        <meshLambertMaterial color="#272d3d" />
      </mesh>

      {/* Left & Right Legs */}
      <mesh ref={leftLegRef} position={[-0.12, 0.36, 0]} castShadow>
        <boxGeometry args={[0.2, 0.68, 0.22]} />
        <meshLambertMaterial color="#1e293b" />
      </mesh>
      <mesh ref={rightLegRef} position={[0.12, 0.36, 0]} castShadow>
        <boxGeometry args={[0.2, 0.68, 0.22]} />
        <meshLambertMaterial color="#1e293b" />
      </mesh>
    </group>
  )
}
