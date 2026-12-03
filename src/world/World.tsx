import './bootHook'
import { QA_HOOKS } from '@/state/qa'
import React, { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import type { ChapterId, Floor, Screen, StationId, WorldProps } from '@/types/portfolio'
import { t, useAppStore } from '@/state'
import { createProjectShowcaseController } from './textures'
import { setMaxAnisotropy } from './texQuality'
import { setLoaderRenderer } from './gltfLoader'
import {
  computeWorldLayout,
  ROOFTOP_SPAWN,
  type PlayerPose,
} from './layout'
import { createInitialMobileInput, MobileControls } from './MobileControls'
import {
  PlayerController,
  WORLD_TELEPORT_EVENT,
  type TeleportDetail,
} from './PlayerController'
import { StationOpening } from './opening/StationOpening'
import { LabTowerAndStations } from './LabTowerAndStations'
import { LabNpcs } from './LabNpcs'
import { ElevatorCab, type RideState } from './ElevatorRide'
import { ElevatorPanel } from './ElevatorPanel'
import { LookOverlay } from './LookOverlay'
import { ObservatoryL2, ObservatoryOverlay } from './ObservatoryL2'
import { loadLabModel, type LabData } from './labModel'
import { useLabReached } from './lazyGate'
import { dprFor, quality } from './quality'
import { QualityGovernor } from './QualityGovernor'
import { frameGpu } from './opening/PostFx'
import { d03Enabled } from './opening/district03'
import { d03Placed, loadD03 } from './opening/District03Building'

/** GPU name for the first quality guess (Chrome gives the real name; Safari/Firefox give a generic one, which maps to a safe tier). */
function rendererName(gl: THREE.WebGLRenderer): string {
  try {
    const ctx = gl.getContext()
    const dbg = ctx.getExtension('WEBGL_debug_renderer_info')
    return String(dbg ? ctx.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER))
  } catch {
    return ''
  }
}

/** canvas pixel ratio from the quality tier and the window size (re-evaluated on resize / tier change) */
function useQualityDpr(): number {
  const calc = () => dprFor(quality.spec, window.innerWidth, window.innerHeight, window.devicePixelRatio || 1)
  const [dpr, setDpr] = useState(calc)
  useEffect(() => {
    const upd = () => setDpr(calc())
    const off = quality.subscribe(upd)
    window.addEventListener('resize', upd)
    return () => {
      off()
      window.removeEventListener('resize', upd)
    }
  }, [])
  return dpr
}

/** Imperative helper matching `src/state/world-events.ts` (`pw:world-teleport`). */
export function requestWorldTeleport(target: StationId | ChapterId): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(
    new CustomEvent<TeleportDetail>(WORLD_TELEPORT_EVENT, { detail: { target } }),
  )
}

// cached: a render that suspends before it commits runs useState initialisers again, and every probe canvas holds a WebGL context
let webglSupport: boolean | undefined
function detectWebGLSupport(): boolean {
  if (webglSupport !== undefined) return webglSupport
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const gl = (canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null
    webglSupport = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext() // free the probe context right away
  } catch {
    webglSupport = false
  }
  return webglSupport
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
    screen: Screen
    onToggleFloor: () => void
  }
