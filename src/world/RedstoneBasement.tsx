import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Locale, PortfolioContent, Project, StationId } from '@/types/portfolio'
import { t } from '@/state'
import {
  createPlaqueTexture,
  drawBayTerminalCanvas,
  type VoxelTextureAtlas,
} from './textures'
import { BASEMENT_Y, type BayPlacement, type WorldLayout } from './layout'

interface RedstoneBasementProps {
  atlas: VoxelTextureAtlas
  layout: WorldLayout
  content: PortfolioContent
  locale: Locale
  focusedStation: StationId | null
}

/** Chapter-specific 3D Voxel Hardware / Software Workbench Diorama. */
const BayDiorama: React.FC<{ project: Project; accent: string }> = ({ project, accent }) => {
  const animRef = useRef<THREE.Group | null>(null)

  useFrame(({ clock }) => {
    if (!animRef.current) return
    const elapsed = clock.getElapsedTime()
    animRef.current.position.y = Math.sin(elapsed * 2.6) * 0.04
    animRef.current.rotation.y = Math.sin(elapsed * 1.1) * 0.16
  })

  if (project.chapter === '01' || project.id.includes('motion')) {
    // Bay 01: ESP32 + MPU6050 Wearable + OLED + SwiftUI Pulse Phone
    return (
      <group position={[0, 0.96, 0.36]}>
        {/* ESP32 + IMU PCB */}
        <mesh position={[-0.42, 0.05, 0]}>
          <boxGeometry args={[0.56, 0.06, 0.36]} />
          <meshLambertMaterial color="#065f46" />
        </mesh>
        {/* Cyan OLED micro-screen */}
        <mesh position={[-0.42, 0.1, 0.02]}>
          <boxGeometry args={[0.3, 0.04, 0.18]} />
          <meshBasicMaterial color="#38bdf8" />
        </mesh>
        {/* Forearm Band Prototype */}
        <mesh position={[0.05, 0.16, 0]}>
          <boxGeometry args={[0.26, 0.24, 0.28]} />
          <meshLambertMaterial color="#334155" />
        </mesh>
        {/* Upright iOS Companion Phone with PPG Heart Pulse */}
        <group ref={animRef} position={[0.48, 0.24, 0]}>
          <mesh rotation={[-0.2, 0, 0]}>
            <boxGeometry args={[0.26, 0.46, 0.05]} />
            <meshLambertMaterial color="#1e293b" />
          </mesh>
          <mesh position={[0, 0.02, 0.03]} rotation={[-0.2, 0, 0]}>
            <boxGeometry args={[0.2, 0.34, 0.01]} />
            <meshBasicMaterial color={accent} />
          </mesh>
        </group>
      </group>
    )
  }

  if (project.chapter === '02' || project.id.includes('internship') || project.id.includes('notebook')) {
    // Bay 02: Offline-First Kanban PWA Laptop + MV3 Browser Extension Cube
    return (
      <group position={[0, 0.96, 0.36]}>
        {/* Laptop Base */}
        <mesh position={[-0.18, 0.04, 0.06]}>
          <boxGeometry args={[0.68, 0.05, 0.44]} />
          <meshLambertMaterial color="#475569" />
        </mesh>
        {/* Laptop Screen with Kanban Columns */}
        <group position={[-0.18, 0.26, -0.14]} rotation={[0.2, 0, 0]}>
          <mesh>
            <boxGeometry args={[0.68, 0.42, 0.04]} />
            <meshLambertMaterial color="#1e293b" />
          </mesh>
          {[-0.18, 0, 0.18].map((kx, i) => (
            <mesh key={kx} position={[kx, 0, 0.026]}>
              <boxGeometry args={[0.14, 0.3, 0.01]} />
              <meshBasicMaterial color={i === 0 ? '#38bdf8' : i === 1 ? '#fbbf24' : '#34d399'} />
            </mesh>
          ))}
        </group>
        {/* Floating MV3 Extension Gem */}
        <group ref={animRef} position={[0.46, 0.26, 0]}>
          <mesh>
            <boxGeometry args={[0.26, 0.26, 0.26]} />
            <meshBasicMaterial color={accent} />
          </mesh>
        </group>
      </group>
    )
  }

  if (project.chapter === '03' || project.id.includes('pebble')) {
    // Bay 03: Adorable Voxel Pebble AI Companion Pet + Study Book
    return (
      <group position={[0, 0.96, 0.36]}>
        <group ref={animRef} position={[-0.12, 0.22, 0]}>
          {/* Rounded Voxel Pebble Body */}
          <mesh>
            <boxGeometry args={[0.42, 0.36, 0.38]} />
            <meshLambertMaterial color="#94a3b8" />
          </mesh>
          {/* Cute Pixel Eyes */}
          <mesh position={[-0.1, 0.04, 0.195]}>
            <boxGeometry args={[0.06, 0.07, 0.02]} />
            <meshBasicMaterial color="#0f172a" />
          </mesh>
          <mesh position={[0.1, 0.04, 0.195]}>
            <boxGeometry args={[0.06, 0.07, 0.02]} />
            <meshBasicMaterial color="#0f172a" />
          </mesh>
          {/* Glowing Sprout Leaf on Head */}
          <mesh position={[0, 0.24, 0]}>
            <boxGeometry args={[0.06, 0.14, 0.06]} />
            <meshBasicMaterial color="#22c55e" />
          </mesh>
          <mesh position={[0.08, 0.3, 0]}>
            <boxGeometry args={[0.14, 0.06, 0.08]} />
            <meshBasicMaterial color="#4ade80" />
          </mesh>
        </group>
        {/* Study Textbook */}
        <mesh position={[0.42, 0.06, 0.04]}>
          <boxGeometry args={[0.42, 0.1, 0.32]} />
          <meshLambertMaterial color={accent} />
        </mesh>
      </group>
    )
  }

  // Bay 04 & Future Hardware/Engineering Bays: Mini Smart Factory + OLED Rig
  return (
    <group position={[0, 0.96, 0.36]}>
      {/* Mini Factory Conveyor Belt */}
      <mesh position={[-0.25, 0.06, 0]}>
        <boxGeometry args={[0.76, 0.1, 0.3]} />
        <meshLambertMaterial color="#1e293b" />
      </mesh>
      {/* Robotic Gantry Arm */}
      <mesh position={[-0.25, 0.26, -0.1]}>
        <boxGeometry args={[0.1, 0.36, 0.1]} />
        <meshLambertMaterial color="#f59e0b" />
      </mesh>
      <group ref={animRef} position={[-0.25, 0.4, 0.02]}>
        <mesh>
          <boxGeometry args={[0.28, 0.08, 0.18]} />
          <meshBasicMaterial color={accent} />
        </mesh>
      </group>
      {/* OLED Oscilloscope Module */}
      <mesh position={[0.44, 0.16, 0]}>
        <boxGeometry args={[0.36, 0.28, 0.24]} />
        <meshLambertMaterial color="#334155" />
      </mesh>
      <mesh position={[0.44, 0.18, 0.125]}>
        <boxGeometry args={[0.28, 0.18, 0.01]} />
        <meshBasicMaterial color="#22d3ee" />
      </mesh>
    </group>
  )
}

