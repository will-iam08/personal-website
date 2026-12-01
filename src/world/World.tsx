import React, { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import type { ChapterId, Floor, StationId, WorldProps } from '@/types/portfolio'
import { t, useAppStore } from '@/state'
import { createVoxelTextureAtlas } from './textures'
import { computeWorldLayout, resolveTeleportPose } from './layout'
import { createInitialMobileInput, MobileControls } from './MobileControls'
import {
  PlayerController,
  WORLD_TELEPORT_EVENT,
  type TeleportDetail,
} from './PlayerController'
import { FortressCabin } from './FortressCabin'
import { RedstoneBasement } from './RedstoneBasement'

/** Imperative helper so App/UI can optionally teleport the player (e.g. "Visit Bay" in Book Mode). */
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

/** Single draw-call starfield visible through Fortress Cabin windows. */
const NightSkyStars: React.FC = () => {
  const starGeo = useMemo(() => {
    const count = 140
    const positions = new Float32Array(count * 3)
    let seed = 42
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 4294967296
    }
    for (let i = 0; i < count; i++) {
      const theta = nextRand() * Math.PI * 2
      const y = 4 + nextRand() * 18
      const r = 18 + nextRand() * 14
      positions[i * 3] = Math.cos(theta) * r
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = Math.sin(theta) * r
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return geo
  }, [])

  useEffect(() => {
    return () => starGeo.dispose()
  }, [starGeo])

  return (
    <points geometry={starGeo}>
      <pointsMaterial color="#fef9c3" size={0.18} sizeAttenuation />
    </points>
  )
}

/** Interactive Accessible Fallback when WebGL is disabled (e.g. restricted headless CI). */
const AccessibleStationFallback: React.FC<
  Pick<WorldProps, 'content' | 'locale' | 'onFocusStation' | 'onInteract'> & {
    floor: Floor
    onToggleFloor: () => void
  }
> = ({ content, locale, floor, onFocusStation, onInteract, onToggleFloor }) => {
  const bayProjects = content.projects.filter(
    (p) => p.chapter !== '00' && p.status !== 'under-excavation',
  )

  const mainButtons: Array<{ id: StationId; label: string }> = [
    { id: 'lectern', label: t(content.ui['station.lectern'], locale) || 'Lectern (目录)' },
    { id: 'resume-chest', label: t(content.ui['station.resumeChest'], locale) || 'Resume Chest' },
    { id: 'sign-wall', label: t(content.ui['station.signWall'], locale) || 'Sign Wall' },
    { id: 'contact-desk', label: t(content.ui['station.contactDesk'], locale) || 'Contact Desk' },
    { id: 'trapdoor', label: t(content.ui['station.trapdoor'], locale) || 'Basement Trapdoor' },
  ]

  const basementButtons: Array<{ id: StationId; label: string }> = [
    ...bayProjects.map((p) => ({
      id: `bay:${p.id}` as StationId,
      label: `${p.chapter} · ${t(p.title, locale)}`,
    })),
    { id: 'tunnel', label: t(content.ui['station.tunnel'], locale) || '05 · Under Excavation' },
    { id: 'trapdoor', label: locale === 'zh' ? '⬆️ 返回一层大厅' : '⬆️ Return Upstairs' },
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
        background: 'radial-gradient(circle at 50% 35%, #232738 0%, #0d101b 75%)',
        color: '#f8fafc',
        padding: 24,
      }}
    >
      <div style={{ maxWidth: 640, width: '100%', textAlign: 'center' }}>
        <p
          style={{
            fontFamily: '"Silkscreen", "Press Start 2P", monospace',
            fontSize: 13,
            color: '#fbbf24',
            marginBottom: 16,
          }}
        >
          {floor === 'main'
            ? locale === 'zh'
              ? '🏰 要塞一层大厅 (2D 交互视图)'
              : '🏰 Stronghold Main Hall (Interactive Map)'
            : locale === 'zh'
              ? '⚡ 地下红石工程实验室 (2D 交互视图)'
              : '⚡ Redstone Engineering Basement (Interactive Map)'}
        </p>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 10,
          }}
        >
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
                padding: '10px 14px',
                borderRadius: 8,
                border: '2px solid #f59e0b',
                background: '#181c2a',
                color: '#f8fafc',
                fontFamily: '"Noto Sans SC", "Inter", sans-serif',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>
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
}) => {
  const storeIsTouch = useAppStore((s) => s.isTouch)
  const [touchDetected, setTouchDetected] = useState<boolean>(storeIsTouch)
  const [focusedStation, setFocusedStation] = useState<StationId | null>(null)
  const [currentFloor, setCurrentFloor] = useState<Floor>('main')
  const [webglAvailable] = useState<boolean>(() => detectWebGLSupport())

  const atlas = useMemo(() => createVoxelTextureAtlas(), [])
  useEffect(() => {
    return () => atlas.dispose()
  }, [atlas])

  const layout = useMemo(() => computeWorldLayout(content), [content])

  const mobileInputRef = useRef(createInitialMobileInput())
  const stationsGroupRef = useRef<THREE.Group | null>(null)
  const focusedStationRef = useRef<StationId | null>(null)
  const readyFiredRef = useRef<boolean>(false)

  const fireReadyOnce = useCallback(() => {
    if (readyFiredRef.current) return
    readyFiredRef.current = true
    onReady?.()
  }, [onReady])

  // Guarantee onReady fires even if WebGL is unavailable or tab is throttled
  useEffect(() => {
    if (!webglAvailable) {
      fireReadyOnce()
      return
    }
    const timer = window.setTimeout(fireReadyOnce, 350)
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
      if (nextPose) {
        requestWorldTeleport('trapdoor')
      }
    }
  }, [currentFloor, layout, onInteract])

  const fallbackNode = (
    <AccessibleStationFallback
      content={content}
      locale={locale}
      floor={currentFloor}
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
        background: '#0d101b',
        touchAction: 'none',
        userSelect: 'none',
        overflow: 'hidden',
      }}
    >
      {webglAvailable ? (
        <WorldErrorBoundary fallback={fallbackNode}>
          <Canvas
            shadows
            dpr={[1, 1.75]}
            camera={{ fov: 68, near: 0.12, far: 72, position: [0, 1.62, 4.5] }}
            gl={{ antialias: false, powerPreference: 'high-performance' }}
            onCreated={({ gl }) => {
              gl.setClearColor('#0d101b', 1)
              fireReadyOnce()
            }}
          >
            <fogExp2 attach="fog" args={['#0d101b', 0.022]} />

            {/* Crisp Voxel Global + Local Lighting Rig (low draw-call / shadow cost) */}
            <ambientLight intensity={0.95} color="#dbeafe" />
            <hemisphereLight args={['#fef3c7', '#1e1b4b', 0.72]} />
            <directionalLight
              position={[6, 11, 8]}
              intensity={1.1}
              color="#fde68a"
              castShadow
              shadow-mapSize-width={1024}
              shadow-mapSize-height={1024}
              shadow-camera-near={1}
              shadow-camera-far={28}
              shadow-camera-left={-9}
              shadow-camera-right={9}
              shadow-camera-top={9}
              shadow-camera-bottom={-9}
            />

            {/* Main Hall Warm Lantern & Hearth Point Lights */}
            <pointLight position={[0, 3.5, -0.6]} intensity={2.6} distance={11} decay={2} color="#fbbf24" />
            <pointLight position={[5.5, 1.4, 1.2]} intensity={2.1} distance={8.5} decay={2} color="#ff6b2b" />
            <pointLight position={[0, 1.6, -5.6]} intensity={2.0} distance={9.5} decay={2} color="#f97316" />

            {/* Redstone Basement Gallery Lights */}
            <pointLight position={[0, -1.3, -17.5]} intensity={2.6} distance={15} decay={2} color="#fed7aa" />
            <pointLight position={[0, -1.3, -24.5]} intensity={2.5} distance={15} decay={2} color="#fca5a5" />
            <pointLight
              position={[0, -2.0, layout.tunnelZ + 1.2]}
              intensity={1.9}
              distance={10}
              decay={2}
              color="#f59e0b"
            />

            <NightSkyStars />

            <group ref={stationsGroupRef}>
              <FortressCabin
                atlas={atlas}
                content={content}
                locale={locale}
                signs={signs}
                focusedStation={focusedStation}
              />
              <RedstoneBasement
                atlas={atlas}
                layout={layout}
                content={content}
                locale={locale}
                focusedStation={focusedStation}
              />
            </group>

            <PlayerController
              layout={layout}
              viewMode={viewMode}
              paused={paused}
              mobileInputRef={mobileInputRef}
              stationsGroupRef={stationsGroupRef}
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
        locale={locale}
        uiStrings={content.ui}
        focusedStation={focusedStation}
        onInteractFocused={handleMobileInteract}
      />
    </div>
  )
}
