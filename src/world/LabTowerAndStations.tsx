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
  createWindowGridTexture,
  hexToUnitRgb,
  makePixelCanvasTexture,
  pushBox,
  scaleRgb,
  type ProjectShowcaseController,
  type RGB,
} from './textures'
import { LabAtrium } from './LabAtrium'
import { loadLabExterior, type LabExteriorRig } from './labExterior'
import type { LabData } from './labModel'
import {
  BASEMENT_Y,
  LAB_DOOR_Z,
  LAB_SCALE,
  LAB_Y,
  ROOF_Y,
  type BayPlacement,
  type WorldLayout,
} from './layout'

const SEED_SIGNS: Sign[] = [
  {
    id: 'seed-1',
    author: 'anon',
    message: 'sick starship lab!',
    createdAt: '2026-12-01',
  },
  {
    id: 'seed-2',
    author: 'recruiter',
    message: 'love the live telemetry & scope',
    createdAt: '2026-12-01',
  },
  {
    id: 'seed-3',
    author: 'ece26',
    message: 'good luck on Winter 2027 co-op!',
    createdAt: '2026-12-01',
  },
]

/** Glowing Neon Wireframe Outline Box + Floor Pad when a station is focused or near. */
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
    </group>
  )
}

const HoloSignPlaque: React.FC<{
  lines: readonly string[]
  accent?: string
  position: [number, number, number]
  rotation?: [number, number, number]
  scale?: [number, number]
}> = ({ lines, accent = '#00e5ff', position, rotation = [0, 0, 0], scale = [1.8, 0.82] }) => {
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
  highlighted: boolean
}> = ({ bay, locale, highlighted }) => {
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
      <mesh position={[0, 1.55, 0.4]}>
        <boxGeometry args={[3.4, 3.1, 1.8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <StationFocusOutline
        active={highlighted}
        size={[3.35, 3.15, 1.45]}
        offset={[0, 1.58, 0.2]}
        color={accent}
      />

      {[-1.25, 1.25].map((rx) => (
        <group key={rx} position={[rx, 1.55, 0]}>
          <mesh>
            <boxGeometry args={[0.62, 3.1, 0.85]} />
            <meshStandardMaterial roughness={0.4} metalness={0.65} envMapIntensity={0.9} color="#090d1a" />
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

      <mesh position={[0, 1.55, 0.08]}>
        <boxGeometry args={[1.92, 1.28, 0.16]} />
        <meshStandardMaterial roughness={0.4} metalness={0.65} envMapIntensity={0.9} color="#0d1528" />
      </mesh>
      <mesh position={[0, 1.55, 0.17]}>
        <planeGeometry args={[1.82, 1.16]} />
        <meshBasicMaterial map={screenTex} />
      </mesh>

      <HoloSignPlaque
        lines={labelLines}
        accent={accent}
        position={[0, 2.68, 0.16]}
        scale={[1.7, 0.68]}
      />

      <mesh position={[0, 0.015, 2.6]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.16, 4.4]} />
        <meshBasicMaterial color={highlighted ? '#ffffff' : accent} />
      </mesh>
    </group>
  )
}

interface LabTowerAndStationsProps {
  layout: WorldLayout
  /** authored lab (public/models/lab.glb); replaces the procedural interior when present */
  lab?: LabData | null
  content: PortfolioContent
  projectShowcase: ProjectShowcaseController
  locale: Locale
  screen: Screen
  signs: Sign[]
  focusedStation: StationId | null
  nearStation: StationId | null
  reducedMotion: boolean
}

/** Check whether a quad's top vertex (max Y) has UV v < 0.5 (glTF flipY=false convention) vs v > 0.5 (Three.js flipY=true). */
function screenNeedsFlipYFalse(mesh: THREE.Mesh): boolean {
  const pos = mesh.geometry?.attributes?.position
  const uv = mesh.geometry?.attributes?.uv
  if (!pos || !uv || pos.count < 3) return false
  let maxY = -Infinity
  let vAtMaxY = 1
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i)
    if (y > maxY) {
      maxY = y
      vAtMaxY = uv.getY(i)
    }
  }
  return vAtMaxY < 0.5
}

/** the authored lab: scene root + live screens + invisible click proxies at every FocusLook_<id> */
const LabModelNode: React.FC<{
  lab: LabData
  projectShowcase: ProjectShowcaseController
  viewportTex: THREE.Texture
  scopeTex: THREE.Texture
  tennisTex: THREE.Texture
  signalTex: THREE.Texture
}> = ({ lab, projectShowcase, viewportTex, scopeTex, tennisTex, signalTex }) => {
  useEffect(() => {
    const disposables: Array<{ dispose: () => void }> = []
    const applyScreen = (mesh: THREE.Mesh | undefined, tex: THREE.Texture, sharedMat?: THREE.Material) => {
      if (!mesh) return
      const flipFalse = screenNeedsFlipYFalse(mesh)
      if (sharedMat && !flipFalse) {
        mesh.material = sharedMat
        return
      }
      let map = tex
      if (flipFalse) {
        const cloned = tex.clone()
        cloned.flipY = false
        cloned.colorSpace = THREE.SRGBColorSpace
        cloned.needsUpdate = true
        disposables.push(cloned)
        map = cloned
      }
      const mat = new THREE.MeshBasicMaterial({ map, toneMapped: true })
      disposables.push(mat)
      mesh.material = mat
    }

    applyScreen(lab.screens['project-screen'], projectShowcase.texture, projectShowcase.material)
    applyScreen(lab.screens['viewport_L'], viewportTex)
    applyScreen(lab.screens['viewport_R'], viewportTex)
    applyScreen(lab.screens['scope'], scopeTex)
    applyScreen(lab.screens['tennis'], tennisTex)
    applyScreen(lab.screens['signal'] ?? lab.screens['sign-wall'], signalTex)

    return () => {
      disposables.forEach((d) => d.dispose())
    }
  }, [lab, projectShowcase, viewportTex, scopeTex, tennisTex, signalTex])
  return (
    <group name="lab-model">
      <primitive object={lab.root} />
      {lab.stationProxies.map((p) => (
        <mesh key={p.id} position={p.pos} userData={{ stationId: p.id satisfies string }}>
          <sphereGeometry args={[2.2, 8, 6]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}

export const LabTowerAndStations: React.FC<LabTowerAndStationsProps> = ({
  layout,
  lab = null,
  content,
  projectShowcase,
  locale,
  screen,
  signs,
  focusedStation,
  nearStation,
  reducedMotion,
}) => {
  const dishRef = useRef<THREE.Group | null>(null)
  const beaconRef = useRef<THREE.Mesh | null>(null)
  const ring1Ref = useRef<THREE.Group | null>(null)
  const ring2Ref = useRef<THREE.LineSegments | null>(null)
  const scanBarRef = useRef<THREE.Mesh | null>(null)
  const holoTableProjRef = useRef<THREE.Group | null>(null)
  const holoTableRingRef = useRef<THREE.LineSegments | null>(null)
  const skillOrbitGroupRef = useRef<THREE.Group | null>(null)
  const beamLeftRef = useRef<THREE.Mesh | null>(null)
  const beamRightRef = useRef<THREE.Mesh | null>(null)
  const tunnelFlickerRef = useRef<THREE.Mesh | null>(null)
  const mtnGroupRef = useRef<THREE.Group | null>(null)
  const tickRef = useRef<number>(0)

  const highlighted = focusedStation ?? nearStation

  // authored tower exterior + rooftop (lab_exterior.glb): part of the first load, it is on screen through the whole flight in
  const [exterior, setExterior] = useState<LabExteriorRig | null>(null)
  useEffect(() => {
    let alive = true
    let rig: LabExteriorRig | null = null
    loadLabExterior()
      .then((r) => {
        rig = r
        if (!alive) r?.dispose()
        else if (r) setExterior(r)
      })
      .catch(() => {
        /* keep the procedural exterior */
      })
    return () => {
      alive = false
      rig?.dispose()
    }
  }, [])

  const staticResources = useMemo(() => {
    let s = 91
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length) % arr.length]
    const disposables: Array<{ dispose: () => void }> = []
    const fontRedraws: Array<() => void> = []

    const mkCanvasTex = (
      w: number,
      h: number,
      draw: (g: CanvasRenderingContext2D, c: HTMLCanvasElement) => void,
    ) => {
      // supersampled 4x: the draw code keeps its small logical coordinates, text and edges stay sharp with linear filtering
      const SS = 4
      const c = document.createElement('canvas')
      c.width = w * SS
      c.height = h * SS
      const logical = { width: w, height: h } as HTMLCanvasElement
      const g = c.getContext('2d')
      const tex = makePixelCanvasTexture(c)
      disposables.push(tex)
      const paint = () => {
        if (!g) return
        g.setTransform(SS, 0, 0, SS, 0, 0)
        g.imageSmoothingEnabled = true
        draw(g, logical)
        tex.needsUpdate = true
      }
      paint()
      fontRedraws.push(paint)
      return { c, g, tex, paint }
    }

    const TB = createGeoBuffers()
    const TD = createGeoBuffers()
    // exterior trim (tower facade, rooftop rails, pavilion): its own mesh so lab_exterior.glb can replace it without the basement trim in TD
    const TX = createGeoBuffers()
    const LD = createGeoBuffers() // the lab interior (scaled by LAB_SCALE in the scene)
    const CY: RGB = hexToUnitRgb('#00e5ff')
    const MG: RGB = hexToUnitRgb('#ff2bd6')
    const AM: RGB = hexToUnitRgb('#ffb000')
    const VL: RGB = hexToUnitRgb('#8f6bff')
    const DK: RGB = [0.07, 0.08, 0.12]
    const DK2: RGB = [0.045, 0.055, 0.09]
    const PNL: RGB = [0.22, 0.24, 0.3]
    const PNL2: RGB = [0.14, 0.15, 0.2]
    const FL: RGB = [0.06, 0.065, 0.09]
    const GR: RGB = [0.3, 0.33, 0.4]
    const GR2: RGB = [0.19, 0.21, 0.27]

    /* ═══════════════ 1. EXTERIOR LAB TOWER & ROOFTOP (ROOF_Y = 48.5) ═══════════════ */
    pushBox(TB, 0, 0, -0.5, 30, 12, 28, [0.9, 0.92, 1], true, rnd)
    pushBox(TB, 0, 12, -1.4, 24, 36.2, 26.8, [1, 1, 1], true, rnd)
    pushBox(TX, 0, 12, 13.55, 30, 0.25, 0.25, CY, false)
    pushBox(TX, 0, 0.02, 15.0, 20, 0.02, 3, scaleRgb(AM, 0.25), false)
    pushBox(TX, 0, 0, 13.6, 12, 3, 0.3, scaleRgb(AM, 0.9), false)
    pushBox(TX, 0, 0, 13.7, 10, 2.6, 0.1, [0.05, 0.04, 0.03], false)

    for (let x = -9; x <= 9; x += 3) {
      pushBox(TX, x, 12.3, 12.04, 0.14, 35.8, 0.1, scaleRgb(CY, 0.38), false)
    }
    for (let y = 18; y < 48; y += 6) {
      pushBox(TX, 0, y, 12.04, 24, 0.14, 0.1, scaleRgb(MG, 0.42), false)
    }
    pushBox(TX, -12.05, 12, 12.05, 0.3, 36.4, 0.3, CY, false)
    pushBox(TX, 12.05, 12, 12.05, 0.3, 36.4, 0.3, CY, false)

    // Giant Exterior Project Screen Frame + Greebled Facade Rows
    pushBox(TX, 0, 22.4, 12.06, 19.6, 11.6, 0.3, [0.05, 0.06, 0.09], false)
    pushBox(TX, 0, 34.1, 12.14, 19.8, 0.25, 0.3, CY, false)
    pushBox(TX, 0, 22.2, 12.14, 19.8, 0.25, 0.3, CY, false)

    for (let y = 13.5; y < 47; y += 1.5) {
      if (y > 21.6 && y < 34.6) continue
      for (let x = -11.0; x < 11.0; x += 0.9 + rnd() * 1.2) {
        if (rnd() < 0.55) {
          pushBox(
            TX,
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
        TX,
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

    // Rooftop Deck, Railings & Grid
    pushBox(TX, 0, 48.2, -1.4, 24.4, 0.3, 27.0, DK2, false)
    // v4: the front rail has a gate opening (|x| < 2.6) where the landing-pad walkway arrives
    pushBox(TX, 0, ROOF_Y + 0.55, 11.85, 5.0, 0.05, 0.05, scaleRgb(AM, 0.8), false)
    pushBox(TX, 0, ROOF_Y + 0.95, 11.85, 5.0, 0.05, 0.05, scaleRgb(AM, 0.5), false)
    for (const sx of [-1, 1]) {
      pushBox(TX, sx * 7.2, ROOF_Y, 11.85, 9.2, 0.12, 0.12, scaleRgb(MG, 0.8), false)
      pushBox(TX, sx * 7.2, ROOF_Y + 1.0, 11.85, 9.2, 0.1, 0.1, scaleRgb(MG, 0.55), false)
      pushBox(TX, sx * 2.6, ROOF_Y, 11.85, 0.16, 1.2, 0.16, scaleRgb(AM, 0.9), false)
    }
    pushBox(TX, -11.65, ROOF_Y + 1.0, 7.3, 0.1, 0.12, 9.2, scaleRgb(MG, 0.75), false)
    pushBox(TX, 11.65, ROOF_Y + 1.0, 7.3, 0.1, 0.12, 9.2, scaleRgb(MG, 0.75), false)
    for (let x = -11.5; x <= 11.5; x += 2.3) {
      if (Math.abs(x) < 3) continue
      pushBox(TX, x, ROOF_Y, 11.85, 0.12, 1.05, 0.12, DK, false)
    }
    for (let z = 3.4; z <= 11.4; z += 2.0) {
      pushBox(TX, 0, ROOF_Y + 0.01, z, 22.8, 0.01, 0.05, scaleRgb(CY, 0.2), false)
    }
    for (let x = -10; x <= 10; x += 2.5) {
      pushBox(TX, x, ROOF_Y + 0.01, 7.3, 0.05, 0.01, 9.0, scaleRgb(CY, 0.2), false)
    }
    pushBox(TX, 0, ROOF_Y + 0.015, 6.2, 4.0, 0.01, 6.2, scaleRgb(AM, 0.22), false)

    // Exterior Pavilion Shell + Stepped Starship Fins on Roof
    const extMidZ = -5.6
    const extDepth = 16.8
    pushBox(TX, 0, ROOF_Y, extMidZ, 21.0, 5.8, extDepth, PNL2, false)
    pushBox(TX, -10.55, ROOF_Y, extMidZ, 0.5, 6.0, extDepth, GR, false)
    pushBox(TX, 10.55, ROOF_Y, extMidZ, 0.5, 6.0, extDepth, GR, false)
    pushBox(TX, 0, ROOF_Y + 6.0, extMidZ, 21.8, 0.45, extDepth + 0.4, GR, false)
    pushBox(TX, 0, ROOF_Y + 6.46, 2.95, 21.8, 0.14, 0.14, CY, false)
    pushBox(TX, 0, ROOF_Y + 6.46, -14.15, 21.8, 0.14, 0.14, CY, false)
    pushBox(TX, 10.85, ROOF_Y + 6.46, extMidZ, 0.14, 0.14, extDepth + 0.4, CY, false)
    pushBox(TX, -10.85, ROOF_Y + 6.46, extMidZ, 0.14, 0.14, extDepth + 0.4, CY, false)
    pushBox(TX, -6.2, ROOF_Y + 1.2, LAB_DOOR_Z + 0.19, 6.8, 0.1, 0.06, scaleRgb(CY, 0.7), false)
    pushBox(TX, 6.2, ROOF_Y + 1.2, LAB_DOOR_Z + 0.19, 6.8, 0.1, 0.06, scaleRgb(CY, 0.7), false)

    for (const sx of [-1, 1] as const) {
      for (let k = 0; k < 3; k++) {
        pushBox(
          TX,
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
          TX,
          sx * (5.2 + k * 1.45),
          ROOF_Y + 4.2 - k * 0.85,
          LAB_DOOR_Z + 0.55 - k * 0.12,
          0.4,
          0.1,
          1.18,
          scaleRgb(CY, 0.85),
          false,
        )
        pushBox(
          TX,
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

    pushBox(TX, -9.6, ROOF_Y, 7.6, 2.2, 1.5, 2.2, [0.09, 0.1, 0.15], false)
    pushBox(TX, -9.6, ROOF_Y + 1.52, 7.6, 1.8, 0.08, 1.6, scaleRgb(CY, 0.45), false)
    pushBox(TX, 9.6, ROOF_Y, 7.6, 2.1, 1.25, 2.1, [0.09, 0.1, 0.15], false)
    pushBox(TX, 10.2, ROOF_Y, -12.0, 0.35, 14.0, 0.35, [0.12, 0.13, 0.2], false)
    pushBox(TX, 12.3, 40.6, 10.5, 2.2, 0.18, 0.18, DK, false)
    pushBox(TX, 12.3, 31.4, 10.5, 2.2, 0.18, 0.18, DK, false)

    /* ═══════════════ 2. GRAND TWO-HALL STARSHIP LAB (LAB_Y = -80.0, 34x42x11.6) ═══════════════ */
    const Y = LAB_Y
    // Floor, Grid & Ceiling Light Bars (Z ∈ [-14.3, +26.2], X ∈ [-16, +16])
    pushBox(LD, 0, Y - 0.2, 6, 34, 0.2, 42, FL, false)
    for (let z = -14; z <= 26; z += 2) {
      pushBox(LD, 0, Y + 0.012, z, 32, 0.01, 0.05, scaleRgb(CY, 0.2), false)
    }
    for (let x = -16; x <= 16; x += 2) {
      pushBox(LD, x, Y + 0.012, 6, 0.05, 0.01, 40, scaleRgb(CY, 0.2), false)
    }
    // ceiling with a central atrium opening (x ∈ [-9, 9], z ∈ [-12, 5]) + clerestory tower, mezzanine balconies and a cross bridge (v5)
    const CEIL: RGB = [0.05, 0.055, 0.08]
    pushBox(LD, -13, Y + 11.6, 6, 8, 0.3, 42, CEIL, false)
    pushBox(LD, 13, Y + 11.6, 6, 8, 0.3, 42, CEIL, false)
    pushBox(LD, 0, Y + 11.6, -13.5, 18, 0.3, 3, CEIL, false)
    pushBox(LD, 0, Y + 11.6, 16, 18, 0.3, 22, CEIL, false)
    // clerestory walls + roof over the atrium
    pushBox(LD, 0, Y + 11.9, -12, 18.4, 5.5, 0.4, PNL2, false)
    pushBox(LD, 0, Y + 11.9, 5, 18.4, 5.5, 0.4, PNL2, false)
    pushBox(LD, -9, Y + 11.9, -3.5, 0.4, 5.5, 17.4, PNL2, false)
    pushBox(LD, 9, Y + 11.9, -3.5, 0.4, 5.5, 17.4, PNL2, false)
    pushBox(LD, 0, Y + 17.4, -3.5, 19, 0.4, 18.2, CEIL, false)
    for (const yy of [11.9, 17.2]) {
      pushBox(LD, 0, Y + yy, -12.05, 18.4, 0.12, 0.1, CY, false)
      pushBox(LD, 0, Y + yy, 5.05, 18.4, 0.12, 0.1, CY, false)
      pushBox(LD, -9.05, Y + yy, -3.5, 0.1, 0.12, 17.4, CY, false)
      pushBox(LD, 9.05, Y + yy, -3.5, 0.1, 0.12, 17.4, CY, false)
    }
    // mezzanine: hung balconies along both long walls + a bridge across the atrium (decor, above head height)
    for (const sd of [-1, 1] as const) {
      pushBox(LD, sd * 14.3, Y + 9.3, 6, 2.4, 0.3, 36, PNL2, false)
      pushBox(LD, sd * 15.45, Y + 9.6, 6, 0.1, 1.0, 36, scaleRgb(CY, 0.35), false)
      for (let z = -11; z <= 23; z += 4.4) {
        pushBox(LD, sd * 13.25, Y + 9.6, z, 0.1, 0.8, 0.1, PNL, false)
        pushBox(LD, sd * 14.3, Y + 9.6, z, 0.16, 2.0, 0.16, PNL, false) // tie rod up to the ceiling
      }
    }
    pushBox(LD, 0, Y + 10.0, -11, 31, 0.3, 1.8, PNL2, false)
    for (let x = -15; x <= 15; x += 3) pushBox(LD, x, Y + 10.3, -11.9, 0.1, 0.8, 0.1, PNL, false)
    for (const lx of [-8, 0, 8]) {
      pushBox(LD, lx, Y + 11.45, 6, 0.6, 0.12, 40, [0.82, 0.96, 1.0], false)
    }

    // Ribbed Side Bulkheads + Cyan Light Slits + Magenta Trim
    for (const sd of [-1, 1] as const) {
      for (let z = -13; z <= 25; z += 2.2) {
        pushBox(LD, sd * 16, Y, z, 0.6, 11.6, 2.0, PNL, false)
        pushBox(LD, sd * 15.65, Y, z + 1.05, 0.2, 11.6, 0.12, PNL2, false)
      }
      for (const sy of [2.2, 8.6]) {
        pushBox(LD, sd * 15.6, Y + sy, 6, 0.15, 0.12, 40, scaleRgb(CY, 0.7), false)
      }
      pushBox(LD, sd * 15.2, Y, 6, 1.4, 1.1, 40, PNL2, false)
      pushBox(LD, sd * 14.5, Y + 1.1, 6, 0.12, 0.08, 40, scaleRgb(MG, 0.8), false)
    }

    // North Bridge Back Wall, Main Project Screen Frame & Viewport Mullions
    pushBox(LD, 0, Y, -14.3, 34, 11.6, 0.6, PNL, false)
    pushBox(LD, 0, Y + 3.1, -13.9, 13.4, 7.6, 0.2, [0.03, 0.035, 0.05], false)
    pushBox(LD, 0, Y + 10.8, -13.85, 13.6, 0.2, 0.2, CY, false)
    pushBox(LD, 0, Y + 2.9, -13.85, 13.6, 0.2, 0.2, CY, false)
    for (const sx of [-1, 1] as const) {
      pushBox(LD, sx * 11.5, Y + 3.5, -13.95, 7.0, 5.6, 0.15, [0.02, 0.02, 0.03], false)
      for (let k = 0; k < 3; k++) {
        pushBox(LD, sx * (8.6 + k * 2.9), Y + 3.4, -13.8, 0.3, 5.8, 0.3, PNL2, false)
      }
      pushBox(LD, sx * 11.5, Y + 9.2, -13.8, 7.4, 0.25, 0.3, PNL2, false)
    }

    // Bridge Consoles with Blinking Indicator Buttons
    for (const sx of [-1, 1] as const) {
      for (let k = 0; k < 4; k++) {
        const cz = -11 + k * 2.4
        pushBox(LD, sx * 12.3, Y, cz, 2.4, 1.6, 1.8, PNL2, false)
        for (let i = 0; i < 8; i++) {
          pushBox(
            TD,
            sx * (11.3 + (i % 4) * 0.55),
            Y + 1.62,
            cz - 0.5 + Math.floor(i / 4) * 0.7,
            0.3,
            0.08,
            0.3,
            pick([CY, MG, AM, [0.2, 1.0, 0.55]]),
            false,
          )
        }
      }
    }

    // Central Holo Table (`skills` at (0, Y, -3))
    pushBox(LD, 0, Y, -3, 7.4, 1.1, 7.4, [0.12, 0.13, 0.18], false)
    pushBox(LD, 0, Y + 1.1, -3, 7.6, 0.12, 7.6, CY, false)
    pushBox(LD, 0, Y + 0.02, -3, 11.0, 0.01, 11.0, scaleRgb(CY, 0.15), false)

    // East Lab Elevator Airlock (`trapdoor` at (13.2, Y, 7.6))
    pushBox(LD, 14.0, Y, 7.6, 1.6, 9.0, 3.6, PNL, false)
    pushBox(LD, 13.15, Y, 7.6, 0.15, 7.2, 2.6, [0.03, 0.04, 0.06], false)
    pushBox(LD, 13.1, Y + 7.25, 7.6, 0.2, 0.2, 2.8, AM, false)
    pushBox(LD, 13.1, Y + 3.6, 6.2, 0.2, 7.2, 0.14, VL, false)
    pushBox(LD, 13.1, Y + 3.6, 9.0, 0.2, 7.2, 0.14, VL, false)

    // West Movie Corner Frame, Counter & Popcorn Tub (`hobbies` at (-15.14, Y + 5.4, -6.5))
    pushBox(LD, -15.35, Y + 2.2, -6.5, 0.2, 6.5, 4.5, [0.05, 0.05, 0.08], false)
    pushBox(LD, -15.2, Y + 8.45, -6.5, 0.2, 0.15, 4.6, MG, false)
    pushBox(LD, -15.2, Y + 2.3, -6.5, 0.2, 0.15, 4.6, MG, false)
    pushBox(LD, -15.2, Y + 2.3, -4.25, 0.2, 6.3, 0.15, MG, false)
    pushBox(LD, -15.2, Y + 2.3, -8.75, 0.2, 6.3, 0.15, MG, false)
    pushBox(LD, -14.2, Y, -6.5, 1.4, 1.1, 3.4, [0.1, 0.1, 0.14], false)
    pushBox(LD, -14.1, Y + 1.1, -7.4, 0.5, 0.7, 0.5, [0.9, 0.15, 0.15], false)
    pushBox(LD, -14.1, Y + 1.1, -7.4, 0.52, 0.68, 0.16, [0.98, 0.96, 0.92], false)
    pushBox(LD, -14.1, Y + 1.8, -7.4, 0.55, 0.25, 0.55, [1.0, 0.95, 0.72], false)

    // West Gym Corner (`gym` at (-15.14, Y + 5.0, +0.6)): Amber Frame + Barbell Rack + Bench
    pushBox(LD, -15.35, Y + 2.2, 0.6, 0.2, 6.0, 4.4, [0.05, 0.05, 0.08], false)
    pushBox(LD, -15.2, Y + 8.2, 0.6, 0.2, 0.15, 4.5, AM, false)
    pushBox(LD, -15.2, Y + 2.2, 0.6, 0.2, 0.15, 4.5, AM, false)
    pushBox(LD, -13.6, Y, 2.2, 1.4, 0.5, 0.5, [0.15, 0.16, 0.2], false)
    for (const rz of [1.8, 2.6]) {
      pushBox(LD, -13.6, Y + 0.5, rz, 0.3, 0.9, 0.3, [0.12, 0.13, 0.18], false)
    }
    pushBox(LD, -13.6, Y + 1.4, 2.2, 0.12, 0.12, 1.8, [0.6, 0.62, 0.7], false)
    for (const pz of [1.3, 3.1]) {
      pushBox(LD, -13.6, Y + 1.2, pz, 0.5, 0.5, 0.5, [0.9, 0.15, 0.6], false)
    }
    pushBox(LD, -13.2, Y, -0.8, 2.6, 0.6, 1.0, [0.12, 0.13, 0.18], false)

    // West Hiking Corner (`hiking` at (-15.14, Y + 4.8, +6.6)): Cyan Frame + Diorama Pedestal
    pushBox(LD, -15.35, Y + 2.2, 6.6, 0.2, 5.0, 6.0, [0.05, 0.05, 0.08], false)
    pushBox(LD, -15.2, Y + 7.2, 6.6, 0.2, 0.15, 6.1, CY, false)
    pushBox(LD, -13.2, Y, 6.6, 3.6, 1.0, 2.4, [0.09, 0.11, 0.18], false)

    // East Tennis Arcade Cabinet (`tennis` at (15.1, Y, 1.8))
    pushBox(LD, 15.1, Y, 1.8, 1.6, 6.2, 2.6, [0.12, 0.13, 0.2], false)
    pushBox(LD, 14.25, Y + 1.6, 1.8, 0.1, 0.15, 2.2, MG, false)
    pushBox(LD, 14.3, Y + 5.8, 1.8, 0.2, 0.4, 2.6, MG, false)
    pushBox(LD, 14.5, Y + 2.4, 1.8, 0.8, 0.25, 2.2, [0.08, 0.09, 0.13], false)

    /* ── v3.3 Expansion: Pillared Archway (Z = 10) + Front Hall (Z ∈ [10, 26.2]) ── */
    for (const sx of [-1, 1] as const) {
      pushBox(LD, sx * 9, Y, 10, 1.2, 11.6, 1.2, PNL, false)
      pushBox(LD, sx * 9, Y, 10.65, 1.25, 11.6, 0.1, scaleRgb(CY, 0.5), false)
    }
    pushBox(LD, 0, Y + 10.2, 10, 19.0, 1.4, 1.4, PNL2, false)
    pushBox(LD, 0, Y + 10.15, 10.75, 19.0, 0.12, 0.12, MG, false)

    // Front South Bulkhead Wall + Amber Exit Door Frame (`exit` at (0, Y, 26))
    pushBox(LD, -10, Y, 26.2, 13.0, 11.6, 0.6, PNL, false)
    pushBox(LD, 10, Y, 26.2, 13.0, 11.6, 0.6, PNL, false)
    pushBox(LD, 0, Y + 8.2, 26.2, 7.0, 3.4, 0.6, PNL, false)
    for (const sx of [-1, 1] as const) {
      pushBox(LD, sx * 3.55, Y, 25.85, 0.25, 8.2, 0.25, AM, false)
    }
    pushBox(LD, 0, Y + 8.05, 25.85, 7.35, 0.25, 0.25, AM, false)
    pushBox(LD, 0, Y + 0.02, 24.6, 6.0, 0.01, 2.4, scaleRgb(AM, 0.22), false)

    // Front Hall Right: Electronics Bench (`bench` at (11.5, Y, 18))
    pushBox(LD, 11.5, Y, 18, 3.0, 1.8, 5.4, PNL2, false)
    pushBox(LD, 11.5, Y + 1.8, 18, 3.2, 0.12, 5.6, scaleRgb(CY, 0.6), false)
    pushBox(LD, 13.4, Y + 1.92, 18, 0.8, 3.0, 5.0, [0.1, 0.11, 0.16], false)
    // ESP32 PCB + chip + module
    pushBox(LD, 10.9, Y + 1.92, 16.4, 1.2, 0.12, 0.8, [0.08, 0.45, 0.25], false)
    pushBox(LD, 10.7, Y + 2.04, 16.4, 0.5, 0.06, 0.4, [0.75, 0.78, 0.82], false)
    pushBox(LD, 11.2, Y + 2.04, 16.2, 0.18, 0.08, 0.18, [0.1, 0.25, 0.8], false)
    // White Solderless Breadboard + Jumper Rails
    pushBox(LD, 10.9, Y + 1.92, 17.6, 1.6, 0.1, 0.9, [0.92, 0.92, 0.95], false)
    for (let i = 0; i < 6; i++) {
      pushBox(LD, 10.4 + i * 0.25, Y + 2.02, 17.6, 0.05, 0.03, 0.7, [0.2, 0.2, 0.25], false)
    }
    // Soldering Stand + Glowing Orange Tip + Scope Housing
    pushBox(LD, 11.8, Y + 1.92, 20.1, 0.5, 0.3, 0.5, [0.15, 0.15, 0.2], false)
    pushBox(LD, 11.8, Y + 2.2, 20.1, 0.06, 0.9, 0.06, [0.6, 0.6, 0.65], false)
    pushBox(LD, 11.8, Y + 3.1, 20.1, 0.12, 0.12, 0.12, [1.0, 0.45, 0.1], false)
    pushBox(LD, 13.1, Y + 1.92, 18.6, 0.5, 1.6, 2.2, [0.09, 0.11, 0.18], false)

    // Front Hall Left: Awards Lounge (`awards` at (-15.0, Y, 16..20))
    pushBox(LD, -15.35, Y + 2.4, 16, 0.2, 5.8, 6.4, [0.05, 0.05, 0.08], false)
    for (const sy of [3.4, 5.2, 7.0]) {
      pushBox(LD, -14.9, Y + sy, 16, 0.9, 0.12, 6.0, PNL2, false)
    }
    pushBox(LD, -15.2, Y + 8.3, 16, 0.2, 0.15, 6.5, AM, false)
    for (const [py, pz, pc] of [
      [3.52, 14.4, AM],
      [3.52, 16.0, CY],
      [5.32, 15.0, MG],
      [5.32, 17.2, AM],
      [7.12, 16.0, CY],
    ] as Array<[number, number, RGB]>) {
      pushBox(LD, -14.8, Y + py, pz, 0.4, 0.9, 0.7, scaleRgb(pc, 0.5), false)
      pushBox(LD, -14.8, Y + py, pz, 0.45, 0.15, 0.75, [0.15, 0.15, 0.2], false)
    }
    // Lounge Couch + Coffee Table + Potted Cyber-Plants
    pushBox(LD, -12.6, Y, 20, 2.4, 1.0, 4.2, [0.2, 0.06, 0.22], false)
    pushBox(LD, -13.6, Y + 1.0, 20, 0.6, 1.6, 4.2, [0.2, 0.06, 0.22], false)
    pushBox(LD, -12.6, Y + 1.0, 20, 2.6, 0.1, 4.4, MG, false)
    pushBox(LD, -9.4, Y, 20, 1.6, 0.7, 1.6, PNL2, false)
    for (const [px, pz] of [
      [-14, 12.4],
      [13.4, 24.8],
      [-13.4, 24.8],
    ] as const) {
      pushBox(LD, px, Y, pz, 1.2, 1.2, 1.2, [0.12, 0.13, 0.18], false)
      pushBox(LD, px, Y + 1.2, pz, 0.9, 1.6, 0.9, [0.1, 0.45, 0.3], false)
      pushBox(LD, px, Y + 2.8, pz, 0.6, 0.8, 0.6, [0.15, 0.6, 0.4], false)
    }

    // Reception Desk & Lab Data Terminal (`lectern` at (-5, Y, 21)) + Resume & Comms Stations
    pushBox(LD, -5, Y, 21, 4.4, 1.3, 1.6, PNL2, false)
    pushBox(LD, -5, Y + 1.3, 21, 4.6, 0.12, 1.8, CY, false)
    pushBox(LD, -5, Y + 0.02, 21, 6.0, 0.01, 3.2, scaleRgb(CY, 0.14), false)
    pushBox(LD, -14.2, Y, 23.6, 1.4, 4.2, 2.2, PNL2, false)
    pushBox(LD, -14.2, Y + 4.2, 23.6, 1.5, 0.14, 2.3, AM, false)
    pushBox(LD, 14.2, Y, 23.6, 1.4, 3.6, 2.2, PNL2, false)
    pushBox(LD, 14.2, Y + 3.6, 23.6, 1.5, 0.14, 2.3, CY, false)

    /* ═══════════════ 3. SERVER-ROOM LAB BASEMENT (BASEMENT_Y = -140.0) ═══════════════ */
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
    // v4 realistic-lite: lit PBR surfaces. Saturated vertex colours (neon trims, amber rings) self-illuminate so they bloom.
    const bMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.6,
      metalness: 0.2,
      emissive: 0xffffff,
      emissiveMap: winTex,
      emissiveIntensity: 1.3,
      envMapIntensity: 0.3,
    })
    const dMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      roughness: 0.55,
      metalness: 0.35,
      envMapIntensity: 0.5,
    })
    dMat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_COLOR
        {
          float mx = max(vColor.r, max(vColor.g, vColor.b));
          float mn = min(vColor.r, min(vColor.g, vColor.b));
          float sat = (mx - mn) / max(mx, 1e-4);
          totalEmissiveRadiance += vColor.rgb * 1.5 * smoothstep(0.55, 0.8, sat) * step(0.02, mx);
        }
        #endif`,
      )
    }
    const tbGeo = buildMergedBufferGeometry(TB)
    const tdGeo = buildMergedBufferGeometry(TD)
    const txGeo = buildMergedBufferGeometry(TX)
    const ldGeo = buildMergedBufferGeometry(LD)
    disposables.push(winTex, bMat, dMat, tbGeo, tdGeo, txGeo, ldGeo)

    /* ═══════════════ 4. PIXEL POSTERS, SIGNS, LIVE SCOPE & SKILL SPRITES ═══════════════ */
    const statusC = mkCanvasTex(48, 24, (g) => {
      g.fillStyle = '#021a10'
      g.fillRect(0, 0, 48, 24)
      g.strokeStyle = '#38ff9c'
      g.strokeRect(0.5, 0.5, 47, 23)
      g.fillStyle = '#38ff9c'
      g.font = '8px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('LAB-01', 4, 3)
      g.fillText('ONLINE', 4, 13)
    })

    const bladeC = mkCanvasTex(20, 52, (g) => {
      g.fillStyle = '#05060d'
      g.fillRect(0, 0, 20, 52)
      g.strokeStyle = '#ffffff'
      g.strokeRect(0.5, 0.5, 19, 51)
      g.fillStyle = '#ffffff'
      g.font = '13px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
      g.textBaseline = 'top'
      ;['实', '验', '室'].forEach((ch, idx) => g.fillText(ch, 3, 5 + idx * 15))
    })

    const podiumC = mkCanvasTex(80, 16, (g) => {
      g.fillStyle = '#05060d'
      g.fillRect(0, 0, 80, 16)
      g.fillStyle = '#ffffff'
      g.font = '10px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('W.LI  LAB', 6, 3)
    })

    const headerC = mkCanvasTex(128, 24, (g) => {
      g.fillStyle = '#05060d'
      g.fillRect(0, 0, 128, 24)
      g.strokeStyle = '#ffb000'
      g.strokeRect(1, 1, 126, 22)
      g.fillStyle = '#ffb000'
      g.font = '700 12px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('LAB 实验室', 64, 12)
    })

    const hobbiesHeaderC = mkCanvasTex(64, 20, (g) => {
      g.fillStyle = '#05060d'
      g.fillRect(0, 0, 64, 20)
      g.fillStyle = '#ff2bd6'
      g.font = '7px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('HOBBIES', 2, 1)
      g.fillStyle = '#00e5ff'
      g.font = '8px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
      g.fillText('兴趣 · 电影', 2, 10)
    })

    // v3.2 Gym Pixel Lifter Poster (48x64)
    const gymC = mkCanvasTex(48, 64, (g) => {
      g.fillStyle = '#05060d'
      g.fillRect(0, 0, 48, 64)
      g.strokeStyle = '#ffb000'
      g.strokeRect(0.5, 0.5, 47, 63)
      g.fillStyle = '#ffb000'
      g.font = '7px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('GYM', 15, 3)
      g.fillStyle = '#00e5ff'
      g.font = '8px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
      g.fillText('健身', 16, 12)
      g.fillStyle = '#d8f6ff'
      g.fillRect(21, 30, 6, 10)
      g.fillRect(22, 25, 4, 4)
      g.fillRect(16, 28, 4, 2)
      g.fillRect(28, 28, 4, 2)
      g.fillRect(21, 40, 2, 8)
      g.fillRect(25, 40, 2, 8)
      g.fillStyle = '#8094aa'
      g.fillRect(8, 26, 32, 2)
      g.fillStyle = '#ff2bd6'
      g.fillRect(6, 23, 4, 8)
      g.fillRect(38, 23, 4, 8)
      g.fillStyle = '#8094aa'
      g.font = '5px "Inter", sans-serif'
      g.fillText('LIFT · RUN', 8, 52)
    })

    // v3.2 Hiking Pixel Mountain Trail Poster (64x48)
    const hikeC = mkCanvasTex(64, 48, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 48)
      gr.addColorStop(0, '#0b0a24')
      gr.addColorStop(1, '#2c1048')
      g.fillStyle = gr
      g.fillRect(0, 0, 64, 48)
      g.fillStyle = '#1d2b4a'
      g.beginPath()
      g.moveTo(0, 48)
      g.lineTo(14, 22)
      g.lineTo(26, 34)
      g.lineTo(40, 12)
      g.lineTo(64, 40)
      g.lineTo(64, 48)
      g.fill()
      g.fillStyle = '#d8f6ff'
      g.beginPath()
      g.moveTo(36, 18)
      g.lineTo(40, 12)
      g.lineTo(44, 18)
      g.fill()
      g.fillStyle = '#ffb000'
      for (let i = 0; i < 9; i++) g.fillRect(6 + i * 4, Math.floor(44 - i * 3.4), 1, 1)
      g.fillStyle = '#ff2bd6'
      g.fillRect(40, 6, 1, 6)
      g.fillRect(41, 6, 4, 2)
      g.fillStyle = '#00e5ff'
      g.font = '6px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('HIKING', 2, 2)
      g.font = '7px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
      g.fillText('爬山', 2, 9)
    })

    // v3.2 Tennis Arcade Court Screen (48x36)
    const tennisC = mkCanvasTex(48, 36, (g) => {
      g.fillStyle = '#04210f'
      g.fillRect(0, 0, 48, 36)
      g.strokeStyle = '#38ff9c'
      g.strokeRect(2.5, 2.5, 43, 31)
      g.fillStyle = '#38ff9c'
      for (let y = 4; y < 33; y += 3) g.fillRect(23, y, 1, 2)
      g.fillRect(5, 12, 2, 8)
      g.fillRect(41, 16, 2, 8)
      g.fillStyle = '#ffe14a'
      g.fillRect(30, 15, 2, 2)
      g.font = '5px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillStyle = '#38ff9c'
      g.fillText('TENNIS', 14, 27)
    })

    // v3.3 Electronics Bench Live MPU6050 Scope (48x32)
    const scopeCanvas = document.createElement('canvas')
    scopeCanvas.width = 48
    scopeCanvas.height = 32
    const scopeCtx = scopeCanvas.getContext('2d')
    const scopeTex = makePixelCanvasTexture(scopeCanvas)
    disposables.push(scopeTex)
    const drawScope = (tt: number) => {
      if (!scopeCtx) return
      scopeCtx.imageSmoothingEnabled = false
      scopeCtx.fillStyle = '#02140f'
      scopeCtx.fillRect(0, 0, 48, 32)
      scopeCtx.fillStyle = '#0a3a2c'
      for (let x = 0; x < 48; x += 6) scopeCtx.fillRect(x, 0, 1, 32)
      for (let y = 0; y < 32; y += 6) scopeCtx.fillRect(0, y, 48, 1)
      scopeCtx.fillStyle = '#38ff9c'
      for (let x = 0; x < 48; x++) {
        const y = 16 + Math.round(Math.sin(x * 0.35 + tt * 0.12) * 6 + Math.sin(x * 0.9 + tt * 0.3) * 2)
        scopeCtx.fillRect(x, y, 1, 1)
      }
      scopeCtx.fillStyle = '#ffe14a'
      scopeCtx.font = '5px "Inter", sans-serif'
      scopeCtx.textBaseline = 'top'
      scopeCtx.fillText('MPU6050 AX', 1, 1)
      scopeTex.needsUpdate = true
    }
    drawScope(0)

    // v3.3 Exit Sign ("EXIT // 出口 ▸ 屋顶") & Awards Header Sign
    const exitSignC = mkCanvasTex(72, 16, (g) => {
      g.fillStyle = '#05060d'
      g.fillRect(0, 0, 72, 16)
      g.strokeStyle = '#ffb000'
      g.strokeRect(0.5, 0.5, 71, 15)
      g.fillStyle = '#ffb000'
      g.font = '7px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('EXIT', 4, 4)
      g.fillStyle = '#d8f6ff'
      g.font = '8px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
      g.fillText('出口 ▸ 屋顶', 26, 3)
    })

    const awardsHeaderC = mkCanvasTex(56, 14, (g) => {
      g.fillStyle = '#05060d'
      g.fillRect(0, 0, 56, 14)
      g.fillStyle = '#ffb000'
      g.font = '7px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('AWARDS', 4, 3)
    })

    // 3-Peak Wireframe Mountain Diorama (for `hiking` pedestal)
    const mtnGroup = new THREE.Group()
    const mtnFillMat = new THREE.MeshStandardMaterial({ color: 0x26345a, roughness: 0.5, metalness: 0.3 })
    const mtnEdgeMat = new THREE.LineBasicMaterial({ color: 0x00e5ff })
    disposables.push(mtnFillMat, mtnEdgeMat)
    for (const [mx, mz, mr, mh] of [
      [0, 0, 1.6, 3.0],
      [1.4, 0.4, 1.1, 2.0],
      [-1.2, 0.3, 1.0, 1.6],
    ] as const) {
      const cGeo = new THREE.ConeGeometry(mr, mh, 5)
      const eGeo = new THREE.EdgesGeometry(cGeo)
      disposables.push(cGeo, eGeo)
      const m = new THREE.Mesh(cGeo, mtnFillMat)
      m.position.set(mx, mh / 2, mz)
      mtnGroup.add(m)
      const e = new THREE.LineSegments(eGeo, mtnEdgeMat)
      e.position.copy(m.position)
      mtnGroup.add(e)
    }

    // Orbiting Skill Sprites around Central Holo Table (fed from content.profile.skills)
    const rawSkillWords = content.profile.skills.flatMap((grp) => grp.items)
    const fallbackSkills = [
      'ESP32',
      'C++',
      'REACT',
      'JAVA',
      'PYTHON',
      'SUPABASE',
      'POSTGRES',
      'PLAYWRIGHT',
      'MPU6050',
      'I2C',
    ]
    // 8 labels, taking one skill from each group in turn (languages, frameworks, databases, hardware) for a balanced mix
    const groups = content.profile.skills.map((grp) => grp.items)
    const mixed: string[] = []
    for (let k = 0; mixed.length < 8 && groups.some((g) => k < g.length); k++) {
      for (const g of groups) if (k < g.length && mixed.length < 8) mixed.push(g[k])
    }
    const skillLabels = (rawSkillWords.length >= 6 ? mixed : fallbackSkills.slice(0, 8)).map((w) => w.toUpperCase().slice(0, 12))

    // Ring layout that never stacks two labels on screen: each sprite is sized to its text (no stretching or clipping),
    // neighbours sit on different tiers, and so do opposite labels (i and i+4 differ in i % 3), so the front and
    // back of the ring never overlap when the visitor looks at the table head-on.
    const LABEL_H = 0.4 // metres per sprite height (24 px canvas)
    const TIER = 0.62 // vertical step between the three tiers (> LABEL_H, so tiers never touch)
    const skillOrbitGroup = new THREE.Group()
    skillLabels.forEach((word, i) => {
      // 14 px Inter on a 24 px logical canvas (supersampled by mkCanvasTex) so the glyphs stay sharp when the sprite is ~2 m wide
      const cw = 16 + word.length * 16 // generous width per glyph; the text is centred
      const sc = mkCanvasTex(cw, 24, (g) => {
        g.clearRect(0, 0, cw, 24)
        g.fillStyle = i % 2 ? '#4fc8ff' : '#ff6ad5'
        g.font = '700 14px "Inter", sans-serif'
        g.textBaseline = 'top'
        g.textAlign = 'center'
        g.fillText(word, cw / 2, 4, cw - 4)
      })
      const spMat = new THREE.SpriteMaterial({
        map: sc.tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      disposables.push(spMat)
      const sp = new THREE.Sprite(spMat)
      sp.scale.set((LABEL_H * cw) / 24, LABEL_H, 1)
      const angle = (i / skillLabels.length) * Math.PI * 2
      sp.position.set(Math.cos(angle) * 3.4, ((i % 3) - 1) * TIER, Math.sin(angle) * 3.4)
      skillOrbitGroup.add(sp)
    })

    const posterBundle = createProjectHailMaryPosterTexture(content.hobbies?.movies[0]?.poster)
    const viewportTex = createCityViewportTexture()
    disposables.push(posterBundle.texture, viewportTex)

    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => {
        fontRedraws.forEach((fn) => fn())
        posterBundle.redraw()
      })
    }

    const coneGeo = new THREE.ConeGeometry(4, 90, 8, 1, true)
    coneGeo.translate(0, -45, 0)
    const ringGeo1 = new THREE.EdgesGeometry(new THREE.TorusGeometry(4, 0.35, 4, 6))
    const ringGeo2 = new THREE.EdgesGeometry(new THREE.TorusGeometry(2.6, 0.25, 4, 6))
    const dishEdgesGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(1.8, 0.4, 0.7, 8, 1, true))
    const holoIcoEdges = new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.8, 1))
    const holoOrbitEdges = new THREE.EdgesGeometry(new THREE.TorusGeometry(2.8, 0.05, 3, 24))
    disposables.push(coneGeo, ringGeo1, ringGeo2, dishEdgesGeo, holoIcoEdges, holoOrbitEdges)

    return {
      tbGeo,
      tdGeo,
      txGeo,
      ldGeo,
      bMat,
      dMat,
      statusTex: statusC.tex,
      bladeTex: bladeC.tex,
      podiumTex: podiumC.tex,
      headerTex: headerC.tex,
      hobbiesHeaderTex: hobbiesHeaderC.tex,
      gymTex: gymC.tex,
      hikeTex: hikeC.tex,
      tennisTex: tennisC.tex,
      scopeTex,
      drawScope,
      exitSignTex: exitSignC.tex,
      awardsHeaderTex: awardsHeaderC.tex,
      mtnGroup,
      skillOrbitGroup,
      posterTex: posterBundle.texture,
      viewportTex,
      coneGeo,
      ringGeo1,
      ringGeo2,
      dishEdgesGeo,
      holoIcoEdges,
      holoOrbitEdges,
      dispose: () => disposables.forEach((d) => d.dispose()),
    }
  }, [content.hobbies, content.profile.skills, layout.basementEndZ, layout.tunnelZ])

  useEffect(() => () => staticResources.dispose(), [staticResources])

  // Mount imperative mtnGroup + skillOrbitGroup cleanly
  useEffect(() => {
    const mHolder = mtnGroupRef.current
    const sHolder = skillOrbitGroupRef.current
    if (mHolder) mHolder.add(staticResources.mtnGroup)
    if (sHolder) sHolder.add(staticResources.skillOrbitGroup)
    return () => {
      if (mHolder) mHolder.remove(staticResources.mtnGroup)
      if (sHolder) sHolder.remove(staticResources.skillOrbitGroup)
    }
  }, [staticResources, lab])

  // Live Sign Wall Canvas Texture (256x142 matching 4.03x2.23m lab.glb quad; shows latest guestbook `signs` cleanly!)
  const activeSigns = signs.length > 0 ? signs.slice(0, 4) : SEED_SIGNS
  const signalBoardTex = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 142
    const g = c.getContext('2d')
    if (g) {
      g.imageSmoothingEnabled = false
      g.fillStyle = '#050810'
      g.fillRect(0, 0, 256, 142)
      g.strokeStyle = '#1cc8e8'
      g.lineWidth = 2
      g.strokeRect(2, 2, 252, 138)
      g.fillStyle = '#0b1826'
      g.fillRect(4, 4, 248, 22)
      g.fillStyle = '#24d4f0'
      g.font = '700 13px "Inter", sans-serif'
      g.textBaseline = 'top'
      g.fillText('SIGN WALL', 10, 8)
      g.fillStyle = '#d8f6ff'
      g.font = '14px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
      activeSigns.forEach((sg, idx) => {
        const line = `> ${sg.author.slice(0, 10)}: ${sg.message.slice(0, 28)}`
        g.fillText(line, 10, 34 + idx * 21)
      })
      g.fillStyle = '#ff4ad8'
      g.font = '13px "Inter", sans-serif'
      g.fillText('> sign the wall_', 10, 120)
    }
    return makePixelCanvasTexture(c)
  }, [activeSigns])
  useEffect(() => () => signalBoardTex.dispose(), [signalBoardTex])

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
      holoTableProjRef.current.rotation.y += 0.01 * step
      holoTableProjRef.current.position.y = LAB_Y + 4.0 + Math.sin(t * 0.04) * 0.15
    }
    if (holoTableRingRef.current) {
      holoTableRingRef.current.rotation.z += 0.02 * step
    }
    if (Math.floor(t) % 4 === 0) {
      staticResources.drawScope(t)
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
      {/* Merged trim of the procedural lab and server-room basement */}
      <mesh geometry={staticResources.tdGeo} material={staticResources.dMat} />

      {/* the authored tower exterior and rooftop (lab_exterior.glb); the procedural one below is its fallback */}
      {exterior && <primitive object={exterior.scene} />}

      {/* Rooftop airlock interaction proxy (walk in or press E / click to enter the Lab): invisible, kept with either exterior */}
      <group position={[0, ROOF_Y + 2.08, LAB_DOOR_Z + 0.22]} userData={{ rooftopDoor: true }}>
        <mesh position={[0, 0, 0.2]}>
          <boxGeometry args={[4.4, 4.4, 1.0]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>

      {/* ═══════════════ 1. LEGACY EXTERIOR TOWER & ROOFTOP (ROOF_Y = 48.5), only while lab_exterior.glb is missing ═══════════════ */}
      <group name="lab-exterior-legacy" visible={!exterior}>
      <mesh geometry={staticResources.tbGeo} material={staticResources.bMat} />
      <mesh geometry={staticResources.txGeo} material={staticResources.dMat} />
      <mesh position={[0, 28.2, 12.22]}>
        <planeGeometry args={[19, 10.7]} />
        <primitive object={projectShowcase.material} attach="material" />
      </mesh>
      <mesh position={[0, 8.6, 13.75]}>
        <planeGeometry args={[14, 2.6]} />
        <meshBasicMaterial
          map={staticResources.podiumTex}
          color="#00e5ff"
          transparent
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <mesh position={[13.3, 36, 10.5]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[3.4, 8.7]} />
        <meshBasicMaterial
          map={staticResources.bladeTex}
          color="#ff2bd6"
          transparent
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Angled Pavilion Visor + LAB 实验室 Header */}
      <mesh position={[0, ROOF_Y + 4.12, LAB_DOOR_Z + 1.05]} rotation={[0.35, 0, 0]}>
        <boxGeometry args={[21.4, 0.28, 2.6]} />
        <meshStandardMaterial roughness={0.4} metalness={0.65} envMapIntensity={0.9} color="#3a4150" />
      </mesh>
      <mesh position={[0, ROOF_Y + 3.66, LAB_DOOR_Z + 2.26]}>
        <boxGeometry args={[21.4, 0.12, 0.12]} />
        <meshBasicMaterial color="#00e5ff" />
      </mesh>
      <mesh position={[0, ROOF_Y + 4.98, LAB_DOOR_Z + 0.55]}>
        <planeGeometry args={[5.4, 1.02]} />
        <meshBasicMaterial map={staticResources.headerTex} />
      </mesh>

      {/* Rooftop Hexagonal Amber Airlock Door (visual only; the interaction proxy is above) */}
      <group position={[0, ROOF_Y + 2.08, LAB_DOOR_Z + 0.22]}>
        <mesh rotation={[0, 0, Math.PI / 6]}>
          <circleGeometry args={[2.02, 6]} />
          <meshBasicMaterial color="#070910" />
        </mesh>
        <mesh position={[0, 0, 0.02]} rotation={[0, 0, Math.PI / 6]}>
          <ringGeometry args={[2.0, 2.34, 6]} />
          <meshBasicMaterial color="#ffb000" side={THREE.DoubleSide} />
        </mesh>
      </group>
      <mesh ref={scanBarRef} position={[0, ROOF_Y + 1.4, LAB_DOOR_Z + 0.26]}>
        <planeGeometry args={[3.2, 0.1]} />
        <meshBasicMaterial color="#00e5ff" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[3.15, ROOF_Y + 2.35, LAB_DOOR_Z + 0.25]}>
        <planeGeometry args={[1.6, 0.85]} />
        <meshBasicMaterial map={staticResources.statusTex} />
      </mesh>

      {/* Radar Dish, Beacon, Holo Rings & Searchlights */}
      <group ref={dishRef} position={[-9.5, 51.4, -8.5]}>
        <mesh rotation={[-Math.PI / 2.6, 0, 0]}>
          <cylinderGeometry args={[1.8, 0.4, 0.7, 8, 1, true]} />
          <meshStandardMaterial roughness={0.4} metalness={0.65} envMapIntensity={0.9} color="#1a1f33" side={THREE.DoubleSide} />
        </mesh>
        <lineSegments geometry={staticResources.dishEdgesGeo} rotation={[-Math.PI / 2.6, 0, 0]}>
          <lineBasicMaterial color="#00e5ff" />
        </lineSegments>
        <mesh position={[0, -1, 0]}>
          <boxGeometry args={[0.3, 2, 0.3]} />
          <meshStandardMaterial roughness={0.4} metalness={0.65} envMapIntensity={0.9} color="#12141f" />
        </mesh>
      </group>
      <mesh ref={beaconRef} position={[10.2, 62.6, -12.0]}>
        <boxGeometry args={[0.8, 0.8, 0.8]} />
        <meshBasicMaterial color="#ff2020" />
      </mesh>
      <group ref={ring1Ref} position={[0, 61.5, -5.6]} rotation={[Math.PI / 2, 0, 0]}>
        <lineSegments geometry={staticResources.ringGeo1}>
          <lineBasicMaterial
            color="#00e5ff"
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
          />
        </lineSegments>
        <lineSegments ref={ring2Ref} geometry={staticResources.ringGeo2}>
          <lineBasicMaterial
            color="#ff2bd6"
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
          />
        </lineSegments>
      </group>
      <mesh ref={beamLeftRef} geometry={staticResources.coneGeo} position={[-11.2, ROOF_Y, 8.2]}>
        <meshBasicMaterial
          color="#9fdcff"
          transparent
          opacity={0.07}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={beamRightRef} geometry={staticResources.coneGeo} position={[11.2, ROOF_Y, 8.2]}>
        <meshBasicMaterial
          color="#9fdcff"
          transparent
          opacity={0.07}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      </group>

      {/* ═══════════════ 2. GRAND TWO-HALL STARSHIP LAB (LAB_Y = -80.0) ═══════════════ */}
      {/* everything in this group is authored in the original lab units and scaled up by LAB_SCALE (see layout.ts) */}
      {lab?.holo && <group ref={skillOrbitGroupRef} position={lab.holo} />}
      {lab && <LabModelNode lab={lab} projectShowcase={projectShowcase} viewportTex={staticResources.viewportTex} scopeTex={staticResources.scopeTex} tennisTex={staticResources.tennisTex} signalTex={signalBoardTex} />}
      {/* procedural interior: only the fallback when lab.glb is absent */}
      {!lab && (
      <group position={[0, LAB_Y * (1 - LAB_SCALE), 0]} scale={LAB_SCALE} name="lab-interior">
      <mesh geometry={staticResources.ldGeo} material={staticResources.dMat} />
      <LabAtrium reducedMotion={reducedMotion} />

      {/* Night-City Viewports Flanking the Main Project Screen (X = ±11.5, Y = 6.3, Z = -13.85) */}
      {[-11.5, 11.5].map((vx) => (
        <mesh key={vx} position={[vx, LAB_Y + 6.3, -13.85]}>
          <planeGeometry args={[6.8, 5.4]} />
          <meshBasicMaterial map={staticResources.viewportTex} />
        </mesh>
      ))}

      {/* 2a. MAIN PROJECT SCREEN (`project-screen` at (0, LAB_Y + 6.95, -13.75)) */}
      <group
        position={[0, LAB_Y + 6.95, -13.75]}
        userData={{ stationId: 'project-screen' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[13.6, 7.8, 0.5]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'project-screen'}
          size={[13.5, 7.65, 0.35]}
          offset={[0, 0, 0]}
          color="#00e5ff"
        />
        <mesh>
          <planeGeometry args={[13.0, 7.3]} />
          <primitive object={projectShowcase.material} attach="material" />
        </mesh>
      </group>

      {/* 2b. CENTRAL SKILLS HOLO TABLE (`skills` at (0, LAB_Y, -3)) */}
      <group position={[0, LAB_Y, -3]} userData={{ stationId: 'skills' satisfies StationId }}>
        <mesh position={[0, 3.6, 0]}>
          <boxGeometry args={[7.8, 7.2, 7.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'skills'}
          size={[7.8, 5.8, 7.8]}
          offset={[0, 2.9, 0]}
          color="#00e5ff"
        />
        <mesh position={[0, 2.7, 0]}>
          <coneGeometry args={[3.2, 3.0, 16, 1, true]} />
          <meshBasicMaterial
            color="#4fc8ff"
            transparent
            opacity={0.08}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
      <group ref={holoTableProjRef} position={[0, LAB_Y + 4.0, -3]}>
        <lineSegments geometry={staticResources.holoIcoEdges}>
          <lineBasicMaterial
            color="#4fc8ff"
            transparent
            opacity={0.9}
            blending={THREE.AdditiveBlending}
          />
        </lineSegments>
        <lineSegments
          ref={holoTableRingRef}
          geometry={staticResources.holoOrbitEdges}
          rotation={[Math.PI / 2.3, 0, 0]}
        >
          <lineBasicMaterial
            color="#4fc8ff"
            transparent
            opacity={0.85}
            blending={THREE.AdditiveBlending}
          />
        </lineSegments>
        <group ref={skillOrbitGroupRef} />
      </group>

      {/* 2c. MOVIE CORNER (`hobbies` at (-15.14, LAB_Y + 5.4, -6.5)) */}
      <group
        position={[-15.14, LAB_Y + 5.4, -6.5]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'hobbies' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[4.8, 6.8, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'hobbies'}
          size={[4.7, 6.6, 0.4]}
          offset={[0, 0, 0]}
          color="#ff2bd6"
        />
        <mesh position={[0, 4.0, 0]}>
          <planeGeometry args={[4.4, 1.4]} />
          <meshBasicMaterial
            map={staticResources.hobbiesHeaderTex}
            transparent
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <mesh>
          <planeGeometry args={[4.0, 6.0]} />
          <meshBasicMaterial map={staticResources.posterTex} />
        </mesh>
        <mesh position={[0, 2.1, 1.65]} rotation={[0.35, 0, 0]}>
          <coneGeometry args={[3.0, 7.0, 12, 1, true]} />
          <meshBasicMaterial
            color="#ff6ad5"
            transparent
            opacity={0.05}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* 2d. GYM CORNER (`gym` at (-15.14, LAB_Y + 5.0, +0.6)) */}
      <group
        position={[-15.14, LAB_Y + 5.0, 0.6]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'gym' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[4.6, 6.2, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'gym'}
          size={[4.5, 6.0, 0.4]}
          offset={[0, 0.2, 0]}
          color="#ffb000"
        />
        <mesh>
          <planeGeometry args={[3.9, 5.2]} />
          <meshBasicMaterial map={staticResources.gymTex} />
        </mesh>
      </group>

      {/* 2e. HIKING CORNER (`hiking` at (-15.14, LAB_Y + 4.8, +6.6) + Mountain Diorama) */}
      <group position={[-13.2, LAB_Y + 1.0, 6.6]} ref={mtnGroupRef} />
      <group
        position={[-15.14, LAB_Y + 4.8, 6.6]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'hiking' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[6.2, 5.2, 0.9]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'hiking'}
          size={[6.1, 5.0, 0.4]}
          offset={[0, 0, 0]}
          color="#00e5ff"
        />
        <mesh>
          <planeGeometry args={[5.6, 4.2]} />
          <meshBasicMaterial map={staticResources.hikeTex} />
        </mesh>
      </group>

      {/* 2f. SIGNAL WALL (`sign-wall` at (15.3, LAB_Y + 5.2, -5.0)) */}
      <group
        position={[15.3, LAB_Y + 5.2, -5.0]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'sign-wall' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[6.4, 4.9, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'sign-wall'}
          size={[6.3, 4.8, 0.35]}
          offset={[0, 0, 0]}
          color="#00e5ff"
        />
        <mesh>
          <planeGeometry args={[6.0, 4.5]} />
          <meshBasicMaterial map={signalBoardTex} />
        </mesh>
      </group>

      {/* 2g. TENNIS ARCADE (`tennis` at (14.24, LAB_Y + 3.9, 1.8)) */}
      <group
        position={[14.24, LAB_Y + 3.9, 1.8]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'tennis' satisfies StationId }}
      >
        <mesh position={[0, -0.5, -0.5]}>
          <boxGeometry args={[2.8, 6.4, 2.0]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'tennis'}
          size={[2.7, 6.3, 1.8]}
          offset={[0, -0.8, -0.75]}
          color="#38ff9c"
        />
        <mesh>
          <planeGeometry args={[2.2, 1.65]} />
          <meshBasicMaterial map={staticResources.tennisTex} />
        </mesh>
      </group>

      {/* 2h. LAB ELEVATOR TO SERVER ROOM (`trapdoor` at (13.05, LAB_Y + 3.8, 7.6)) */}
      <group
        position={[13.05, LAB_Y + 3.8, 7.6]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'trapdoor' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[3.2, 7.6, 1.2]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'trapdoor'}
          size={[3.0, 7.4, 0.5]}
          offset={[0, 0, 0]}
          color="#8f6bff"
        />
        <HoloSignPlaque
          lines={stationSigns.trapdoor[locale]}
          accent="#8f6bff"
          position={[0, 0.6, 0.06]}
          scale={[2.2, 0.98]}
        />
      </group>

      {/* 2i. FRONT HALL RIGHT: ELECTRONICS BENCH (`bench` at (12.82, LAB_Y + 3.15, 18.6)) */}
      <group
        position={[12.82, LAB_Y + 3.15, 18.6]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'bench' satisfies StationId }}
      >
        <mesh position={[0.6, -0.6, 0.8]}>
          <boxGeometry args={[5.6, 4.4, 3.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'bench'}
          size={[5.6, 4.2, 3.2]}
          offset={[0.6, -0.9, 1.1]}
          color="#38ff9c"
        />
        <mesh>
          <planeGeometry args={[1.8, 1.2]} />
          <meshBasicMaterial map={staticResources.scopeTex} />
        </mesh>
      </group>

      {/* 2j. FRONT HALL LEFT: AWARDS LOUNGE (`awards` at (-15.14, LAB_Y + 5.4, 16.0)) */}
      <group
        position={[-15.14, LAB_Y + 5.4, 16.0]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'awards' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[6.6, 6.8, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'awards'}
          size={[6.5, 6.4, 1.1]}
          offset={[0, 0, 0.25]}
          color="#ffb000"
        />
        <mesh position={[0, 3.6, 0]}>
          <planeGeometry args={[3.6, 0.9]} />
          <meshBasicMaterial map={staticResources.awardsHeaderTex} />
        </mesh>
      </group>

      {/* 2k. RECEPTION LAB TERMINAL (`lectern` at (-5, LAB_Y + 2.1, 21)) */}
      <group
        position={[-5, LAB_Y + 2.1, 21]}
        rotation={[0, Math.PI, 0]}
        userData={{ stationId: 'lectern' satisfies StationId }}
      >
        <mesh position={[0, -0.4, 0]}>
          <boxGeometry args={[4.6, 3.2, 2.0]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'lectern'}
          size={[4.6, 2.9, 1.9]}
          offset={[0, -0.6, 0]}
          color="#00e5ff"
        />
        <HoloSignPlaque
          lines={stationSigns.lectern[locale]}
          accent="#00e5ff"
          position={[0, 0.2, 0.85]}
          scale={[2.2, 0.96]}
        />
      </group>

      {/* 2l. RESUME LOCKER (`resume-chest`) & COMMS TERMINAL (`contact-desk`) */}
      <group
        position={[-13.45, LAB_Y + 2.6, 23.6]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'resume-chest' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[2.5, 4.4, 1.6]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'resume-chest'}
          size={[2.4, 4.3, 1.5]}
          offset={[0, -0.4, -0.7]}
          color="#ffb000"
        />
        <HoloSignPlaque
          lines={stationSigns['resume-chest'][locale]}
          accent="#ffb000"
          position={[0, 0.2, 0.05]}
          scale={[1.95, 0.88]}
        />
      </group>
      <group
        position={[13.45, LAB_Y + 2.3, 23.6]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'contact-desk' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[2.5, 3.8, 1.6]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'contact-desk'}
          size={[2.4, 3.7, 1.5]}
          offset={[0, -0.4, -0.7]}
          color="#00e5ff"
        />
        <HoloSignPlaque
          lines={stationSigns['contact-desk'][locale]}
          accent="#00e5ff"
          position={[0, 0.2, 0.05]}
          scale={[1.95, 0.88]}
        />
      </group>

      {/* 2m. FRONT HALL EXIT DOOR (`exit` at (0, LAB_Y + 4.0, 26.0)) */}
      <group
        position={[0, LAB_Y + 4.0, 26.0]}
        rotation={[0, Math.PI, 0]}
        userData={{ stationId: 'exit' satisfies StationId }}
      >
        <mesh>
          <boxGeometry args={[7.0, 8.2, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'exit'}
          size={[7.2, 8.2, 0.4]}
          offset={[0, 0, 0]}
          color="#ffb000"
        />
        <mesh>
          <planeGeometry args={[6.8, 8.0]} />
          <meshBasicMaterial color="#140f06" />
        </mesh>
        <mesh position={[0, 5.1, 0.15]}>
          <planeGeometry args={[6.0, 1.3]} />
          <meshBasicMaterial map={staticResources.exitSignTex} />
        </mesh>
      </group>

      </group>
      )}

      {/* ═══════════════ 3. SERVER-ROOM LAB BASEMENT (BASEMENT_Y = -140.0) ═══════════════ */}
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
          active={highlighted === 'trapdoor'}
          size={[2.65, 3.0, 1.0]}
          offset={[0, 1.5, 0.15]}
          color="#8f6bff"
        />
        {/* B1 elevator: same door language as elevator.glb (dark frame, two steel leaves, amber jamb strips, header, call button) */}
        <mesh position={[0, 1.5, 0.05]}>
          <boxGeometry args={[2.9, 3.1, 0.3]} />
          <meshStandardMaterial color="#1c2432" roughness={0.5} metalness={0.6} />
        </mesh>
        <mesh position={[0, 1.2, 0.22]}>
          <boxGeometry args={[1.75, 2.4, 0.06]} />
          <meshBasicMaterial color="#05080e" />
        </mesh>
        {[-0.43, 0.43].map((x) => (
          <mesh key={x} position={[x, 1.2, 0.29]}>
            <boxGeometry args={[0.84, 2.36, 0.06]} />
            <meshStandardMaterial color="#6d7c8f" roughness={0.38} metalness={0.7} emissive="#1a2a3a" emissiveIntensity={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 1.2, 0.33]}>
          <boxGeometry args={[0.03, 2.36, 0.03]} />
          <meshBasicMaterial color="#03060b" />
        </mesh>
        {[-0.95, 0.95].map((x) => (
          <mesh key={x} position={[x, 1.25, 0.3]}>
            <boxGeometry args={[0.07, 2.3, 0.05]} />
            <meshBasicMaterial color="#e69b28" />
          </mesh>
        ))}
        <mesh position={[0, 2.6, 0.33]}>
          <boxGeometry args={[1.0, 0.26, 0.05]} />
          <meshBasicMaterial color="#071626" />
        </mesh>
        <mesh position={[0, 2.6, 0.365]}>
          <planeGeometry args={[0.9, 0.16]} />
          <meshBasicMaterial color="#24c8e8" />
        </mesh>
        <group position={[1.7, 1.25, 0.2]}>
          <mesh>
            <boxGeometry args={[0.24, 0.52, 0.09]} />
            <meshStandardMaterial color="#10161f" roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0.1, 0.055]}>
            <boxGeometry args={[0.1, 0.1, 0.03]} />
            <meshBasicMaterial color="#24c8e8" />
          </mesh>
          <mesh position={[0, -0.1, 0.055]}>
            <boxGeometry args={[0.1, 0.1, 0.03]} />
            <meshBasicMaterial color="#e69b28" />
          </mesh>
        </group>
        <pointLight position={[0, 3.2, 1.4]} color="#9fdcff" intensity={14} distance={9} decay={1.8} />
        <HoloSignPlaque
          lines={
            locale === 'zh'
              ? ['实验室电梯', '返回主层实验室', '[E] 上行']
              : ['ELEVATOR UP', 'Main Lab · Bridge', '[E] ASCEND']
          }
          accent="#8f6bff"
          position={[0, 3.45, 0.3]}
          scale={[1.6, 0.6]}
        />
      </group>

      {layout.bayPlacements.map((bay) => (
        <ServerProjectBay
          key={bay.stationId}
          bay={bay}
          locale={locale}
          highlighted={highlighted === bay.stationId}
        />
      ))}

      <group
        position={[0, BASEMENT_Y, layout.tunnelZ]}
        userData={{ stationId: 'tunnel' satisfies StationId }}
      >
        <mesh position={[0, 1.6, 0.2]}>
          <boxGeometry args={[4.4, 3.2, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <StationFocusOutline
          active={highlighted === 'tunnel'}
          size={[4.2, 3.1, 0.9]}
          offset={[0, 1.55, 0]}
          color="#ffb000"
        />
        <mesh ref={tunnelFlickerRef} position={[0, 3.35, -0.2]}>
          <planeGeometry args={[3.8, 0.16]} />
          <meshBasicMaterial color="#ff2bd6" transparent opacity={0.9} />
        </mesh>
        <mesh position={[0, 1.05, -0.25]} rotation={[0, 0, 0.13]}>
          <boxGeometry args={[4.4, 0.18, 0.06]} />
          <meshBasicMaterial color="#ffb000" />
        </mesh>
        <mesh position={[0, 1.85, -0.22]} rotation={[0, 0, -0.11]}>
          <boxGeometry args={[4.4, 0.18, 0.06]} />
          <meshBasicMaterial color="#ffb000" />
        </mesh>
        <mesh position={[0, 2.55, -0.18]}>
          <planeGeometry args={[2.8, 0.94]} />
          <meshBasicMaterial map={tunnelBannerTex} />
        </mesh>
      </group>
    </group>
  )
}