/** Individual Basement Project Bay with live Canvas Terminal + Cover Image loader. */
const ProjectBayStation: React.FC<{
  bay: BayPlacement
  atlas: VoxelTextureAtlas
  locale: Locale
  focused: boolean
}> = ({ bay, atlas, locale, focused }) => {
  const { project, stationId, centerX, centerY, centerZ, rotationY } = bay
  const accent = project.tabColor || '#ef4444'
  const [loadedImg, setLoadedImg] = useState<HTMLImageElement | null>(null)

  const coverAsset = project.media[project.coverIndex] ?? project.media[0]
  const previewSrc =
    coverAsset?.kind === 'image' || coverAsset?.kind === 'gif'
      ? coverAsset.src
      : coverAsset?.poster

  useEffect(() => {
    if (!previewSrc) {
      setLoadedImg(null)
      return
    }
    let cancelled = false
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (!cancelled) setLoadedImg(img)
    }
    img.onerror = () => {
      if (!cancelled) setLoadedImg(null)
    }
    img.src = previewSrc
    return () => {
      cancelled = true
    }
  }, [previewSrc])

  const interactHint =
    locale === 'zh'
      ? '▶ 按 E / 点击在讲台书中查看完整案例'
      : '▶ Press E / Click to Open Full Case Study'

  const screenTexture = useMemo(() => {
    const canvas = document.createElement('canvas')
    drawBayTerminalCanvas(canvas, project, locale, interactHint, loadedImg)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.needsUpdate = true
    return tex
  }, [interactHint, loadedImg, locale, project])

  useEffect(() => {
    return () => screenTexture.dispose()
  }, [screenTexture])

  return (
    <group
      position={[centerX, centerY, centerZ]}
      rotation={[0, rotationY, 0]}
      userData={{ stationId }}
    >
      {/* Generous Raycast Hitbox */}
      <mesh position={[0, 1.65, 0.35]}>
        <boxGeometry args={[3.4, 3.3, 2.0]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Alcove Chiseled Deepslate & Copper Pillars */}
      <mesh position={[-1.65, 1.85, -0.3]}>
        <boxGeometry args={[0.42, 3.7, 0.9]} />
        <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 1, 4)} />
      </mesh>
      <mesh position={[1.65, 1.85, -0.3]}>
        <boxGeometry args={[0.42, 3.7, 0.9]} />
        <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 1, 4)} />
      </mesh>
      <mesh position={[0, 3.55, -0.25]}>
        <boxGeometry args={[3.72, 0.42, 0.95]} />
        <meshLambertMaterial map={atlas.repeat('copperBlock', 4, 1)} />
      </mesh>

      {/* Overhead Bay Redstone Status Lamp */}
      <mesh position={[0, 3.55, 0.28]}>
        <boxGeometry args={[0.62, 0.44, 0.22]} />
        <meshStandardMaterial
          map={atlas.blocks.redstoneLampOn}
          emissive={accent}
          emissiveIntensity={focused ? 1.5 : 0.75}
        />
      </mesh>

      {/* Engineering Workbench Counter */}
      <mesh position={[0, 0.46, 0.28]} castShadow receiveShadow>
        <boxGeometry args={[2.85, 0.92, 0.96]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 3, 1)} />
      </mesh>
      <mesh position={[0, 0.94, 0.3]} castShadow>
        <boxGeometry args={[2.98, 0.08, 1.06]} />
        <meshLambertMaterial map={atlas.repeat('sprucePlanks', 3, 1)} />
      </mesh>

      {/* Redstone Floor Branch Trace Leading from Center Bus into Bay */}
      <mesh position={[0, 0.02, 2.65]}>
        <boxGeometry args={[0.36, 0.03, 3.8]} />
        <meshBasicMaterial color={focused ? '#fef08a' : accent} />
      </mesh>

      {/* High-Contrast Redstone Engineering Terminal Screen */}
      <group position={[0, 2.18, -0.22]}>
        <mesh>
          <boxGeometry args={[2.88, 1.82, 0.14]} />
          <meshBasicMaterial color={focused ? accent : '#1e293b'} />
        </mesh>
        <mesh position={[0, 0, 0.08]}>
          <planeGeometry args={[2.76, 1.72]} />
          <meshBasicMaterial map={screenTexture} />
        </mesh>
      </group>

      {/* 3D Voxel Project Diorama on Workbench */}
      <BayDiorama project={project} accent={accent} />
    </group>
  )
}

