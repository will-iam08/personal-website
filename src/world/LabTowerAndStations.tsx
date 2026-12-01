import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Locale, PortfolioContent, Screen, Sign, StationId } from '@/types/portfolio'
import { baySigns, stationSigns } from '@/content'
import {
  buildMergedBufferGeometry,
  createBayMonitorTexture,
  createCityViewportTexture,
  createGeoBuffers,
  createHazardBannerTexture,
  createHoloLabelTexture,
  createProjectHailMaryPosterTexture,
  createSignalShardTexture,
  createWindowGridTexture,
  hexToUnitRgb,
  makePixelCanvasTexture,
  pushBox,
  scaleRgb,
  type ProjectShowcaseController,
  type RGB,
} from './textures'
import { BASEMENT_Y, LAB_DOOR_Z, ROOF_Y, type BayPlacement, type WorldLayout } from './layout'

const SEED_SIGNS: Sign[] = [
  {
    id: 'seed-1',
    author: 'will.li',
    message: 'SIGNAL LINK LIVE // inspect racks in B1.',
    createdAt: '2026-12-01',
  },
  {
    id: 'seed-2',
    author: 'uwaterloo.ece',
    message: 'Firmware + full-stack telemetry online.',
    createdAt: '2026-12-01',
  },
  {
    id: 'seed-3',
    author: 'recruiter',
    message: 'Clean starship lab & live telemetry!',
    createdAt: '2026-12-01',
  },
]

/** Glowing Neon Wireframe Outline Box + Floor Pad when a station is focused/hovered. */
const StationFocusOutline: React.FC<{
  active: boolean
  size: [number, number, number]
  offset?: [number, number, number]
  color?: string
}> = ({ active, size, offset = [0, size[1] / 2, 0], color = '#00e5ff' }) => {
  const edgesGeo = useMemo(
    () => new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], size[1], size[2])),
    [size[0], size[1], size[2]],
  )
  useEffect(() => () => edgesGeo.dispose(), [edgesGeo])

  if (!active) return null

  return (
    <group position={offset}>
      <lineSegments geometry={edgesGeo}>
        <lineBasicMaterial
          color={color}
          transparent
          opacity={0.95}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>
      <mesh position={[0, -size[1] / 2 + 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[size[0] + 0.25, size[2] + 0.25]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  )
}

const HoloSignPlaque: React.FC<{
  lines: readonly string[]
  accent?: string
  position: [number, number, number]
  rotation?: [number, number, number]
  scale?: [number, number]
}> = ({ lines, accent = '#00e5ff', position, rotation = [0, 0, 0], scale = [1.5, 0.68] }) => {
  const key = `${accent}|${lines.join('|')}`
  const tex = useMemo(() => createHoloLabelTexture(lines, accent), [key])
  useEffect(() => () => tex.dispose(), [tex])

  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={scale} />
      <meshBasicMaterial map={tex} />
    </mesh>
  )
}

