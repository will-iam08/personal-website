import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import type { ChapterId, Floor, StationId, WorldProps } from '@/types/portfolio'
import { t, useAppStore } from '@/state'
import { createVoxelTexturePack } from './textures'
import { buildVoxelGeometries } from './voxelMesher'
import {
  computeWorldLayout,
  OUTDOOR_SPAWN,
  resolveTeleportPose,
  type PlayerPose,
} from './layout'
import { createInitialMobileInput, MobileControls } from './MobileControls'
import {
  PlayerController,
  WORLD_TELEPORT_EVENT,
  type TeleportDetail,
} from './PlayerController'
import { SkyAndEnvironment } from './SkyAndEnvironment'
import { StationsAndProps } from './StationsAndProps'

/** Imperative helper matching `src/state/world-events.ts` (`pw:world-teleport`). */
export function requestWorldTeleport(target: StationId | ChapterId): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<TeleportDetail>(WORLD_TELEPORT_EVENT, { detail: { target } }),
  )
}

function detectWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    return !!(
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')
    )
  } catch {
    return false
  }
}

interface ErrorBoundaryProps {
  fallback: React.ReactNode
  children: React.ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

class WorldErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  override render() {
    if (this.state.hasError) return this.props.fallback
    return this.props.children
  }
}

const AccessibleStationFallback: React.FC<
  Pick<WorldProps, 'content' | 'locale' | 'onFocusStation' | 'onInteract'> & {
    floor: Floor
    cinematic: boolean
    onToggleFloor: () => void
  }