export const RedstoneBasement: React.FC<RedstoneBasementProps> = ({
  atlas,
  layout,
  content,
  locale,
  focusedStation,
}) => {
  const { bayPlacements, tunnelProject, basementEndZ, tunnelZ } = layout
  const hazardLightRef = useRef<THREE.Mesh | null>(null)
  const focusedLightRef = useRef<THREE.PointLight | null>(null)

  const corridorLength = Math.abs(basementEndZ - -12.6) + 2.4
  const corridorMidZ = (-12.6 + basementEndZ) / 2

  const interactPrompt =
    locale === 'zh' ? '[ E / 点击交互 ]' : '[ Press E / Click ]'

  const plaques = useMemo(() => {
    const returnSign = createPlaqueTexture({
      badge: locale === 'zh' ? '⬆️ 返回一层' : '⬆️ MAIN HALL',
      title: locale === 'zh' ? '返回要塞一层大厅' : 'Up to Fortress Hall',
      subtitle: locale === 'zh' ? '走石梯向上，或按 E 立即返回' : 'Walk up stairs or press E for quick return',
      hint: interactPrompt,
      accent: '#fbbf24',
      theme: 'oak',
    })

    const tunnelTitle = tunnelProject
      ? `${tunnelProject.chapter} · ${t(tunnelProject.title, locale)}`
      : locale === 'zh'
        ? '05 · 地下扩建中 · 敬请期待'
        : '05 · Under Excavation · More to Come'

    const tunnelSub = tunnelProject
      ? t(tunnelProject.tagline, locale)
      : locale === 'zh'
        ? '预留数据驱动矿道，新项目将自动在此点亮新展台'
        : 'Data-driven redstone shaft — new builds automatically unlock bays here'

    const tunnelSign = createPlaqueTexture({
      badge: locale === 'zh' ? '🚧 施工封锁区' : '🚧 UNDER EXCAVATION',
      title: tunnelTitle,
      subtitle: tunnelSub,
      hint: interactPrompt,
      accent: tunnelProject?.tabColor || '#f59e0b',
      theme: 'slate',
      width: 608,
      height: 208,
    })

    const labHeader = createPlaqueTexture({
      badge: 'REDSTONE ENGINEERING LAB',
      title: locale === 'zh' ? '地下红石工程实验室' : 'Underground Redstone Lab',
      subtitle:
        locale === 'zh'
          ? `${bayPlacements.length} 个已建成项目展台 · 靠近任意终端按 E 阅读详情`
          : `${bayPlacements.length} Active Engineering Bays · Inspect any bay terminal`,
      accent: '#ef4444',
      theme: 'slate',
      width: 640,
      height: 176,
    })

    return { returnSign, tunnelSign, labHeader }
  }, [bayPlacements.length, content.ui, interactPrompt, locale, tunnelProject])

  useEffect(() => {
    return () => {
      Object.values(plaques).forEach((tex) => tex.dispose())
    }
  }, [plaques])

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime()
    if (hazardLightRef.current) {
      const mat = hazardLightRef.current.material as THREE.MeshStandardMaterial
      mat.emissiveIntensity = 0.55 + Math.abs(Math.sin(elapsed * 3.4)) * 0.95
    }

    // Move single dynamic accent pointLight to whichever basement bay is focused
    if (focusedLightRef.current) {
      const activeBay = bayPlacements.find((b) => b.stationId === focusedStation)
      if (activeBay) {
        focusedLightRef.current.intensity = 2.6
        focusedLightRef.current.color.set(activeBay.project.tabColor || '#ef4444')
        focusedLightRef.current.position.set(
          activeBay.centerX * 0.65,
          BASEMENT_Y + 2.6,
          activeBay.centerZ,
        )
      } else {
        focusedLightRef.current.intensity = 0
      }
    }
  })

  // Ribbed Arch Z positions along corridor
  const archZs = useMemo(() => {
    const list: number[] = [-14.4]
    const rows = Math.max(2, Math.ceil(bayPlacements.length / 2))
    for (let r = 0; r < rows; r++) {
      list.push(-17.5 - r * 6.4 - 3.2)
    }
    return list
  }, [bayPlacements.length])

  return (
    <group name="redstone-basement">
      {/* Dynamic Focused Bay Highlight PointLight (1 shared light = 60fps friendly) */}
      <pointLight ref={focusedLightRef} distance={7.5} decay={2} intensity={0} />

      {/* ─────────────── Basement Floor, Ceiling & Perimeter Walls ─────────────── */}
      <mesh position={[0, BASEMENT_Y - 0.2, corridorMidZ]} receiveShadow>
        <boxGeometry args={[15.0, 0.4, corridorLength]} />
        <meshLambertMaterial map={atlas.repeat('deepslateTiles', 15, Math.round(corridorLength))} />
      </mesh>
      <mesh position={[0, -0.45, corridorMidZ]}>
        <boxGeometry args={[15.2, 0.4, corridorLength]} />
        <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 15, Math.round(corridorLength))} />
      </mesh>

      {/* West & East Outer Walls */}
      <mesh position={[-7.25, BASEMENT_Y + 2.25, corridorMidZ]}>
        <boxGeometry args={[0.5, 4.6, corridorLength]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', Math.round(corridorLength), 5)} />
      </mesh>
      <mesh position={[7.25, BASEMENT_Y + 2.25, corridorMidZ]}>
        <boxGeometry args={[0.5, 4.6, corridorLength]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', Math.round(corridorLength), 5)} />
      </mesh>

      {/* Basement South Wall Flanking Stairwell */}
      <mesh position={[-4.6, BASEMENT_Y + 2.25, -12.75]}>
        <boxGeometry args={[5.4, 4.6, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 5, 5)} />
      </mesh>
      <mesh position={[4.6, BASEMENT_Y + 2.25, -12.75]}>
        <boxGeometry args={[5.4, 4.6, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 5, 5)} />
      </mesh>

      {/* Welcome Lab Header Arch Sign Facing Stairs & Corridor */}
      <mesh position={[0, BASEMENT_Y + 3.65, -14.32]}>
        <planeGeometry args={[3.8, 1.05]} />
        <meshBasicMaterial map={plaques.labHeader} />
      </mesh>
      <mesh position={[0, BASEMENT_Y + 3.65, -14.38]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[3.8, 1.05]} />
        <meshBasicMaterial map={plaques.labHeader} />
      </mesh>

      {/* Quick Return Upstairs Post at Foot of Stairs (`trapdoor`) */}
      <group
        position={[2.55, BASEMENT_Y, -13.15]}
        userData={{ stationId: 'trapdoor' satisfies StationId }}
      >
        <mesh position={[0, 1.4, -0.2]}>
          <boxGeometry args={[1.8, 2.6, 0.9]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <mesh position={[0, 1.1, 0]}>
          <boxGeometry args={[0.22, 2.2, 0.22]} />
          <meshLambertMaterial map={atlas.repeat('spruceLog', 1, 2)} />
        </mesh>
        <mesh position={[0, 1.85, -0.16]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.85, 0.7]} />
          <meshBasicMaterial map={plaques.returnSign} />
        </mesh>
      </group>

      {/* ─────────────── Central Glowing Redstone Power Bus ─────────────── */}
      <mesh position={[0, BASEMENT_Y + 0.015, corridorMidZ - 0.6]}>
        <boxGeometry args={[1.05, 0.03, corridorLength - 3.2]} />
        <meshStandardMaterial
          map={atlas.repeat('redstoneBus', 1, Math.round(corridorLength - 3))}
          emissive="#dc2626"
          emissiveIntensity={0.65}
        />
      </mesh>

      {/* Industrial Vaulted Arches & Overhead Redstone Lamps */}
      {archZs.map((az) => (
        <group key={az} position={[0, BASEMENT_Y, az]}>
          <mesh position={[-6.7, 2.2, 0]}>
            <boxGeometry args={[0.6, 4.4, 0.6]} />
            <meshLambertMaterial map={atlas.repeat('copperBlock', 1, 4)} />
          </mesh>
          <mesh position={[6.7, 2.2, 0]}>
            <boxGeometry args={[0.6, 4.4, 0.6]} />
            <meshLambertMaterial map={atlas.repeat('copperBlock', 1, 4)} />
          </mesh>
          <mesh position={[0, 4.25, 0]}>
            <boxGeometry args={[14.0, 0.42, 0.55]} />
            <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 14, 1)} />
          </mesh>
          <mesh position={[0, 3.9, 0]}>
            <boxGeometry args={[0.56, 0.36, 0.56]} />
            <meshStandardMaterial
              map={atlas.blocks.redstoneLampOn}
              emissive="#fbbf24"
              emissiveIntensity={0.95}
            />
          </mesh>
        </group>
      ))}

      {/* ═══════════════ DYNAMIC PROJECT BAYS (`01`..`04`+) ═══════════════ */}
      {bayPlacements.map((bay) => (
        <ProjectBayStation
          key={bay.stationId}
          bay={bay}
          atlas={atlas}
          locale={locale}
          focused={focusedStation === bay.stationId}
        />
      ))}

      {/* ═══════════════ VAULT 05: BARRICADED MINECART EXCAVATION TUNNEL (`tunnel`) ═══════════════ */}
      <group position={[0, BASEMENT_Y, tunnelZ]}>
        {/* North End Bulkhead Flanking Tunnel Mouth */}
        <mesh position={[-4.85, 2.25, -0.6]}>
          <boxGeometry args={[4.7, 4.6, 0.6]} />
          <meshLambertMaterial map={atlas.repeat('deepslateBricks', 5, 5)} />
        </mesh>
        <mesh position={[4.85, 2.25, -0.6]}>
          <boxGeometry args={[4.7, 4.6, 0.6]} />
          <meshLambertMaterial map={atlas.repeat('deepslateBricks', 5, 5)} />
        </mesh>
        <mesh position={[0, 3.85, -0.6]}>
          <boxGeometry args={[5.2, 1.4, 0.6]} />
          <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 5, 2)} />
        </mesh>

        {/* Recessed Dark Mine Shaft + Redstone Ore Rock Face */}
        <mesh position={[0, 1.6, -3.5]}>
          <boxGeometry args={[5.2, 3.4, 0.5]} />
          <meshStandardMaterial
            map={atlas.repeat('redstoneOre', 5, 3)}
            emissive="#991b1b"
            emissiveIntensity={0.35}
          />
        </mesh>
        <mesh position={[-2.55, 1.6, -2.0]}>
          <boxGeometry args={[0.4, 3.4, 3.2]} />
          <meshLambertMaterial map={atlas.repeat('stoneBricks', 3, 3)} />
        </mesh>
        <mesh position={[2.55, 1.6, -2.0]}>
          <boxGeometry args={[0.4, 3.4, 3.2]} />
          <meshLambertMaterial map={atlas.repeat('stoneBricks', 3, 3)} />
        </mesh>
        {/* Timber Mine Shoring Frame */}
        <mesh position={[-2.2, 1.55, -0.65]}>
          <boxGeometry args={[0.38, 3.1, 0.38]} />
          <meshLambertMaterial map={atlas.repeat('spruceLog', 1, 3)} />
        </mesh>
        <mesh position={[2.2, 1.55, -0.65]}>
          <boxGeometry args={[0.38, 3.1, 0.38]} />
          <meshLambertMaterial map={atlas.repeat('spruceLog', 1, 3)} />
        </mesh>
        <mesh position={[0, 2.95, -0.65]}>
          <boxGeometry args={[4.8, 0.38, 0.42]} />
          <meshLambertMaterial map={atlas.repeat('spruceLog', 5, 1)} />
        </mesh>

        {/* Interactive Tunnel Hitbox & Barricade (`stationId: 'tunnel'`) */}
        <group userData={{ stationId: 'tunnel' satisfies StationId }}>
          <mesh position={[0, 1.5, -0.4]}>
            <boxGeometry args={[4.4, 3.0, 1.5]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>

          {/* Minecart Wooden Ties & Iron Rails */}
          {[-0.2, -0.8, -1.4, -2.0, -2.6].map((rz) => (
            <mesh key={rz} position={[0, 0.03, rz]}>
              <boxGeometry args={[1.35, 0.05, 0.18]} />
              <meshLambertMaterial map={atlas.blocks.sprucePlanks} />
            </mesh>
          ))}
          <mesh position={[-0.44, 0.08, -1.4]}>
            <boxGeometry args={[0.09, 0.06, 3.0]} />
            <meshLambertMaterial color="#94a3b8" />
          </mesh>
          <mesh position={[0.44, 0.08, -1.4]}>
            <boxGeometry args={[0.09, 0.06, 3.0]} />
            <meshLambertMaterial color="#94a3b8" />
          </mesh>

          {/* Voxel Iron Minecart Loaded with Redstone Ore */}
          <group position={[0, 0.42, -1.55]} rotation={[0, 0.08, 0]}>
            <mesh castShadow>
              <boxGeometry args={[1.05, 0.56, 1.25]} />
              <meshLambertMaterial color="#475569" />
            </mesh>
            <mesh position={[0, 0.24, 0]}>
              <boxGeometry args={[0.88, 0.34, 1.05]} />
              <meshStandardMaterial
                map={atlas.blocks.redstoneOre}
                emissive="#dc2626"
                emissiveIntensity={0.45}
              />
            </mesh>
          </group>

          {/* Criss-Crossed Hazard & Oak Barricade Planks */}
          <mesh position={[0, 1.05, -0.52]} rotation={[0, 0, 0.16]}>
            <boxGeometry args={[4.2, 0.28, 0.12]} />
            <meshLambertMaterial map={atlas.repeat('hazardPlanks', 4, 1)} />
          </mesh>
          <mesh position={[0, 1.72, -0.5]} rotation={[0, 0, -0.14]}>
            <boxGeometry args={[4.2, 0.28, 0.12]} />
            <meshLambertMaterial map={atlas.repeat('oakSign', 4, 1)} />
          </mesh>

          {/* Pulsing Hazard Redstone Lamp */}
          <mesh ref={hazardLightRef} position={[0, 3.35, -0.35]}>
            <boxGeometry args={[0.48, 0.48, 0.3]} />
            <meshStandardMaterial
              map={atlas.blocks.redstoneLampOn}
              emissive={focusedStation === 'tunnel' ? '#fde047' : '#f59e0b'}
              emissiveIntensity={1.1}
            />
          </mesh>

          {/* Bilingual Vault 05 Plaque */}
          <mesh position={[0, 2.38, -0.28]}>
            <planeGeometry args={[2.85, 0.98]} />
            <meshBasicMaterial map={plaques.tunnelSign} />
          </mesh>
        </group>
      </group>
    </group>
  )
}
