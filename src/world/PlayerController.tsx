import React, { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { ChapterId, Floor, StationId, ViewMode } from '@/types/portfolio'
import { useAppStore } from '@/state'
import {
  getFloorForY,
  OUTDOOR_SPAWN,
  PLAYER_EYE_HEIGHT,
  resolvePlayerHorizontal,
  resolveTeleportPose,
  type PlayerPose,
  type WorldLayout,
} from './layout'
import { isSolidColliderVoxel } from './voxelMesher'
import type { MobileInputState } from './MobileControls'

export interface TeleportDetail {
  target: StationId | ChapterId
}

export const WORLD_TELEPORT_EVENT = 'pw:world-teleport'

interface PlayerControllerProps {
  layout: WorldLayout
  viewMode: ViewMode
  paused: boolean
  cinematic: boolean
  poseRef: React.MutableRefObject<PlayerPose>
  mobileInputRef: React.MutableRefObject<MobileInputState>
  raycastWorldRef: React.RefObject<THREE.Group | null>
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
  cinematic,
  poseRef,
  mobileInputRef,
  raycastWorldRef,
  focusedStationRef,
  onFocusChange,
  onInteractStation,
  onFloorChange,
}) => {
  const { camera, gl } = useThree()
  const hotbarSlot = useAppStore((s) => s.hotbarSlot)

  const velYRef = useRef<number>(0)
  const groundedRef = useRef<boolean>(true)
  const floorRef = useRef<Floor>('main')
  const walkPhaseRef = useRef<number>(0)
  const stepSoundTimerRef = useRef<number>(0)
  const raycastAccumRef = useRef<number>(0)
  const swingTimerRef = useRef<number>(0)
  const prevCinematicRef = useRef<boolean>(cinematic)

  const keysRef = useRef<Set<string>>(new Set())
  const fpRootRef = useRef<THREE.Group | null>(null)
  const fpArmPivotRef = useRef<THREE.Group | null>(null)

  const avatarGroupRef = useRef<THREE.Group | null>(null)
  const leftArmRef = useRef<THREE.Mesh | null>(null)
  const rightArmRef = useRef<THREE.Mesh | null>(null)
  const leftLegRef = useRef<THREE.Mesh | null>(null)
  const rightLegRef = useRef<THREE.Mesh | null>(null)

  const raycasterRef = useRef<THREE.Raycaster>(new THREE.Raycaster())
  const centerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))
  const pointerNdcRef = useRef<THREE.Vector2>(new THREE.Vector2(0, 0))

  const fpArmMaterials = React.useMemo(
    () => [
      new THREE.MeshBasicMaterial({ color: '#C99874', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#D8A882', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#EDC09B', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#A87B5B', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#DFB08C', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#DFB08C', depthTest: false }),
    ],
    [],
  )
  const fpCuffMaterials = React.useMemo(
    () => [
      new THREE.MeshBasicMaterial({ color: '#B47B04', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#CA8A04', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#FACC15', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#854D0E', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#EAB308', depthTest: false }),
      new THREE.MeshBasicMaterial({ color: '#EAB308', depthTest: false }),
    ],
    [],
  )
  useEffect(
    () => () => {
      fpArmMaterials.forEach((m) => m.dispose())
      fpCuffMaterials.forEach((m) => m.dispose())
    },
    [fpArmMaterials, fpCuffMaterials],
  )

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
    swingTimerRef.current = 0.24
    onInteractStation(id)
    if (id === 'trapdoor') {
      const targetPose = resolveTeleportPose(layout, 'trapdoor', floorRef.current)
      if (targetPose) applyTeleport(targetPose)
    }
  }

  const frozen = paused || cinematic
  const frozenRef = useRef(frozen)
  frozenRef.current = frozen
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const triggerRef = useRef(triggerStation)
  triggerRef.current = triggerStation
  const onFocusRef = useRef(onFocusChange)
  onFocusRef.current = onFocusChange

  // When leaving Title Screen (`cinematic: true -> false`), place player at outdoor spawn facing cabin door!
  useEffect(() => {
    if (prevCinematicRef.current && !cinematic) {
      applyTeleport(OUTDOOR_SPAWN)
    }
    prevCinematicRef.current = cinematic
  }, [cinematic])

  // Release pointer lock and halt movement whenever paused or cinematic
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
    window.addEventListener(WORLD_TELEPORT_EVENT, onTeleport)
    return () => window.removeEventListener(WORLD_TELEPORT_EVENT, onTeleport)
  }, [])

  // Keyboard + Mouse PointerLock / Drag-Look / Click-on-Station Raycast
  useEffect(() => {
    const dom = gl.domElement

    const onKeyDown = (e: KeyboardEvent) => {
      if (frozenRef.current) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

      if (e.code === 'KeyE' || e.code === 'Enter') {
        const focused = focusedStationRef.current
        if (focused) {
          e.preventDefault()
          triggerRef.current(focused)
        } else {
          swingTimerRef.current = 0.24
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
      if (frozenRef.current) return
      if (document.pointerLockElement !== dom) return
      poseRef.current.yaw -= e.movementX * 0.0022
      poseRef.current.pitch = Math.max(
        -1.35,
        Math.min(1.35, poseRef.current.pitch - e.movementY * 0.0022),
      )
    }

    const onPointerDown = (e: PointerEvent) => {
      if (frozenRef.current) return
      if (e.button !== 0 && e.pointerType === 'mouse') return

      if (document.pointerLockElement === dom) {
        swingTimerRef.current = 0.24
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
      poseRef.current.pitch = Math.max(-1.35, Math.min(1.35, poseRef.current.pitch - dy * sensitivity))
    }

    const onPointerUp = (e: PointerEvent) => {
      if (dragPointerId !== e.pointerId) return
      dragPointerId = null
      if (frozenRef.current) return

      if (travelPx < 8 && document.pointerLockElement !== dom) {
        swingTimerRef.current = 0.24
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
    const pose = poseRef.current

    // ── v2 Title Screen Panorama Orbit (`cinematic === true`, 1 rev per 90s) ──
    if (cinematic) {
      const angle = 0.44 + clock.getElapsedTime() * ((Math.PI * 2) / 90)
      const radius = 17.8
      camera.position.set(
        Math.sin(angle) * radius,
        4.6 + Math.sin(angle * 2) * 0.4,
        0.8 + Math.cos(angle) * radius,
      )
      camera.lookAt(0, 2.0, 0.2)
      if (fpRootRef.current) fpRootRef.current.visible = false
      if (avatarGroupRef.current) avatarGroupRef.current.visible = false
      return
    }

    const mobile = mobileInputRef.current
    let movingAmount = 0

    if (!paused) {
      if (mobile.lookDeltaX !== 0 || mobile.lookDeltaY !== 0) {
        pose.yaw -= mobile.lookDeltaX
        pose.pitch = Math.max(-1.35, Math.min(1.35, pose.pitch - mobile.lookDeltaY))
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
      const speed = sprinting ? 6.8 : 4.7

      const fwdX = -Math.sin(pose.yaw)
      const fwdZ = -Math.cos(pose.yaw)
      const rightX = Math.cos(pose.yaw)
      const rightZ = -Math.sin(pose.yaw)

      const desiredX = pose.x + (fwdX * forwardInput + rightX * strafeInput) * speed * dt
      const desiredZ = pose.z + (fwdZ * forwardInput + rightZ * strafeInput) * speed * dt

      const jumpPressed = keys.has('Space') || mobile.jumpQueued
      mobile.jumpQueued = false
      if (jumpPressed && groundedRef.current) {
        velYRef.current = 5.6
        groundedRef.current = false
      }

      const [nextX, nextZ] = resolvePlayerHorizontal(
        layout,
        pose.x,
        pose.z,
        desiredX,
        desiredZ,
        pose.y,
      )
      pose.x = nextX
      pose.z = nextZ

      const groundY = layout.sampleFloorY(pose.x, pose.z, pose.y)
      if (!groundedRef.current) {
        velYRef.current -= 17.5 * dt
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

      const detectedFloor = getFloorForY(pose.y)
      if (detectedFloor !== floorRef.current) {
        floorRef.current = detectedFloor
        onFloorChange(detectedFloor)
      }

      if (movingAmount > 0.08 && groundedRef.current) {
        walkPhaseRef.current += dt * (sprinting ? 12.5 : 9.2) * movingAmount
        stepSoundTimerRef.current += dt * (sprinting ? 2.6 : 1.95)
        if (stepSoundTimerRef.current >= 1) {
          stepSoundTimerRef.current = 0
          window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'footstep' }))
        }
      } else {
        stepSoundTimerRef.current = 0.7
      }
    }

    if (swingTimerRef.current > 0) {
      swingTimerRef.current = Math.max(0, swingTimerRef.current - dt)
    }

    // ── Camera Transform (1st vs 3rd Person) ──
    camera.rotation.order = 'YXZ'
    if (viewMode === 'first') {
      const bobY = movingAmount > 0.08 ? Math.sin(walkPhaseRef.current) * 0.032 * movingAmount : 0
      const bobX =
        movingAmount > 0.08 ? Math.cos(walkPhaseRef.current * 0.5) * 0.018 * movingAmount : 0
      camera.position.set(
        pose.x + Math.cos(pose.yaw) * bobX,
        pose.y + PLAYER_EYE_HEIGHT + bobY,
        pose.z - Math.sin(pose.yaw) * bobX,
      )
      camera.rotation.y = pose.yaw
      camera.rotation.x = pose.pitch
      camera.rotation.z = 0
    } else {
      const pivotX = pose.x
      const pivotY = pose.y + 1.48
      const pivotZ = pose.z
      const armPitch = Math.max(-0.55, Math.min(0.65, pose.pitch * 0.75))
      const backX = Math.sin(pose.yaw) * Math.cos(armPitch)
      const backY = Math.sin(-armPitch) + 0.24
      const backZ = Math.cos(pose.yaw) * Math.cos(armPitch)
      const len = Math.hypot(backX, backY, backZ) || 1
      const dirX = backX / len
      const dirY = backY / len
      const dirZ = backZ / len

      let safeDist = 3.1
      const steps = 12
      for (let i = 1; i <= steps; i++) {
        const d = (3.1 * i) / steps
        const tx = pivotX + dirX * d
        const ty = pivotY + dirY * d
        const tz = pivotZ + dirZ * d
        const vid = layout.grid.get(Math.floor(tx), Math.floor(ty), Math.floor(tz))
        if (isSolidColliderVoxel(vid)) {
          safeDist = Math.max(0.75, ((i - 1) * 3.1) / steps)
          break
        }
      }

      camera.position.set(
        pivotX + dirX * safeDist,
        pivotY + dirY * safeDist,
        pivotZ + dirZ * safeDist,
      )
      camera.lookAt(
        pivotX - Math.sin(pose.yaw) * 1.4,
        pivotY + Math.sin(pose.pitch) * 1.1,
        pivotZ - Math.cos(pose.yaw) * 1.4,
      )
    }

    // ── First-Person Lower-Right Blocky Hand / Held Item ──
    if (fpRootRef.current && fpArmPivotRef.current) {
      const showFp = !cinematic && viewMode === 'first'
      fpRootRef.current.visible = showFp
      if (showFp) {
        fpRootRef.current.position.copy(camera.position)
        fpRootRef.current.quaternion.copy(camera.quaternion)

        const walkBobX = Math.cos(walkPhaseRef.current * 0.5) * 0.018 * movingAmount
        const walkBobY = Math.abs(Math.sin(walkPhaseRef.current * 0.5)) * -0.024 * movingAmount
        const swingPhase =
          swingTimerRef.current > 0 ? Math.sin((swingTimerRef.current / 0.24) * Math.PI) : 0

        fpArmPivotRef.current.position.set(
          0.38 + walkBobX - swingPhase * 0.08,
          -0.34 + walkBobY - swingPhase * 0.05,
          -0.52 - swingPhase * 0.1,
        )
        fpArmPivotRef.current.rotation.set(
          0.38 - swingPhase * 0.75,
          -0.42 + swingPhase * 0.3,
          -0.18,
        )
      }
    }

    // ── Third-Person Original Blocky Avatar (UWaterloo-Gold Shirt) ──
    if (avatarGroupRef.current) {
      avatarGroupRef.current.visible = !cinematic && viewMode === 'third'
      avatarGroupRef.current.position.set(pose.x, pose.y, pose.z)
      avatarGroupRef.current.rotation.y = pose.yaw
      const swing =
        movingAmount > 0.05 ? Math.sin(walkPhaseRef.current * 0.7) * 0.58 * movingAmount : 0
      if (leftArmRef.current) leftArmRef.current.rotation.x = swing
      if (rightArmRef.current) rightArmRef.current.rotation.x = -swing
      if (leftLegRef.current) leftLegRef.current.rotation.x = -swing
      if (rightLegRef.current) rightLegRef.current.rotation.x = swing
    }

    // ── 20 Hz Station Focus Detection ──
    raycastAccumRef.current += dt
    if (raycastAccumRef.current >= 0.05) {
      raycastAccumRef.current = 0
      let nextFocused: StationId | null = null

      if (!paused && raycastWorldRef.current) {
        const rc = raycasterRef.current
        rc.far = viewMode === 'third' ? 8.2 : 5.2
        rc.setFromCamera(centerNdcRef.current, camera)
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

      if (!paused && !nextFocused) {
        const lookX = -Math.sin(pose.yaw)
        const lookZ = -Math.cos(pose.yaw)
        let bestScore = -Infinity
        for (const st of layout.stations) {
          if (st.floor !== floorRef.current) continue
          const dx = st.focusPos[0] - pose.x
          const dz = st.focusPos[2] - pose.z
          const dist = Math.hypot(dx, dz)
          if (dist > 3.2 || dist < 0.05) continue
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

  return (
    <>
      {/* 1st-Person Lower-Right 3D Shaded Blocky Hand / Held Item */}
      <group ref={fpRootRef} renderOrder={20}>
        <group ref={fpArmPivotRef}>
          {/* Classic 3D Face-Shaded Blocky Forearm + UWaterloo-Gold Cuff */}
          <mesh position={[0.04, -0.08, 0.12]} renderOrder={20} material={fpArmMaterials}>
            <boxGeometry args={[0.13, 0.13, 0.36]} />
          </mesh>
          <mesh position={[0.04, -0.08, 0.25]} renderOrder={21} material={fpCuffMaterials}>
            <boxGeometry args={[0.142, 0.142, 0.13]} />
          </mesh>

          {/* Compact Held Item Preview Based on Hotbar Slot (0: Book, 3: Oak Sign) */}
          {hotbarSlot === 0 && (
            <group position={[0.01, 0.01, -0.05]} rotation={[0.24, 0.35, -0.08]}>
              <mesh renderOrder={22}>
                <boxGeometry args={[0.11, 0.035, 0.14]} />
                <meshBasicMaterial color="#7C2D12" depthTest={false} />
              </mesh>
              <mesh position={[0.008, 0.018, 0]} renderOrder={23}>
                <boxGeometry args={[0.095, 0.018, 0.125]} />
                <meshBasicMaterial color="#F5E9C9" depthTest={false} />
              </mesh>
              <mesh position={[-0.052, 0.005, 0]} renderOrder={23}>
                <boxGeometry args={[0.016, 0.038, 0.142]} />
                <meshBasicMaterial color="#D97706" depthTest={false} />
              </mesh>
            </group>
          )}
          {hotbarSlot === 3 && (
            <mesh position={[0.01, 0.02, -0.05]} rotation={[0.1, 0.28, 0]} renderOrder={22}>
              <boxGeometry args={[0.14, 0.09, 0.024]} />
              <meshBasicMaterial color="#B8945F" depthTest={false} />
            </mesh>
          )}
        </group>
      </group>

      {/* 3rd-Person Original Blocky Avatar (UWaterloo-Gold Shirt, Charcoal Trousers) */}
      <group ref={avatarGroupRef} visible={viewMode === 'third' && !cinematic}>
        {/* Blocky Head */}
        <group position={[0, 1.44, 0]}>
          <mesh>
            <boxGeometry args={[0.44, 0.44, 0.44]} />
            <meshBasicMaterial color="#EDC09B" />
          </mesh>
          {/* Espresso Hair */}
          <mesh position={[0, 0.16, 0.01]}>
            <boxGeometry args={[0.46, 0.16, 0.46]} />
            <meshBasicMaterial color="#241B14" />
          </mesh>
          <mesh position={[0, 0.02, 0.19]}>
            <boxGeometry args={[0.46, 0.3, 0.1]} />
            <meshBasicMaterial color="#241B14" />
          </mesh>
          {/* Front Pixel Eyes + Glasses Rim (-Z front) */}
          <mesh position={[-0.1, 0.0, -0.225]}>
            <boxGeometry args={[0.07, 0.07, 0.02]} />
            <meshBasicMaterial color="#18181B" />
          </mesh>
          <mesh position={[0.1, 0.0, -0.225]}>
            <boxGeometry args={[0.07, 0.07, 0.02]} />
            <meshBasicMaterial color="#18181B" />
          </mesh>
        </group>

        {/* UWaterloo-Gold Shirt Torso + Black Trim */}
        <mesh position={[0, 0.96, 0]}>
          <boxGeometry args={[0.46, 0.54, 0.25]} />
          <meshBasicMaterial color="#EAB308" />
        </mesh>
        <mesh position={[0, 1.18, -0.13]}>
          <boxGeometry args={[0.2, 0.1, 0.02]} />
          <meshBasicMaterial color="#1C1917" />
        </mesh>
        <mesh position={[0, 0.72, 0]}>
          <boxGeometry args={[0.47, 0.07, 0.26]} />
          <meshBasicMaterial color="#1C1917" />
        </mesh>

        {/* Left & Right Arms (Gold Sleeves) */}
        <mesh ref={leftArmRef} position={[-0.33, 0.96, 0]}>
          <boxGeometry args={[0.18, 0.52, 0.2]} />
          <meshBasicMaterial color="#CA8A04" />
        </mesh>
        <mesh ref={rightArmRef} position={[0.33, 0.96, 0]}>
          <boxGeometry args={[0.18, 0.52, 0.2]} />
          <meshBasicMaterial color="#CA8A04" />
        </mesh>

        {/* Charcoal Trousers */}
        <mesh ref={leftLegRef} position={[-0.12, 0.36, 0]}>
          <boxGeometry args={[0.2, 0.68, 0.22]} />
          <meshBasicMaterial color="#374151" />
        </mesh>
        <mesh ref={rightLegRef} position={[0.12, 0.36, 0]}>
          <boxGeometry args={[0.2, 0.68, 0.22]} />
          <meshBasicMaterial color="#374151" />
        </mesh>
      </group>
    </>
  )
}