> = ({ content, locale, floor, cinematic, onFocusStation, onInteract, onToggleFloor }) => {
  const bayProjects = content.projects.filter(
    (p) => p.chapter !== '00' && p.status !== 'under-excavation',
  )

  const mainButtons: Array<{ id: StationId; label: string }> = [
    { id: 'lectern', label: t(content.ui['station.lectern'], locale) || 'Lectern' },
    { id: 'resume-chest', label: t(content.ui['station.resumeChest'], locale) || 'Resume Chest' },
    { id: 'sign-wall', label: t(content.ui['station.signWall'], locale) || 'Sign Wall' },
    { id: 'contact-desk', label: t(content.ui['station.contactDesk'], locale) || 'Contact Desk' },
    { id: 'trapdoor', label: t(content.ui['station.trapdoor'], locale) || 'Trapdoor' },
  ]

  const basementButtons: Array<{ id: StationId; label: string }> = [
    ...bayProjects.map((p) => ({
      id: `bay:${p.id}` as StationId,
      label: `${p.chapter} · ${t(p.title, locale)}`,
    })),
    { id: 'tunnel', label: t(content.ui['station.tunnel'], locale) || '05 · Excavating' },
    { id: 'trapdoor', label: locale === 'zh' ? '↑ 返回小屋' : '↑ Back Upstairs' },
  ]

  const activeList = floor === 'main' ? mainButtons : basementButtons

  return (
    <div
      data-testid="voxel-world-fallback"
      style={{
        position: 'absolute',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: 'linear-gradient(180deg, #78A7FF 0%, #CFE4FF 65%, #64B030 65%, #4F9122 100%)',
        padding: 24,
      }}
    >
      {!cinematic && (
        <div
          style={{
            maxWidth: 620,
            width: '100%',
            padding: 16,
            background: '#C6C6C6',
            border: '2px solid #000000',
            boxShadow: 'inset 2px 2px 0 #FFFFFF, inset -2px -2px 0 #555555',
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            {activeList.map((btn) => (
              <button
                key={`${floor}-${btn.id}`}
                type="button"
                data-station={btn.id}
                onMouseEnter={() => onFocusStation(btn.id)}
                onMouseLeave={() => onFocusStation(null)}
                onFocus={() => onFocusStation(btn.id)}
                onBlur={() => onFocusStation(null)}
                onClick={() => {
                  onInteract(btn.id)
                  if (btn.id === 'trapdoor') onToggleFloor()
                }}
                style={{
                  padding: '8px 12px',
                  background: '#8B8B8B',
                  border: '2px solid #000000',
                  boxShadow: 'inset 2px 2px 0 #FFFFFF, inset -2px -2px 0 #555555',
                  color: '#FFFFFF',
                  textShadow: '2px 2px 0 #3F3F3F',
                  fontFamily: '"Fusion Pixel", "Silkscreen", monospace',
                  fontSize: 12,
                  cursor: 'pointer',
                }}
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export const World: React.FC<WorldProps> = ({
  content,
  locale,
  viewMode,
  paused,
  signs,
  onFocusStation,
  onInteract,
  onFloorChange,
  onReady,
  cinematic = false,
}) => {
  const storeIsTouch = useAppStore((s) => s.isTouch)
  const [touchDetected, setTouchDetected] = useState<boolean>(storeIsTouch)
  const [focusedStation, setFocusedStation] = useState<StationId | null>(null)
  const [currentFloor, setCurrentFloor] = useState<Floor>('main')
  const [webglAvailable] = useState<boolean>(() => detectWebGLSupport())

  const pack = useMemo(() => createVoxelTexturePack(), [])
  useEffect(() => () => pack.dispose(), [pack])

  const layout = useMemo(() => computeWorldLayout(content), [content])

  const meshed = useMemo(
    () => buildVoxelGeometries(layout.grid, layout.foliage),
    [layout],
  )
  useEffect(() => () => meshed.dispose(), [meshed])

  const playerPoseRef = useRef<PlayerPose>({ ...OUTDOOR_SPAWN })
  const mobileInputRef = useRef(createInitialMobileInput())
  const raycastWorldRef = useRef<THREE.Group | null>(null)
  const focusedStationRef = useRef<StationId | null>(null)
  const readyFiredRef = useRef<boolean>(false)

  const fireReadyOnce = useCallback(() => {
    if (readyFiredRef.current) return
    readyFiredRef.current = true
    onReady?.()
  }, [onReady])

  useEffect(() => {
    if (!webglAvailable) {
      fireReadyOnce()
      return
    }
    const timer = window.setTimeout(fireReadyOnce, 300)
    return () => window.clearTimeout(timer)
  }, [fireReadyOnce, webglAvailable])

  const handleFocusChange = useCallback(
    (id: StationId | null) => {
      setFocusedStation(id)
      onFocusStation(id)
    },
    [onFocusStation],
  )

  const handleFloorChange = useCallback(
    (floor: Floor) => {
      setCurrentFloor(floor)
      onFloorChange?.(floor)
    },
    [onFloorChange],
  )

  const handleInteractStation = useCallback(
    (id: StationId) => {
      onInteract(id)
    },
    [onInteract],
  )

  const handleMobileInteract = useCallback(() => {
    const active = focusedStationRef.current
    if (!active) return
    onInteract(active)
    if (active === 'trapdoor') {
      const nextPose = resolveTeleportPose(layout, 'trapdoor', currentFloor)
      if (nextPose) requestWorldTeleport('trapdoor')
    }
  }, [currentFloor, layout, onInteract])

  const fallbackNode = (
    <AccessibleStationFallback
      content={content}
      locale={locale}
      floor={currentFloor}
      cinematic={cinematic}
      onFocusStation={handleFocusChange}
      onInteract={handleInteractStation}
      onToggleFloor={() => handleFloorChange(currentFloor === 'main' ? 'basement' : 'main')}
    />
  )

  return (
    <div
      data-testid="voxel-world"
      data-floor={currentFloor}
      data-view-mode={viewMode}
      data-paused={String(paused)}
      data-cinematic={String(cinematic)}
      data-focused-station={focusedStation ?? ''}
      onTouchStart={() => {
        if (!touchDetected) setTouchDetected(true)
      }}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        background: '#9CC2FF',
        touchAction: 'none',
        userSelect: 'none',
        overflow: 'hidden',
      }}
    >
      {webglAvailable ? (
        <WorldErrorBoundary fallback={fallbackNode}>
          <Canvas
            dpr={[1, 1.75]}
            camera={{ fov: 70, near: 0.1, far: 110, position: [7.5, 4.6, 16.5] }}
            gl={{ antialias: false, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              gl.setClearColor('#9CC2FF', 1)
              fireReadyOnce()
            }}
          >
            {/* Distance Fog in Pale Horizon Sky Color (only kicks in far across island edges) */}
            <fog attach="fog" args={['#C8E0FF', 26, 64]} />

            <SkyAndEnvironment torches={layout.torches} />

            {/* Raycastable World Group: Merged Opaque Voxels (1 draw call!) + Stations */}
            <group ref={raycastWorldRef}>
              <mesh geometry={meshed.opaqueGeo}>
                <meshBasicMaterial map={pack.atlas} vertexColors />
              </mesh>

              <StationsAndProps
                pack={pack}
                layout={layout}
                content={content}
                locale={locale}
                signs={signs}
                focusedStation={focusedStation}
                playerPoseRef={playerPoseRef}
              />
            </group>

            {/* Alpha-Cutout Leaves & Glass Panes (1 draw call!) */}
            <mesh geometry={meshed.cutoutGeo}>
              <meshBasicMaterial
                map={pack.atlas}
                vertexColors
                alphaTest={0.5}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* Translucent Pond Water (1 draw call!) */}
            <mesh geometry={meshed.waterGeo}>
              <meshBasicMaterial
                map={pack.atlas}
                vertexColors
                transparent
                opacity={0.8}
              />
            </mesh>

            {/* Merged Crossed-Quad Tall Grass & Flowers (1 draw call!) */}
            <mesh geometry={meshed.foliageGeo}>
              <meshBasicMaterial
                map={pack.props.foliageAtlas}
                vertexColors
                alphaTest={0.5}
              />
            </mesh>

            <PlayerController
              layout={layout}
              viewMode={viewMode}
              paused={paused}
              cinematic={cinematic}
              poseRef={playerPoseRef}
              mobileInputRef={mobileInputRef}
              raycastWorldRef={raycastWorldRef}
              focusedStationRef={focusedStationRef}
              onFocusChange={handleFocusChange}
              onInteractStation={handleInteractStation}
              onFloorChange={handleFloorChange}
            />
          </Canvas>
        </WorldErrorBoundary>
      ) : (
        fallbackNode
      )}

      <MobileControls
        inputRef={mobileInputRef}
        visible={touchDetected || storeIsTouch}
        paused={paused}
        cinematic={cinematic}
        locale={locale}
        uiStrings={content.ui}
        focusedStation={focusedStation}
        onInteractFocused={handleMobileInteract}
      />
    </div>
  )
}