const ServerProjectBay: React.FC<{
  bay: BayPlacement
  locale: Locale
  focused: boolean
}> = ({ bay, locale, focused }) => {
  const { project, stationId, centerX, centerY, centerZ, rotationY } = bay
  const accent = project.tabColor || '#00e5ff'
  const [coverImg, setCoverImg] = useState<HTMLImageElement | null>(null)

  const coverAsset = project.media[project.coverIndex] ?? project.media[0]
  const previewSrc =
    coverAsset?.kind === 'image' || coverAsset?.kind === 'gif'
      ? coverAsset.src
      : coverAsset?.poster

  useEffect(() => {
    if (!previewSrc) {
      setCoverImg(null)
      return
    }
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (!cancelled) setCoverImg(img)
    }
    img.src = previewSrc
    return () => {
      cancelled = true
    }
  }, [previewSrc])

  const screenTex = useMemo(
    () => createBayMonitorTexture(project, locale, coverImg),
    [coverImg, locale, project],
  )
  useEffect(() => () => screenTex.dispose(), [screenTex])

  const signEntry = baySigns[project.id]
  const labelLines = signEntry
    ? signEntry[locale]
    : [project.chapter, project.shortTitle[locale], project.stack.slice(0, 2).join(' · ')]

  return (
    <group
      position={[centerX, centerY, centerZ]}
      rotation={[0, rotationY, 0]}
      userData={{ stationId }}
    >
      {/* Invisible generous hit-volume for raycast & hover */}
      <mesh position={[0, 1.55, 0.4]}>
        <boxGeometry args={[3.4, 3.1, 1.8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <StationFocusOutline
        active={focused}
        size={[3.35, 3.15, 1.45]}
        offset={[0, 1.58, 0.2]}
        color={accent}
      />

      {/* Left & Right Blinking Server Rack Columns */}
      {[-1.25, 1.25].map((rx) => (
        <group key={rx} position={[rx, 1.55, 0]}>
          <mesh>
            <boxGeometry args={[0.62, 3.1, 0.85]} />
            <meshBasicMaterial color="#090d1a" />
          </mesh>
          <mesh position={[0, 0, 0.44]}>
            <planeGeometry args={[0.5, 2.85]} />
            <meshBasicMaterial color="#05060d" />
          </mesh>
          {[0.9, 0.45, 0, -0.45, -0.9].map((ly, li) => (
            <mesh key={ly} position={[0, ly, 0.45]}>
              <planeGeometry args={[0.38, 0.08]} />
              <meshBasicMaterial color={li % 2 === 0 ? accent : '#38ff9c'} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Central Project Cover Screen */}
      <mesh position={[0, 1.55, 0.08]}>
        <boxGeometry args={[1.92, 1.28, 0.16]} />
        <meshBasicMaterial color="#0d1528" />
      </mesh>
      <mesh position={[0, 1.55, 0.17]}>
        <planeGeometry args={[1.82, 1.16]} />
        <meshBasicMaterial map={screenTex} />
      </mesh>

      {/* Top Bay Sign */}
      <HoloSignPlaque
        lines={labelLines}
        accent={accent}
        position={[0, 2.68, 0.16]}
        scale={[1.7, 0.68]}
      />

      {/* Glowing Floor Power Conduit Connecting to Central Bus */}
      <mesh position={[0, 0.015, 2.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.16, 4.4]} />
        <meshBasicMaterial color={focused ? '#ffffff' : accent} />
      </mesh>
    </group>
  )
}

interface LabTowerAndStationsProps {
  layout: WorldLayout
  content: PortfolioContent
  projectShowcase: ProjectShowcaseController
  locale: Locale
  screen: Screen
  signs: Sign[]
  focusedStation: StationId | null
  reducedMotion: boolean
}

export const LabTowerAndStations: React.FC<LabTowerAndStationsProps> = ({
  layout,
  projectShowcase,
  locale,
  screen,
  signs,
  focusedStation,
  reducedMotion,
}) => {
  const dishRef = useRef<THREE.Group | null>(null)
  const beaconRef = useRef<THREE.Mesh | null>(null)
  const ring1Ref = useRef<THREE.Group | null>(null)
  const ring2Ref = useRef<THREE.LineSegments | null>(null)
  const scanBarRef = useRef<THREE.Mesh | null>(null)
  const holoTableProjRef = useRef<THREE.Group | null>(null)
  const holoTableRingRef = useRef<THREE.LineSegments | null>(null)
  const beamLeftRef = useRef<THREE.Mesh | null>(null)
  const beamRightRef = useRef<THREE.Mesh | null>(null)
  const tunnelFlickerRef = useRef<THREE.Mesh | null>(null)
  const tickRef = useRef<number>(0)

  // Build Static Lab Tower (with v3.1 Greebles, Fins, Visor) + Starship-Bridge Interior + Server-Room Shell
  const towerStatic = useMemo(() => {
    let s = 91
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length) % arr.length]

    const TB = createGeoBuffers()
    const TD = createGeoBuffers()
    const CY: RGB = hexToUnitRgb('#00e5ff')
    const MG: RGB = hexToUnitRgb('#ff2bd6')
    const AM: RGB = hexToUnitRgb('#ffb000')
    const VL: RGB = hexToUnitRgb('#8f6bff')
    const DK: RGB = [0.07, 0.08, 0.12]
    const DK2: RGB = [0.045, 0.055, 0.09]
    const PNL: RGB = [0.18, 0.2, 0.27]
    const PNL2: RGB = [0.11, 0.12, 0.18]
    const GR: RGB = [0.28, 0.31, 0.39]
    const GR2: RGB = [0.17, 0.19, 0.25]

    // 1. Podium + Curtain-Wall Tower Shaft (Y = 0..48.5, Z ∈ [-14.8, +12.0])
    pushBox(TB, 0, 0, -0.5, 30, 12, 28, [0.9, 0.92, 1], true, rnd)
    pushBox(TB, 0, 12, -1.4, 24, 36.2, 26.8, [1, 1, 1], true, rnd)
    pushBox(TD, 0, 12, 13.55, 30, 0.25, 0.25, CY, false)
    pushBox(TD, 0, 0.02, 15.0, 20, 0.02, 3, scaleRgb(AM, 0.25), false)
    pushBox(TD, 0, 0, 13.6, 12, 3, 0.3, scaleRgb(AM, 0.9), false)
    pushBox(TD, 0, 0, 13.7, 10, 2.6, 0.1, [0.05, 0.04, 0.03], false)

    for (let x = -9; x <= 9; x += 3) {
      pushBox(TD, x, 12.3, 12.04, 0.14, 35.8, 0.1, scaleRgb(CY, 0.38), false)
    }
    for (let y = 18; y < 48; y += 6) {
      pushBox(TD, 0, y, 12.04, 24, 0.14, 0.1, scaleRgb(MG, 0.42), false)
    }
    pushBox(TD, -12.05, 12, 12.05, 0.3, 36.4, 0.3, CY, false)
    pushBox(TD, 12.05, 12, 12.05, 0.3, 36.4, 0.3, CY, false)

    // v3.1 Exterior Giant Project Screen Backing + Greebled Hull Rows
    pushBox(TD, 0, 22.4, 12.06, 19.6, 11.6, 0.3, [0.05, 0.06, 0.09], false)
    pushBox(TD, 0, 34.1, 12.14, 19.8, 0.25, 0.3, CY, false)
    pushBox(TD, 0, 22.2, 12.14, 19.8, 0.25, 0.3, CY, false)

    for (let y = 13.5; y < 47; y += 1.5) {
      if (y > 21.6 && y < 34.6) continue
      for (let x = -11.0; x < 11.0; x += 0.9 + rnd() * 1.2) {
        if (rnd() < 0.55) {
          pushBox(
            TD,
            x,
            y,
            12.08,
            0.3 + rnd() * 0.7,
            0.2 + rnd() * 0.5,
            0.18,
            rnd() < 0.12 ? scaleRgb(CY, 0.75) : rnd() < 0.5 ? [0.14, 0.16, 0.21] : [0.09, 0.1, 0.14],
            false,
          )
        }
      }
    }
    for (let i = 0; i < 32; i++) {
      pushBox(
        TD,
        -14.0 + rnd() * 28,
        3.5 + rnd() * 7.5,
        13.62,
        0.3 + rnd() * 1.2,
        0.2 + rnd() * 0.5,
        0.18,
        rnd() < 0.2 ? scaleRgb(AM, 0.8) : [0.12, 0.13, 0.18],
        false,
      )
    }

    // 2. Rooftop Forecourt Deck, Magenta Railings & Cyan Grid (ROOF_Y = 48.5, Z ∈ [+2.8, +11.8])
    pushBox(TD, 0, 48.2, -1.4, 24.4, 0.3, 27.0, DK2, false)
    pushBox(TD, 0, ROOF_Y, 11.85, 23.6, 0.12, 0.12, scaleRgb(MG, 0.8), false)
    pushBox(TD, 0, ROOF_Y + 1.0, 11.85, 23.6, 0.1, 0.1, scaleRgb(MG, 0.55), false)
    pushBox(TD, -11.65, ROOF_Y + 1.0, 7.3, 0.1, 0.12, 9.2, scaleRgb(MG, 0.75), false)
    pushBox(TD, 11.65, ROOF_Y + 1.0, 7.3, 0.1, 0.12, 9.2, scaleRgb(MG, 0.75), false)
    for (let x = -11.5; x <= 11.5; x += 2.3) {
      pushBox(TD, x, ROOF_Y, 11.85, 0.12, 1.05, 0.12, DK, false)
    }
    for (let z = 3.4; z <= 11.4; z += 2.0) {
      pushBox(TD, 0, ROOF_Y + 0.01, z, 22.8, 0.01, 0.05, scaleRgb(CY, 0.2), false)
    }
    for (let x = -10; x <= 10; x += 2.5) {
      pushBox(TD, x, ROOF_Y + 0.01, 7.3, 0.05, 0.01, 9.0, scaleRgb(CY, 0.2), false)
    }
    // Amber landing threshold mat outside hexagonal doorway
    pushBox(TD, 0, ROOF_Y + 0.015, 6.2, 4.0, 0.01, 6.2, scaleRgb(AM, 0.2), false)

    // Rooftop Machinery & Antenna Mast + Blade Sign Brackets
    pushBox(TD, -9.6, ROOF_Y, 7.6, 2.2, 1.5, 2.2, [0.09, 0.1, 0.15], false)
    pushBox(TD, -9.6, ROOF_Y + 1.52, 7.6, 1.8, 0.08, 1.6, scaleRgb(CY, 0.45), false)
    pushBox(TD, 9.6, ROOF_Y, 7.6, 2.1, 1.25, 2.1, [0.09, 0.1, 0.15], false)
    pushBox(TD, 10.2, ROOF_Y, -12.0, 0.35, 14.0, 0.35, [0.12, 0.13, 0.2], false)
    pushBox(TD, 12.3, 40.6, 10.5, 2.2, 0.18, 0.18, DK, false)
    pushBox(TD, 12.3, 31.4, 10.5, 2.2, 0.18, 0.18, DK, false)

    // 3. Starship-Bridge Lab Pavilion Exterior + Stepped Side Fins (X ∈ [-10.4, +10.4], Z ∈ [-14.0, +2.8])
    const pavMidZ = -5.6
    const pavDepth = 16.8
    // Exterior side armor cheeks & roof cap
    pushBox(TD, -10.55, ROOF_Y, pavMidZ, 0.5, 6.0, pavDepth, GR, false)
    pushBox(TD, 10.55, ROOF_Y, pavMidZ, 0.5, 6.0, pavDepth, GR, false)
    pushBox(TD, 0, ROOF_Y + 6.0, pavMidZ, 21.8, 0.45, pavDepth + 0.4, GR, false)
    pushBox(TD, 0, ROOF_Y + 6.46, 2.95, 21.8, 0.14, 0.14, CY, false)
    pushBox(TD, 0, ROOF_Y + 6.46, -14.15, 21.8, 0.14, 0.14, CY, false)
    pushBox(TD, 10.85, ROOF_Y + 6.46, pavMidZ, 0.14, 0.14, pavDepth + 0.4, CY, false)
    pushBox(TD, -10.85, ROOF_Y + 6.46, pavMidZ, 0.14, 0.14, pavDepth + 0.4, CY, false)

    // v3.1 Stepped Starship Fins (both visible flanking the front facade AND along the sides!)
    for (const sx of [-1, 1] as const) {
      for (let k = 0; k < 3; k++) {
        // Front-flanking buttress fins clearly visible from Rooftop Forecourt
        pushBox(
          TD,
          sx * (5.2 + k * 1.45),
          ROOF_Y,
          LAB_DOOR_Z + 0.55 - k * 0.12,
          0.38,
          4.2 - k * 0.85,
          1.15,
          GR,
          false,
        )
        pushBox(
          TD,
          sx * (5.2 + k * 1.45),
          ROOF_Y + 4.2 - k * 0.85,
          LAB_DOOR_Z + 0.55 - k * 0.12,
          0.4,
          0.1,
          1.18,
          scaleRgb(CY, 0.85),
          false,
        )
        // Outer hull side fins
        pushBox(
          TD,
          sx * (10.95 + k * 0.32),
          ROOF_Y,
          1.2 - k * 3.4,
          0.35,
          4.8 - k * 1.05,
          1.6,
          GR2,
          false,
        )
      }
    }

    // Front South Pavilion Bulkhead flanking the open Hexagonal Doorway (X ∈ [-2.0, +2.0] open!)
    pushBox(TD, -6.2, ROOF_Y, LAB_DOOR_Z, 8.2, 6.0, 0.35, PNL, false)
    pushBox(TD, 6.2, ROOF_Y, LAB_DOOR_Z, 8.2, 6.0, 0.35, PNL, false)
    pushBox(TD, 0, ROOF_Y + 4.3, LAB_DOOR_Z, 4.2, 1.7, 0.35, PNL, false)
    // Cyan exterior accent slits on South pavilion front
    pushBox(TD, -6.2, ROOF_Y + 1.2, LAB_DOOR_Z + 0.19, 6.8, 0.1, 0.06, scaleRgb(CY, 0.7), false)
    pushBox(TD, 6.2, ROOF_Y + 1.2, LAB_DOOR_Z + 0.19, 6.8, 0.1, 0.06, scaleRgb(CY, 0.7), false)

    // 4. Starship-Bridge Lab Main Floor Interior (X ∈ [-10.2, +10.2], Z ∈ [-13.8, +2.6], Y = 48.5..54.5)
    pushBox(TD, 0, ROOF_Y + 0.005, pavMidZ, 20.6, 0.02, 16.5, [0.05, 0.055, 0.085], false)
    for (let z = -13; z <= 2; z += 2) {
      pushBox(TD, 0, ROOF_Y + 0.018, z, 20.0, 0.01, 0.05, scaleRgb(CY, 0.18), false)
    }
    for (let x = -10; x <= 10; x += 2) {
      pushBox(TD, x, ROOF_Y + 0.018, pavMidZ, 0.05, 0.01, 16.2, scaleRgb(CY, 0.18), false)
    }

    // Bridge Ceiling + 3 Bright Starship Light Bars
    pushBox(TD, 0, ROOF_Y + 5.85, pavMidZ, 20.8, 0.2, 16.8, [0.045, 0.05, 0.08], false)
    for (const lx of [-6.0, 0, 6.0]) {
      pushBox(TD, lx, ROOF_Y + 5.76, pavMidZ, 0.45, 0.1, 15.2, [0.82, 0.96, 1.0], false)
    }

    // Ribbed Side Bulkhead Panels + Cyan Light Slits + Magenta Base Trim
    for (const sd of [-1, 1] as const) {
      for (let z = -12.8; z <= 1.8; z += 2.1) {
        pushBox(TD, sd * 10.2, ROOF_Y, z, 0.35, 5.85, 1.85, PNL, false)
        pushBox(TD, sd * 9.98, ROOF_Y, z + 0.95, 0.18, 5.85, 0.12, PNL2, false)
      }
      for (const sy of [1.85, 4.95]) {
        pushBox(TD, sd * 9.96, ROOF_Y + sy, pavMidZ, 0.12, 0.1, 16.0, scaleRgb(CY, 0.72), false)
      }
      pushBox(TD, sd * 9.75, ROOF_Y, pavMidZ, 0.55, 0.75, 16.0, PNL2, false)
      pushBox(TD, sd * 9.46, ROOF_Y + 0.76, pavMidZ, 0.1, 0.07, 16.0, scaleRgb(MG, 0.8), false)
    }

    // North Back Bridge Bulkhead + Main Screen Frame + Viewport Mullions
    pushBox(TD, 0, ROOF_Y, -13.85, 20.8, 5.9, 0.4, PNL, false)
    pushBox(TD, 0, ROOF_Y + 1.15, -13.6, 7.5, 4.35, 0.16, [0.03, 0.035, 0.05], false)
    pushBox(TD, 0, ROOF_Y + 5.52, -13.56, 7.6, 0.14, 0.18, CY, false)
    pushBox(TD, 0, ROOF_Y + 1.12, -13.56, 7.6, 0.14, 0.18, CY, false)

    // Left & Right Viewport Frames & Vertical Ribs (X = ±6.8)
    for (const sx of [-1, 1] as const) {
      pushBox(TD, sx * 6.8, ROOF_Y + 1.65, -13.62, 4.0, 3.2, 0.12, [0.02, 0.025, 0.04], false)
      for (let k = -1; k <= 1; k++) {
        pushBox(TD, sx * 6.8 + k * 1.3, ROOF_Y + 1.65, -13.54, 0.16, 3.25, 0.18, PNL2, false)
      }
      pushBox(TD, sx * 6.8, ROOF_Y + 4.88, -13.54, 4.15, 0.16, 0.2, PNL2, false)
      pushBox(TD, sx * 6.8, ROOF_Y + 1.6, -13.54, 4.15, 0.16, 0.2, PNL2, false)
    }

    // Forward Bridge Consoles with Blinking Indicator Buttons (X = ±6.3, Z = -10.6)
    for (const sx of [-1, 1] as const) {
      pushBox(TD, sx * 6.3, ROOF_Y, -10.6, 2.0, 1.05, 1.35, PNL2, false)
      for (let i = 0; i < 8; i++) {
        pushBox(
          TD,
          sx * (5.65 + (i % 4) * 0.42),
          ROOF_Y + 1.06,
          -10.9 + Math.floor(i / 4) * 0.55,
          0.22,
          0.06,
          0.22,
          pick([CY, MG, AM, [0.22, 1.0, 0.6]]),
          false,
        )
      }
    }

    // Central Holo Table Pedestal (`lectern` at (0, ROOF_Y, -3.4), compact height so Main Screen stays unobstructed)
    pushBox(TD, 0, ROOF_Y, -3.4, 2.6, 0.78, 2.6, [0.11, 0.12, 0.17], false)
    pushBox(TD, 0, ROOF_Y + 0.78, -3.4, 2.74, 0.09, 2.74, CY, false)
    pushBox(TD, 0, ROOF_Y + 0.02, -3.4, 4.2, 0.01, 4.2, scaleRgb(CY, 0.15), false)

    // Hobbies Corner Magenta Frame, Counter & Popcorn Bucket Prop (`hobbies` at (-9.85, ROOF_Y, -5.6))
    pushBox(TD, -9.88, ROOF_Y + 0.82, -5.6, 0.14, 3.04, 2.08, [0.05, 0.05, 0.08], false)
    pushBox(TD, -9.8, ROOF_Y + 3.84, -5.6, 0.16, 0.1, 2.16, MG, false)
    pushBox(TD, -9.8, ROOF_Y + 0.82, -5.6, 0.16, 0.1, 2.16, MG, false)
    pushBox(TD, -9.8, ROOF_Y + 0.82, -4.56, 0.16, 3.1, 0.1, MG, false)
    pushBox(TD, -9.8, ROOF_Y + 0.82, -6.64, 0.16, 3.1, 0.1, MG, false)
    // Hobbies counter + prominent striped pixel popcorn tub on right side of frame
    pushBox(TD, -9.32, ROOF_Y, -5.6, 0.9, 0.78, 2.8, [0.11, 0.12, 0.18], false)
    pushBox(TD, -9.32, ROOF_Y + 0.78, -5.6, 0.94, 0.06, 2.84, scaleRgb(MG, 0.65), false)
    pushBox(TD, -9.18, ROOF_Y + 0.84, -6.75, 0.44, 0.56, 0.44, [0.92, 0.15, 0.18], false)
    pushBox(TD, -9.18, ROOF_Y + 0.84, -6.75, 0.46, 0.54, 0.14, [0.98, 0.96, 0.92], false)
    pushBox(TD, -9.18, ROOF_Y + 1.4, -6.75, 0.5, 0.22, 0.5, [1.0, 0.92, 0.55], false)
    pushBox(TD, -9.15, ROOF_Y + 1.6, -6.72, 0.32, 0.14, 0.32, [1.0, 0.97, 0.75], false)

    // 5. Server-Room Basement Vault Inside Tower (Y = BASEMENT_Y = 34.0 .. 38.6)
    const bLen = Math.abs(layout.basementEndZ - 4.5) + 1.0
    const bMidZ = (4.5 + layout.basementEndZ) / 2
    pushBox(TD, 0, BASEMENT_Y - 0.3, bMidZ, 14.8, 0.3, bLen, [0.06, 0.07, 0.12], false)
    pushBox(TD, 0, BASEMENT_Y + 4.5, bMidZ, 14.8, 0.3, bLen, [0.07, 0.08, 0.13], false)
    pushBox(TD, -7.1, BASEMENT_Y, bMidZ, 0.35, 4.6, bLen, PNL2, false)
    pushBox(TD, 7.1, BASEMENT_Y, bMidZ, 0.35, 4.6, bLen, PNL2, false)
    pushBox(TD, 0, BASEMENT_Y, 4.4, 14.6, 4.6, 0.35, PNL2, false)
    pushBox(TD, 0, BASEMENT_Y, layout.tunnelZ - 0.6, 14.6, 4.6, 0.35, PNL2, false)
    pushBox(TD, 0, BASEMENT_Y + 0.012, bMidZ, 0.42, 0.01, bLen - 2, scaleRgb(CY, 0.75), false)
    for (let z = 3; z > layout.tunnelZ; z -= 2.4) {
      pushBox(TD, 0, BASEMENT_Y + 0.01, z, 13.8, 0.01, 0.05, scaleRgb(CY, 0.22), false)
    }
    for (let x = -6; x <= 6; x += 2.4) {
      pushBox(TD, x, BASEMENT_Y + 0.01, bMidZ, 0.05, 0.01, bLen - 1, scaleRgb(CY, 0.22), false)
    }
    for (let z = 2; z > layout.tunnelZ; z -= 4.2) {
      pushBox(TD, 0, BASEMENT_Y + 4.42, z, 13.6, 0.12, 0.16, scaleRgb(VL, 0.85), false)
      pushBox(TD, -6.9, BASEMENT_Y, z, 0.14, 4.4, 0.14, scaleRgb(CY, 0.35), false)
      pushBox(TD, 6.9, BASEMENT_Y, z, 0.14, 4.4, 0.14, scaleRgb(CY, 0.35), false)
    }

    const winTex = createWindowGridTexture('#0b0e1f', 0.22, rnd)
    const bMat = new THREE.MeshBasicMaterial({ map: winTex, vertexColors: true, side: THREE.DoubleSide })
    const dMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    const tbGeo = buildMergedBufferGeometry(TB)
    const tdGeo = buildMergedBufferGeometry(TD)

    // Signs & Viewport Textures
    const stCanvas = document.createElement('canvas')
    stCanvas.width = 48
    stCanvas.height = 24
    const stCtx = stCanvas.getContext('2d')
    if (stCtx) {
      stCtx.imageSmoothingEnabled = false
      stCtx.fillStyle = '#021a10'
      stCtx.fillRect(0, 0, 48, 24)
      stCtx.strokeStyle = '#38ff9c'
      stCtx.strokeRect(0.5, 0.5, 47, 23)
      stCtx.fillStyle = '#38ff9c'
      stCtx.font = '8px "Silkscreen", monospace'
      stCtx.textBaseline = 'top'
      stCtx.fillText('LAB-01', 4, 3)
      stCtx.fillText('ONLINE', 4, 13)
    }
    const statusTex = makePixelCanvasTexture(stCanvas)

    const bladeCanvas = document.createElement('canvas')
    bladeCanvas.width = 20
    bladeCanvas.height = 52
    const bladeCtx = bladeCanvas.getContext('2d')
    const drawBlade = () => {
      if (!bladeCtx) return
      bladeCtx.imageSmoothingEnabled = false
      bladeCtx.fillStyle = '#05060d'
      bladeCtx.fillRect(0, 0, 20, 52)
      bladeCtx.strokeStyle = '#ffffff'
      bladeCtx.strokeRect(0.5, 0.5, 19, 51)
      bladeCtx.fillStyle = '#ffffff'
      bladeCtx.font = '13px "Fusion Pixel", monospace'
      bladeCtx.textBaseline = 'top'
      ;['实', '验', '室'].forEach((ch, idx) => bladeCtx.fillText(ch, 3, 5 + idx * 15))
    }
    drawBlade()
    const bladeTex = makePixelCanvasTexture(bladeCanvas)

    const podiumCanvas = document.createElement('canvas')
    podiumCanvas.width = 80
    podiumCanvas.height = 16
    const podCtx = podiumCanvas.getContext('2d')
    if (podCtx) {
      podCtx.imageSmoothingEnabled = false
      podCtx.fillStyle = '#05060d'
      podCtx.fillRect(0, 0, 80, 16)
      podCtx.fillStyle = '#ffffff'
      podCtx.font = '10px "Silkscreen", monospace'
      podCtx.textBaseline = 'top'
      podCtx.fillText('W.LI  LAB', 6, 3)
    }
    const podiumTex = makePixelCanvasTexture(podiumCanvas)

    const headerCanvas = document.createElement('canvas')
    headerCanvas.width = 128
    headerCanvas.height = 24
    const hdrCtx = headerCanvas.getContext('2d')
    const drawHeader = () => {
      if (!hdrCtx) return
      hdrCtx.imageSmoothingEnabled = false
      hdrCtx.fillStyle = '#05060d'
      hdrCtx.fillRect(0, 0, 128, 24)
      hdrCtx.strokeStyle = '#ffb000'
      hdrCtx.strokeRect(1, 1, 126, 22)
      hdrCtx.fillStyle = '#ffb000'
      hdrCtx.font = '700 12px "Silkscreen", "Fusion Pixel", monospace'
      hdrCtx.textAlign = 'center'
      hdrCtx.textBaseline = 'middle'
      hdrCtx.fillText('LAB 实验室', 64, 12)
    }
    drawHeader()
    const headerTex = makePixelCanvasTexture(headerCanvas)

    const hobbiesHeaderCanvas = document.createElement('canvas')
    hobbiesHeaderCanvas.width = 96
    hobbiesHeaderCanvas.height = 24
    const hobCtx = hobbiesHeaderCanvas.getContext('2d')
    const drawHobbiesHeader = () => {
      if (!hobCtx) return
      hobCtx.imageSmoothingEnabled = false
      hobCtx.fillStyle = '#05060d'
      hobCtx.fillRect(0, 0, 96, 24)
      hobCtx.fillStyle = '#ff2bd6'
      hobCtx.font = '700 8px "Silkscreen", monospace'
      hobCtx.textBaseline = 'top'
      hobCtx.fillText('HOBBIES //', 4, 2)
      hobCtx.fillStyle = '#00e5ff'
      hobCtx.font = '10px "Fusion Pixel", monospace'
      hobCtx.fillText('兴趣 · 电影', 4, 12)
    }
    drawHobbiesHeader()
    const hobbiesHeaderTex = makePixelCanvasTexture(hobbiesHeaderCanvas)

    const posterBundle = createProjectHailMaryPosterTexture()
    const viewportTex = createCityViewportTexture()

    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => {
        drawBlade()
        drawHeader()
        drawHobbiesHeader()
        posterBundle.redraw()
        bladeTex.needsUpdate = true
        headerTex.needsUpdate = true
        hobbiesHeaderTex.needsUpdate = true
      })
    }

    const coneGeo = new THREE.ConeGeometry(4, 90, 8, 1, true)
    coneGeo.translate(0, -45, 0)
    const ringGeo1 = new THREE.EdgesGeometry(new THREE.TorusGeometry(4, 0.35, 4, 6))
    const ringGeo2 = new THREE.EdgesGeometry(new THREE.TorusGeometry(2.6, 0.25, 4, 6))
    const dishEdgesGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(1.8, 0.4, 0.7, 8, 1, true))
    const holoIcoEdges = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.72, 1))
    const holoOrbitEdges = new THREE.EdgesGeometry(new THREE.TorusGeometry(1.18, 0.035, 3, 24))

    return {
      tbGeo,
      tdGeo,
      bMat,
      dMat,
      statusTex,
      bladeTex,
      podiumTex,
      headerTex,
      hobbiesHeaderTex,
      posterTex: posterBundle.texture,
      viewportTex,
      coneGeo,
      ringGeo1,
      ringGeo2,
      dishEdgesGeo,
      holoIcoEdges,
      holoOrbitEdges,
      dispose: () => {
        winTex.dispose()
        bMat.dispose()
        dMat.dispose()
        tbGeo.dispose()
        tdGeo.dispose()
        statusTex.dispose()
        bladeTex.dispose()
        podiumTex.dispose()
        headerTex.dispose()
        hobbiesHeaderTex.dispose()
        posterBundle.texture.dispose()
        viewportTex.dispose()
        coneGeo.dispose()
        ringGeo1.dispose()
        ringGeo2.dispose()
        dishEdgesGeo.dispose()
        holoIcoEdges.dispose()
        holoOrbitEdges.dispose()
      },
    }
  }, [layout.basementEndZ, layout.tunnelZ])

  useEffect(() => () => towerStatic.dispose(), [towerStatic])

  const activeSigns = signs.length > 0 ? signs.slice(0, 6) : SEED_SIGNS
  const signalTextures = useMemo(
    () => activeSigns.map((s, idx) => createSignalShardTexture(s, idx)),
    [activeSigns],
  )
  useEffect(() => () => signalTextures.forEach((t) => t.dispose()), [signalTextures])

  const tunnelBannerTex = useMemo(
    () => createHazardBannerTexture(stationSigns.tunnel[locale]),
    [locale],
  )
  useEffect(() => () => tunnelBannerTex.dispose(), [tunnelBannerTex])

  useFrame((_, rawDt) => {
    if (screen === 'title' || reducedMotion) return
    const step = Math.min(rawDt, 0.05) * 60
    tickRef.current += step
    const t = tickRef.current

    if (dishRef.current) dishRef.current.rotation.y += 0.02 * step
    if (ring1Ref.current) {
      ring1Ref.current.rotation.z += 0.01 * step
      ring1Ref.current.position.y = 61.5 + Math.sin(t * 0.03) * 0.4
    }
    if (ring2Ref.current) ring2Ref.current.rotation.z -= 0.02 * step
    if (beaconRef.current) beaconRef.current.visible = Math.floor(t) % 60 < 30
    if (scanBarRef.current) scanBarRef.current.position.y = ROOF_Y + 0.35 + ((t * 0.04) % 3.5)
    if (holoTableProjRef.current) {
      holoTableProjRef.current.rotation.y += 0.012 * step
      holoTableProjRef.current.position.y = 1.72 + Math.sin(t * 0.04) * 0.07
    }
    if (holoTableRingRef.current) {
      holoTableRingRef.current.rotation.z += 0.02 * step
    }
    if (beamLeftRef.current) {
      beamLeftRef.current.rotation.z = Math.sin(t * 0.008) * 0.5
      beamLeftRef.current.rotation.x = Math.cos(t * 0.006) * 0.3
    }
    if (beamRightRef.current) {
      beamRightRef.current.rotation.z = Math.sin(t * 0.008 + 2) * 0.5
      beamRightRef.current.rotation.x = Math.cos(t * 0.006 + 1) * 0.3
    }
    if (tunnelFlickerRef.current) {
      const mat = tunnelFlickerRef.current.material as THREE.MeshBasicMaterial
      mat.opacity = Math.sin(t * 0.25) > -0.6 ? 0.92 : 0.18
    }
  })

  return (
    <group visible={screen !== 'title'} name="lab-tower-and-stations">
      {/* Merged Lab Tower, Greebles, Side Fins, Starship Bridge Hull & Basement Vault */}
      <mesh geometry={towerStatic.tbGeo} material={towerStatic.bMat} />
      <mesh geometry={towerStatic.tdGeo} material={towerStatic.dMat} />

      {/* v3.1 Giant Exterior Project Showcase Screen on Tower Front Facade */}
      <mesh position={[0, 28.2, 12.22]}>
        <planeGeometry args={[19, 10.7]} />
        <primitive object={projectShowcase.material} attach="material" />
      </mesh>

      {/* Podium Sign ("W.LI LAB") & Vertical Blade Sign ("实验室") */}
      <mesh position={[0, 8.6, 13.75]}>
        <planeGeometry args={[14, 2.6]} />
        <meshBasicMaterial
          map={towerStatic.podiumTex}
          color="#00e5ff"
          transparent
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh position={[13.3, 36, 10.5]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[3.4, 8.7]} />
        <meshBasicMaterial
          map={towerStatic.bladeTex}
          color="#ff2bd6"
          transparent
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* v3.1 Angled Pavilion Visor + Cyan Leading Strip */}
      <mesh position={[0, ROOF_Y + 4.12, LAB_DOOR_Z + 1.05]} rotation={[0.35, 0, 0]}>
        <boxGeometry args={[21.4, 0.28, 2.6]} />
        <meshBasicMaterial color="#3a4150" />
      </mesh>
      <mesh position={[0, ROOF_Y + 3.66, LAB_DOOR_Z + 2.26]}>
        <boxGeometry args={[21.4, 0.12, 0.12]} />
        <meshBasicMaterial color="#00e5ff" />
      </mesh>

      {/* Rooftop Pavilion Header ("LAB 实验室") */}
      <mesh position={[0, ROOF_Y + 4.98, LAB_DOOR_Z + 0.55]}>
        <planeGeometry args={[5.4, 1.02]} />
        <meshBasicMaterial map={towerStatic.headerTex} />
      </mesh>

      {/* v3.1 Open Hexagonal Doorway Amber Ring + Animated Scan Bar + LAB-01 ONLINE Status */}
      <mesh position={[0, ROOF_Y + 2.08, LAB_DOOR_Z + 0.2]} rotation={[0, 0, Math.PI / 6]}>
        <ringGeometry args={[2.02, 2.34, 6]} />
        <meshBasicMaterial color="#ffb000" side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={scanBarRef} position={[0, ROOF_Y + 1.4, LAB_DOOR_Z + 0.22]}>
        <planeGeometry args={[3.2, 0.1]} />
        <meshBasicMaterial color="#00e5ff" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[3.15, ROOF_Y + 2.35, LAB_DOOR_Z + 0.22]}>
        <planeGeometry args={[1.6, 0.85]} />
        <meshBasicMaterial map={towerStatic.statusTex} />
      </mesh>

      {/* Rotating Rooftop Radar Dish */}
      <group ref={dishRef} position={[-9.5, 51.4, -8.5]}>
        <mesh rotation={[-Math.PI / 2.6, 0, 0]}>
          <cylinderGeometry args={[1.8, 0.4, 0.7, 8, 1, true]} />
          <meshBasicMaterial color="#1a1f33" side={THREE.DoubleSide} />
        </mesh>
        <lineSegments geometry={towerStatic.dishEdgesGeo} rotation={[-Math.PI / 2.6, 0, 0]}>
          <lineBasicMaterial color="#00e5ff" />
        </lineSegments>
        <mesh position={[0, -1, 0]}>
          <boxGeometry args={[0.3, 2, 0.3]} />
          <meshBasicMaterial color="#12141f" />
        </mesh>
      </group>

      {/* Blinking Aviation Beacon on Rooftop Mast */}
      <mesh ref={beaconRef} position={[10.2, 62.6, -12.0]}>
        <boxGeometry args={[0.8, 0.8, 0.8]} />
        <meshBasicMaterial color="#ff2020" />
      </mesh>

      {/* Floating Holo Rings Above Lab Pavilion */}
      <group ref={ring1Ref} position={[0, 61.5, -5.6]} rotation={[Math.PI / 2, 0, 0]}>
        <lineSegments geometry={towerStatic.ringGeo1}>
          <lineBasicMaterial
            color="#00e5ff"
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
          />
        </lineSegments>
        <lineSegments ref={ring2Ref} geometry={towerStatic.ringGeo2}>
          <lineBasicMaterial
            color="#ff2bd6"
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
          />
        </lineSegments>
      </group>

      {/* Dual Sweeping Rooftop Searchlights */}
      <mesh ref={beamLeftRef} geometry={towerStatic.coneGeo} position={[-11.2, ROOF_Y, 8.2]}>
        <meshBasicMaterial
          color="#9fdcff"
          transparent
          opacity={0.07}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={beamRightRef} geometry={towerStatic.coneGeo} position={[11.2, ROOF_Y, 8.2]}>
        <meshBasicMaterial
          color="#9fdcff"
          transparent
          opacity={0.07}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* ═══════════════ STARSHIP-BRIDGE LAB MAIN FLOOR (ROOF_Y = 48.5) ═══════════════ */}

      {/* Night-City Viewports Flanking the Main Project Screen (X = ±6.8, Z = -13.52) */}
      {[-6.8, 6.8].map((vx) => (
        <mesh key={vx} position={[vx, ROOF_Y + 3.25, -13.55]}>
          <planeGeometry args={[3.9, 3.05]} />
          <meshBasicMaterial map={towerStatic.viewportTex} />
        </mesh>
      ))}

      {/* 1. CENTRAL HOLO TABLE (`lectern` -> Opens Data-Shard Book) */}
      <group position={[0, ROOF_Y, -3.4]} userData={{ stationId: 'lectern' satisfies StationId }}>
        <mesh position={[0, 1.25, 0]}>
          <boxGeometry args={[3.0, 2.5, 3.0]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'lectern'}
          size={[2.95, 2.35, 2.95]}
          offset={[0, 1.18, 0]}
          color="#00e5ff"
        />

        {/* Volumetric Hologram Light Cone */}
        <mesh position={[0, 1.35, 0]}>
          <coneGeometry args={[1.55, 1.35, 16, 1, true]} />
          <meshBasicMaterial
            color="#4fc8ff"
            transparent
            opacity={0.09}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Rotating Blue Wireframe Icosahedron + Orbital Ring */}
        <group ref={holoTableProjRef} position={[0, 1.72, 0]}>
          <lineSegments geometry={towerStatic.holoIcoEdges}>
            <lineBasicMaterial
              color="#4fc8ff"
              transparent
              opacity={0.92}
              blending={THREE.AdditiveBlending}
            />
          </lineSegments>
          <lineSegments
            ref={holoTableRingRef}
            geometry={towerStatic.holoOrbitEdges}
            rotation={[Math.PI / 2.3, 0, 0]}
          >
            <lineBasicMaterial
              color="#00e5ff"
              transparent
              opacity={0.85}
              blending={THREE.AdditiveBlending}
            />
          </lineSegments>
        </group>

        <HoloSignPlaque
          lines={stationSigns.lectern[locale]}
          accent="#00e5ff"
          position={[0, 0.94, 1.4]}
          rotation={[-0.35, 0, 0]}
          scale={[1.45, 0.6]}
        />
      </group>

      {/* 2. MAIN PROJECT SCREEN (`project-screen` -> Advances Live Project Showcase) */}
      <group
        position={[0, ROOF_Y, -13.5]}
        userData={{ stationId: 'project-screen' satisfies StationId }}
      >
        <mesh position={[0, 3.45, 0.25]}>
          <boxGeometry args={[7.6, 4.6, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'project-screen'}
          size={[7.65, 4.55, 0.45]}
          offset={[0, 3.45, 0.05]}
          color="#00e5ff"
        />
        <mesh position={[0, 3.45, 0.02]}>
          <planeGeometry args={[7.25, 4.08]} />
          <primitive object={projectShowcase.material} attach="material" />
        </mesh>
        <HoloSignPlaque
          lines={stationSigns['project-screen'][locale]}
          accent="#00e5ff"
          position={[0, 0.72, 0.14]}
          scale={[1.7, 0.62]}
        />
      </group>

      {/* 3. HOBBIES CORNER (`hobbies` -> Project Hail Mary Original Pixel Poster + Movie Modal) */}
      <group
        position={[-9.75, ROOF_Y, -5.6]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'hobbies' satisfies StationId }}
      >
        <mesh position={[0, 2.2, 0.45]}>
          <boxGeometry args={[3.4, 4.3, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'hobbies'}
          size={[3.35, 4.15, 1.1]}
          offset={[0, 2.08, 0.35]}
          color="#ff2bd6"
        />

        {/* "HOBBIES // 兴趣 · 电影" Neon Header */}
        <mesh position={[0, 4.22, 0.05]}>
          <planeGeometry args={[2.5, 0.62]} />
          <meshBasicMaterial
            map={towerStatic.hobbiesHeaderTex}
            transparent
            blending={THREE.AdditiveBlending}
          />
        </mesh>

        {/* Original 64x96 Pixel-Art Poster: Project Hail Mary (2026) */}
        <mesh position={[0, 2.34, 0.06]}>
          <planeGeometry args={[1.96, 2.94]} />
          <meshBasicMaterial map={towerStatic.posterTex} />
        </mesh>

        {/* Pink Volumetric Spotlight Cone */}
        <mesh position={[0, 3.55, 0.9]} rotation={[0.35, 0, 0]}>
          <coneGeometry args={[1.45, 3.4, 12, 1, true]} />
          <meshBasicMaterial
            color="#ff6ad5"
            transparent
            opacity={0.06}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        <HoloSignPlaque
          lines={stationSigns.hobbies[locale]}
          accent="#ff2bd6"
          position={[-1.65, 1.55, 0.12]}
          scale={[1.28, 0.56]}
        />
      </group>

      {/* 4. RESUME LOCKER (`resume-chest` -> Opens Resume & External Links Modal) */}
      <group
        position={[-9.35, ROOF_Y, -1.0]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'resume-chest' satisfies StationId }}
      >
        <mesh position={[0, 1.3, 0.2]}>
          <boxGeometry args={[1.9, 2.5, 1.3]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'resume-chest'}
          size={[1.8, 2.45, 1.1]}
          offset={[0, 1.22, 0.05]}
          color="#ffb000"
        />
        <mesh position={[0, 1.18, 0]}>
          <boxGeometry args={[1.55, 2.35, 0.82]} />
          <meshBasicMaterial color="#0b1020" />
        </mesh>
        <mesh position={[0, 2.37, 0]}>
          <boxGeometry args={[1.62, 0.08, 0.88]} />
          <meshBasicMaterial color="#ffb000" />
        </mesh>
        <mesh position={[0, 1.62, 0.43]}>
          <HoloSignPlaque
            lines={stationSigns['resume-chest'][locale]}
            accent="#ffb000"
            position={[0, 0, 0]}
            scale={[1.32, 0.62]}
          />
        </mesh>
        <mesh position={[0, 0.95, 0.43]}>
          <planeGeometry args={[0.95, 0.16]} />
          <meshBasicMaterial color="#00e5ff" />
        </mesh>
      </group>

      {/* 5. COMMS TERMINAL (`contact-desk` -> Opens Contact Modal) */}
      <group
        position={[9.35, ROOF_Y, -1.0]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'contact-desk' satisfies StationId }}
      >
        <mesh position={[0, 1.2, 0.2]}>
          <boxGeometry args={[2.0, 2.3, 1.3]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'contact-desk'}
          size={[1.85, 2.15, 1.1]}
          offset={[0, 1.08, 0.05]}
          color="#00e5ff"
        />
        <mesh position={[0, 0.55, 0]}>
          <boxGeometry args={[1.6, 1.1, 0.82]} />
          <meshBasicMaterial color="#0c1224" />
        </mesh>
        <mesh position={[0, 1.12, 0.1]}>
          <boxGeometry args={[1.4, 0.06, 0.55]} />
          <meshBasicMaterial color="#00e5ff" />
        </mesh>
        <HoloSignPlaque
          lines={stationSigns['contact-desk'][locale]}
          accent="#00e5ff"
          position={[0, 1.68, -0.14]}
          scale={[1.45, 0.66]}
        />
      </group>

      {/* 6. SIGNAL WALL (`sign-wall` -> Guestbook Holographic Board) */}
      <group
        position={[9.75, ROOF_Y, -5.6]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'sign-wall' satisfies StationId }}
      >
        <mesh position={[0, 2.1, 0.25]}>
          <boxGeometry args={[4.4, 3.3, 0.9]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'sign-wall'}
          size={[4.3, 3.1, 0.5]}
          offset={[0, 2.08, 0.05]}
          color="#ff2bd6"
        />
        <mesh position={[0, 2.08, -0.05]}>
          <boxGeometry args={[4.15, 2.95, 0.14]} />
          <meshBasicMaterial color="#080c1a" />
        </mesh>
        <HoloSignPlaque
          lines={stationSigns['sign-wall'][locale]}
          accent="#ff2bd6"
          position={[0, 3.22, 0.06]}
          scale={[1.85, 0.62]}
        />
        {signalTextures.map((tex, idx) => {
          const col = idx % 3
          const row = Math.floor(idx / 3)
          return (
            <mesh key={idx} position={[-1.28 + col * 1.28, 2.42 - row * 0.88, 0.06]}>
              <planeGeometry args={[1.18, 0.72]} />
              <meshBasicMaterial map={tex} />
            </mesh>
          )
        })}
      </group>

      {/* 7. LAB ELEVATOR DOWN TO SERVER-ROOM B1 (`trapdoor`) */}
      <group
        position={[9.45, ROOF_Y, -10.2]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'trapdoor' satisfies StationId }}
      >
        <mesh position={[0, 1.6, 0.35]}>
          <boxGeometry args={[2.8, 3.2, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'trapdoor'}
          size={[2.65, 3.2, 1.1]}
          offset={[0, 1.6, 0.15]}
          color="#8f6bff"
        />
        <mesh position={[0, 1.6, 0]}>
          <boxGeometry args={[2.5, 3.2, 0.85]} />
          <meshBasicMaterial color="#090d1b" />
        </mesh>
        <mesh position={[-1.18, 1.6, 0.44]}>
          <planeGeometry args={[0.12, 3.0]} />
          <meshBasicMaterial color="#8f6bff" />
        </mesh>
        <mesh position={[1.18, 1.6, 0.44]}>
          <planeGeometry args={[0.12, 3.0]} />
          <meshBasicMaterial color="#8f6bff" />
        </mesh>
        <mesh position={[0, 3.12, 0.45]}>
          <planeGeometry args={[2.45, 0.14]} />
          <meshBasicMaterial color="#ffb000" />
        </mesh>
        <HoloSignPlaque
          lines={stationSigns.trapdoor[locale]}
          accent="#8f6bff"
          position={[0, 1.88, 0.46]}
          scale={[1.8, 0.78]}
        />
      </group>

      {/* ═══════════════ SERVER-ROOM LAB BASEMENT (BASEMENT_Y = 34.0) ═══════════════ */}

      {/* Return Elevator Up to Starship Lab (`trapdoor`) */}
      <group
        position={[0, BASEMENT_Y, 3.85]}
        rotation={[0, Math.PI, 0]}
        userData={{ stationId: 'trapdoor' satisfies StationId }}
      >
        <mesh position={[0, 1.5, 0.4]}>
          <boxGeometry args={[2.8, 3.0, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'trapdoor'}
          size={[2.65, 3.0, 1.0]}
          offset={[0, 1.5, 0.15]}
          color="#8f6bff"
        />
        <mesh position={[0, 1.5, 0]}>
          <boxGeometry args={[2.4, 3.0, 0.5]} />
          <meshBasicMaterial color="#090d1b" />
        </mesh>
        <HoloSignPlaque
          lines={
            locale === 'zh'
              ? ['实验室电梯', '返回主层实验室', '[E] 上行']
              : ['ELEVATOR UP', 'Main Lab · Bridge', '[E] ASCEND']
          }
          accent="#8f6bff"
          position={[0, 1.75, 0.28]}
          scale={[1.75, 0.76]}
        />
      </group>

      {/* Dynamic Project Server Bays (`01–04`+) */}
      {layout.bayPlacements.map((bay) => (
        <ServerProjectBay
          key={bay.stationId}
          bay={bay}
          locale={locale}
          focused={focusedStation === bay.stationId}
        />
      ))}

      {/* Sector 05: Sealed Corridor with Hazard Tape & Flicker (`tunnel`) */}
      <group
        position={[0, BASEMENT_Y, layout.tunnelZ]}
        userData={{ stationId: 'tunnel' satisfies StationId }}
      >
        <mesh position={[0, 1.6, 0.2]}>
          <boxGeometry args={[4.4, 3.2, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={focusedStation === 'tunnel'}
          size={[4.2, 3.1, 0.9]}
          offset={[0, 1.55, 0]}
          color="#ffb000"
        />

        {/* Flickering Emergency Neon Bar */}
        <mesh ref={tunnelFlickerRef} position={[0, 3.35, -0.2]}>
          <planeGeometry args={[3.8, 0.16]} />
          <meshBasicMaterial color="#ff2bd6" transparent opacity={0.9} />
        </mesh>

        {/* Crisscrossing Glowing Hazard Tape Bars */}
        <mesh position={[0, 1.05, -0.25]} rotation={[0, 0, 0.13]}>
          <boxGeometry args={[4.4, 0.18, 0.06]} />
          <meshBasicMaterial color="#ffb000" />
        </mesh>
        <mesh position={[0, 1.85, -0.22]} rotation={[0, 0, -0.11]}>
          <boxGeometry args={[4.4, 0.18, 0.06]} />
          <meshBasicMaterial color="#ffb000" />
        </mesh>

        {/* Hazard Construction Banner */}
        <mesh position={[0, 2.55, -0.18]}>
          <planeGeometry args={[2.8, 0.94]} />
          <meshBasicMaterial map={tunnelBannerTex} />
        </mesh>
      </group>
    </group>
  )
}