> = ({ content, locale, floor, screen, onFocusStation, onInteract, onToggleFloor }) => {
  const bayProjects = content.projects.filter(
    (p) => p.chapter !== '00' && p.status !== 'under-excavation',
  )

  const mainButtons: Array<{ id: StationId; label: string }> = [
    { id: 'project-screen', label: locale === 'zh' ? '项目大屏' : 'Project Screen' },
    { id: 'skills', label: locale === 'zh' ? '技能全息图' : 'Skills Hologram' },
    { id: 'hobbies', label: locale === 'zh' ? '兴趣 · 电影' : 'Hobbies · Film' },
    { id: 'gym', label: locale === 'zh' ? '健身' : 'Gym' },
    { id: 'hiking', label: locale === 'zh' ? '爬山' : 'Hiking' },
    { id: 'tennis', label: locale === 'zh' ? '网球街机' : 'Tennis Arcade' },
    { id: 'bench', label: locale === 'zh' ? '电子工作台' : 'Electronics Bench' },
    { id: 'awards', label: locale === 'zh' ? '奖项休息区' : 'Awards Lounge' },
    { id: 'sign-wall', label: t(content.ui['station.signWall'], locale) || 'Sign Wall' },
    { id: 'lectern', label: t(content.ui['station.lectern'], locale) || 'Lab Terminal' },
    { id: 'resume-chest', label: t(content.ui['station.resumeChest'], locale) || 'Resume Locker' },
    { id: 'contact-desk', label: t(content.ui['station.contactDesk'], locale) || 'Comms Terminal' },
    { id: 'trapdoor', label: t(content.ui['station.trapdoor'], locale) || 'Lab Elevator' },
  ]

  const basementButtons: Array<{ id: StationId; label: string }> = [
    ...bayProjects.map((p) => ({
      id: `bay:${p.id}` as StationId,
      label: `${p.chapter} · ${t(p.title, locale)}`,
    })),
    { id: 'tunnel', label: t(content.ui['station.tunnel'], locale) || '05 · Under Construction' },
    { id: 'trapdoor', label: locale === 'zh' ? '↑ 返回主层实验室' : '↑ Main Lab' },
  ]

  const activeList = floor === 'basement' ? basementButtons : mainButtons

  return (
    <div
      data-testid="voxel-world-fallback"
      style={{
        position: 'absolute',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        background: 'linear-gradient(180deg, #03040a 0%, #0d0a28 58%, #2c1048 100%)',
        padding: 24,
      }}
    >
      {screen === 'play' && (
        <div
          style={{
            maxWidth: 680,
            width: '100%',
            padding: 18,
            background: 'rgba(10, 15, 30, 0.9)',
            boxShadow: 'inset 0 0 0 2px #00e5ff, 0 0 24px rgba(0, 229, 255, 0.22)',
            clipPath:
              'polygon(12px 0, 100% 0, 100% calc(100% - 12px), calc(100% - 12px) 100%, 0 100%, 0 12px)',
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
                  padding: '9px 13px',
                  background: '#05060d',
                  border: 0,
                  boxShadow: 'inset 0 0 0 2px #1b2a44',
                  color: '#d8f6ff',
                  fontFamily: '"Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif',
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
  paused,
  signs,
  onFocusStation,
  onNearStation,
  onNearNpc,
  onInteract,
  onFloorChange,
  onReady,
  cinematic = false,
  screen: screenProp,
  skipNonce = 0,
  onTransitionEnd,
  onBoardingAsk,
  onCaption,
  boardingChoice = null,
}) => {
  const screen: Screen = screenProp ?? (cinematic ? 'title' : 'play')
  const storeIsTouch = useAppStore((s) => s.isTouch)
  // lab-only models (NPCs) mount on the first arrival in the lab, not on the title screen
  const labReached = useLabReached()
  const storeProjectIndex = useAppStore((s) => s.projectIndex)
  const [touchDetected, setTouchDetected] = useState<boolean>(storeIsTouch)
  const [focusedStation, setFocusedStation] = useState<StationId | null>(null)
  const [nearStation, setNearStation] = useState<StationId | null>(null)
  const [currentFloor, setCurrentFloor] = useState<Floor>('rooftop')
  const [flashOpacity, setFlashOpacity] = useState<number>(0)
  const [webglAvailable] = useState<boolean>(() => detectWebGLSupport())

  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      : false,
  )
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (!mq) return
    const onChange = () => setReducedMotion(mq.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  // optional authored lab (public/models/lab.glb); until/unless it loads the procedural lab is used
  const [lab, setLab] = useState<LabData | null>(null)
  useEffect(() => {
    let alive = true
    void loadLabModel().then((l) => {
      if (alive && l) setLab(l)
    })
    return () => {
      alive = false
    }
  }, [])
  const layout = useMemo(() => computeWorldLayout(content, lab), [content, lab])
  const projectShowcase = useMemo(
    () =>
      createProjectShowcaseController(content, (nextIdx) => {
        if (useAppStore.getState().projectIndex !== nextIdx) {
          useAppStore.getState().setProjectIndex(nextIdx)
        }
      }),
    [content],
  )
  useEffect(() => () => projectShowcase.dispose(), [projectShowcase])

  // Sync store projectIndex -> 3D project screen canvas (when InfoPanel PREV/NEXT is clicked)
  useEffect(() => {
    projectShowcase.setIndex(storeProjectIndex)
  }, [projectShowcase, storeProjectIndex])

  const dpr = useQualityDpr()
  const playerPoseRef = useRef<PlayerPose>({ ...ROOFTOP_SPAWN })
  if (QA_HOOKS) (window as unknown as Record<string, unknown>).__pose = playerPoseRef
  const camZRef = useRef<number>(170)
  const rainStretchRef = useRef<number>(1)
  const mobileInputRef = useRef(createInitialMobileInput())
  const raycastWorldRef = useRef<THREE.Group | null>(null)
  const focusedStationRef = useRef<StationId | null>(null)
  const nearStationRef = useRef<StationId | null>(null)
  const rideRef = useRef<RideState | null>(null)
  if (QA_HOOKS) (window as unknown as Record<string, unknown>).__ride = rideRef
  const rideFadeRef = useRef<HTMLDivElement | null>(null)
  const readyFiredRef = useRef<boolean>(false)
  const flashTimerRef = useRef<number | null>(null)

  const fireReadyOnce = useCallback(() => {
    if (readyFiredRef.current) return
    readyFiredRef.current = true
    onReady?.()
  }, [onReady])
  // the station models are in; with District 03 on, also wait until its tower is in the scene, so the transit loader counts its
  // download and the first prewarm after ready compiles it (nothing loads or compiles mid-flight)
  const onModelsReady = useCallback(() => {
    void d03Placed().then(fireReadyOnce)
  }, [fireReadyOnce])

  useEffect(() => {
    if (webglAvailable && d03Enabled()) void loadD03() // start with the other models, not when the city mounts
  }, [webglAvailable])

  useEffect(() => {
    if (!webglAvailable) {
      fireReadyOnce()
      return
    }
    // models normally report ready; this is only a safety net if loading stalls
    const timer = window.setTimeout(fireReadyOnce, 8000)
    return () => window.clearTimeout(timer)
  }, [fireReadyOnce, webglAvailable])

  useEffect(() => {
    if (webglAvailable) return
    if (screen === 'entering') onTransitionEnd?.('play')
    else if (screen === 'leaving') onTransitionEnd?.('title')
  }, [onTransitionEnd, screen, webglAvailable])

  const triggerAirlockFlash = useCallback(() => {
    if (reducedMotion) return
    setFlashOpacity(0.75)
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current)
    }
    flashTimerRef.current = window.setTimeout(() => {
      setFlashOpacity(0)
      flashTimerRef.current = null
    }, 180)
  }, [reducedMotion])

  useEffect(
    () => () => {
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current)
    },
    [],
  )

  const handleFocusChange = useCallback(
    (id: StationId | null) => {
      setFocusedStation(id)
      onFocusStation(id)
    },
    [onFocusStation],
  )

  const handleNearChange = useCallback(
    (id: StationId | null) => {
      setNearStation(id)
      onNearStation?.(id)
    },
    [onNearStation],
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
      if (id === 'project-screen') {
        projectShowcase.advance(1)
      }
      onInteract(id)
    },
    [onInteract, projectShowcase],
  )

  const handleMobileInteract = useCallback(() => {
    window.dispatchEvent(new CustomEvent('pw:world-primary-interact'))
  }, [])

  const fallbackNode = (
    <AccessibleStationFallback
      content={content}
      locale={locale}
      floor={currentFloor}
      screen={screen}
      onFocusStation={handleFocusChange}
      onInteract={handleInteractStation}
      onToggleFloor={() => handleFloorChange(currentFloor === 'basement' ? 'main' : 'basement')}
    />
  )

  return (
    <div
      data-testid="voxel-world"
      data-floor={currentFloor}
      data-screen={screen}
      data-view-mode="first"
      data-paused={String(paused)}
      data-cinematic={String(screen !== 'play')}
      data-focused-station={focusedStation ?? ''}
      data-near-station={nearStation ?? ''}
      onTouchStart={() => {
        if (!touchDetected) setTouchDetected(true)
      }}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: 0,
        background: '#05060d',
        touchAction: 'none',
        userSelect: 'none',
        overflow: 'hidden',
      }}
    >
      {webglAvailable ? (
        <WorldErrorBoundary fallback={fallbackNode}>
          <Canvas
            // Realistic pipeline, ACES + sRGB out (PostFx). Pixel ratio, MSAA and bloom size follow the quality tier (quality.ts).
            dpr={dpr}
            camera={{ fov: 56, near: 0.25, far: 1500, position: [0, 8, 170] }}
            gl={{ antialias: false, powerPreference: 'high-performance' }}
            style={{ width: '100%', height: '100%' }}
            onCreated={({ gl, scene }) => {
              gl.setClearColor('#05060d', 1)
              gl.outputColorSpace = 'srgb'
              setMaxAnisotropy(gl)
              setLoaderRenderer(gl) // KTX2 transcoder target formats; starts the decoder downloads in a compressed build
              quality.init(rendererName(gl))
              // dev-only: lets tests/v5-flow.mjs read renderer.info (draw calls, textures)
              if (QA_HOOKS) Object.assign(window as unknown as Record<string, unknown>, { __renderer: gl, __scene: scene, __quality: quality, __frameGpu: frameGpu })
            }}
          >
            <Suspense fallback={null}>
              <StationOpening
                content={content}
                projectShowcase={projectShowcase}
                screen={screen}
                skipNonce={skipNonce}
                boardingChoice={boardingChoice}
                reducedMotion={reducedMotion}
                poseRef={playerPoseRef}
                labBaked={!!lab?.baked}
                labPresent={!!lab}
                labLights={lab?.lights}
                onModelsReady={onModelsReady}
                onBoardingAsk={onBoardingAsk}
                onCaption={onCaption}
                onTransitionEnd={onTransitionEnd}
              />
            </Suspense>

            <group ref={raycastWorldRef}>
              <LabTowerAndStations
                layout={layout}
                lab={lab}
                content={content}
                projectShowcase={projectShowcase}
                locale={locale}
                screen={screen}
                signs={signs}
                focusedStation={focusedStation}
                nearStation={nearStation}
                reducedMotion={reducedMotion}
              />
            </group>

            {labReached && <Suspense fallback={null}>
            <LabNpcs
              content={content}
              locale={locale}
              active={screen === 'play'}
              reducedMotion={reducedMotion}
              poseRef={playerPoseRef}
              onNearNpc={onNearNpc}
              npcPaths={lab?.npcPaths}
              humanScale={!!lab}
              rideRef={rideRef}
            />
            </Suspense>}

            <ElevatorCab rideRef={rideRef} reducedMotion={reducedMotion} />
            <ObservatoryL2 poseRef={playerPoseRef} screen={screen} reducedMotion={reducedMotion} rideRef={rideRef} />

            <QualityGovernor />
            <PlayerController
              layout={layout}
              screen={screen}
              skipNonce={skipNonce}
              reducedMotion={reducedMotion}
              paused={paused}
              poseRef={playerPoseRef}
              camZRef={camZRef}
              rainStretchRef={rainStretchRef}
              mobileInputRef={mobileInputRef}
              raycastWorldRef={raycastWorldRef}
              focusedStationRef={focusedStationRef}
              nearStationRef={nearStationRef}
              rideRef={rideRef}
              rideFadeRef={rideFadeRef}
              onFocusChange={handleFocusChange}
              onNearChange={handleNearChange}
              onInteractStation={handleInteractStation}
              onFloorChange={handleFloorChange}
              onAirlockFlash={triggerAirlockFlash}
              onTransitionEnd={onTransitionEnd}
            />
          </Canvas>

          {/* Radial vignette (v4 realistic-lite: no heavy scanlines) */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background:
                'radial-gradient(ellipse at center, transparent 60%, rgba(0, 0, 0, 0.62) 100%)',
            }}
          />

          <LookOverlay locale={locale} />
          <ElevatorPanel locale={locale} />
          <ObservatoryOverlay locale={locale} reducedMotion={reducedMotion} />

          {/* Elevator Ride Transition Veil */}
          <div
            ref={rideFadeRef}
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background: '#04070e',
              opacity: 0,
              transition: 'opacity 0.24s ease-out',
            }}
          />

          {/* Airlock Doorway Flash Overlay */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              background: '#bff6ff',
              opacity: flashOpacity,
              transition: 'opacity 0.22s ease-out',
            }}
          />
        </WorldErrorBoundary>
      ) : (
        fallbackNode
      )}

      <MobileControls
        inputRef={mobileInputRef}
        visible={touchDetected || storeIsTouch}
        paused={paused}
        screen={screen}
        locale={locale}
        uiStrings={content.ui}
        focusedStation={focusedStation}
        nearStation={nearStation}
        onInteractFocused={handleMobileInteract}
      />
    </div>
  )
}
