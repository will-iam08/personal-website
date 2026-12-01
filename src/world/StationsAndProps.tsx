import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Locale, PortfolioContent, Sign, StationId } from '@/types/portfolio'
import { baySigns, stationSigns } from '@/content'
import {
  createGuestbookOakTexture,
  createOakSignTexture,
  createPixelPaintingTexture,
  formatBaySignLines,
  type VoxelTexturePack,
} from './textures'
import {
  BASEMENT_Y,
  STAIR_END_Z,
  STAIR_START_Z,
  STAIR_STEPS,
  type BayPlacement,
  type PlayerPose,
  type WorldLayout,
} from './layout'

const SEED_SIGNS: Sign[] = [
  {
    id: 'seed-1',
    author: 'William',
    message: 'Welcome! Grab the book or check the basement.',
    createdAt: '2026-11-30',
  },
  {
    id: 'seed-2',
    author: 'UW ECE',
    message: 'Bays 01-04 live downstairs!',
    createdAt: '2026-11-30',
  },
]

/** Reusable 3D Oak Sign (either wall-mounted or standing on an oak fence post). */
const OakSignBoard: React.FC<{
  lines: readonly string[]
  position: [number, number, number]
  rotation?: [number, number, number]
  withPost?: boolean
}> = ({ lines, position, rotation = [0, 0, 0], withPost = false }) => {
  const key = lines.join('|')
  const signTex = useMemo(() => createOakSignTexture(lines), [key])
  useEffect(() => () => signTex.dispose(), [signTex])

  return (
    <group position={position} rotation={rotation}>
      {withPost && (
        <mesh position={[0, -0.44, 0]}>
          <boxGeometry args={[0.1, 0.62, 0.1]} />
          <meshBasicMaterial color="#7C5A34" />
        </mesh>
      )}
      <mesh>
        <boxGeometry args={[0.96, 0.48, 0.07]} />
        <meshBasicMaterial color="#9E7B4B" />
      </mesh>
      <mesh position={[0, 0, 0.038]}>
        <planeGeometry args={[0.94, 0.46]} />
        <meshBasicMaterial map={signTex} />
      </mesh>
    </group>
  )
}

/** Basement Project Bay: Approach-Lit Redstone Lamp + Framed Pixelated Painting + Oak Sign. */
const BasementProjectBay: React.FC<{
  bay: BayPlacement
  pack: VoxelTexturePack
  locale: Locale
  playerPoseRef: React.MutableRefObject<PlayerPose>
}> = ({ bay, pack, locale, playerPoseRef }) => {
  const { project, stationId, centerX, centerY, centerZ, rotationY } = bay
  const [coverImg, setCoverImg] = useState<HTMLImageElement | null>(null)
  const [lampLit, setLampLit] = useState<boolean>(false)
  const litRef = useRef<boolean>(false)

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
    img.onerror = () => {
      if (!cancelled) setCoverImg(null)
    }
    img.src = previewSrc
    return () => {
      cancelled = true
    }
  }, [previewSrc])

  const paintingTex = useMemo(
    () => createPixelPaintingTexture(project, locale, coverImg),
    [coverImg, locale, project],
  )
  useEffect(() => () => paintingTex.dispose(), [paintingTex])

  // Light up the bay's Redstone Lamp and floor dust branch when player approaches within 6 blocks!
  useFrame(() => {
    const p = playerPoseRef.current
    const near =
      p.y < -2.4 && Math.hypot(p.x - centerX * 0.5, p.z - centerZ) < 6.2
    if (near !== litRef.current) {
      litRef.current = near
      setLampLit(near)
      if (near) {
        window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'redstone-on' }))
      }
    }
  })

  const signLines = useMemo(
    () => baySigns[project.id]?.[locale] ?? formatBaySignLines(project, locale),
    [locale, project],
  )

  return (
    <group
      position={[centerX, centerY, centerZ]}
      rotation={[0, rotationY, 0]}
      userData={{ stationId }}
    >
      {/* Invisible Station Raycast Hitbox */}
      <mesh position={[0, 1.65, 0.35]}>
        <boxGeometry args={[3.4, 3.1, 1.4]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      {/* Overhead Redstone Lamp Block (powers on when player approaches!) */}
      <mesh position={[0, 3.35, 0.25]}>
        <boxGeometry args={[0.85, 0.85, 0.85]} />
        <meshBasicMaterial
          map={lampLit ? pack.props.redstoneLampOn : pack.props.redstoneLampOff}
        />
      </mesh>

      {/* Floor Redstone Dust Branch Line from Corridor Center into Bay */}
      {[1, 2, 3, 4, 5].map((step) => (
        <mesh
          key={step}
          position={[0, 0.015, step * 0.95]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[0.95, 0.95]} />
          <meshBasicMaterial
            map={lampLit ? pack.props.redstoneDustOn : pack.props.redstoneDustOff}
            transparent
            alphaTest={0.4}
          />
        </mesh>
      ))}

      {/* Framed Pixelated Painting / Map on Wall */}
      <group position={[-0.52, 1.85, 0.06]}>
        {/* Dark-Oak Outer Picture Frame */}
        <mesh>
          <boxGeometry args={[2.12, 1.48, 0.1]} />
          <meshBasicMaterial color="#4A3520" />
        </mesh>
        {/* Birch/Oak Inner Mat */}
        <mesh position={[0, 0, 0.02]}>
          <boxGeometry args={[1.94, 1.3, 0.09]} />
          <meshBasicMaterial color="#B8945F" />
        </mesh>
        {/* Pixelated Cover Image Canvas */}
        <mesh position={[0, 0, 0.072]}>
          <planeGeometry args={[1.84, 1.22]} />
          <meshBasicMaterial map={paintingTex} />
        </mesh>
      </group>

      {/* Wall-Mounted Oak Sign Beside Painting */}
      <OakSignBoard lines={signLines} position={[1.08, 1.75, 0.08]} />
    </group>
  )
}

interface StationsAndPropsProps {
  pack: VoxelTexturePack
  layout: WorldLayout
  content: PortfolioContent
  locale: Locale
  signs: Sign[]
  focusedStation: StationId | null
  playerPoseRef: React.MutableRefObject<PlayerPose>
}

export const StationsAndProps: React.FC<StationsAndPropsProps> = ({
  pack,
  layout,
  locale,
  signs,
  focusedStation,
  playerPoseRef,
}) => {
  const chestLidRef = useRef<THREE.Group | null>(null)

  const chestMaterials = useMemo(
    () => [
      new THREE.MeshBasicMaterial({ map: pack.props.chestSide, color: '#D8D8D8' }),
      new THREE.MeshBasicMaterial({ map: pack.props.chestSide, color: '#D8D8D8' }),
      new THREE.MeshBasicMaterial({ map: pack.props.chestTop }),
      new THREE.MeshBasicMaterial({ map: pack.props.chestTop, color: '#909090' }),
      new THREE.MeshBasicMaterial({ map: pack.props.chestFront }),
      new THREE.MeshBasicMaterial({ map: pack.props.chestSide, color: '#C8C8C8' }),
    ],
    [pack],
  )

  useEffect(() => {
    return () => chestMaterials.forEach((m) => m.dispose())
  }, [chestMaterials])

  const activeSigns = signs.length > 0 ? signs.slice(0, 6) : SEED_SIGNS
  const guestbookCardTextures = useMemo(
    () => activeSigns.map((s) => createGuestbookOakTexture(s)),
    [activeSigns],
  )
  useEffect(() => {
    return () => guestbookCardTextures.forEach((tex) => tex.dispose())
  }, [guestbookCardTextures])

  // Smooth chest lid crack-open animation when focused
  useFrame((_, rawDt) => {
    if (chestLidRef.current) {
      const target = focusedStation === 'resume-chest' ? -0.55 : 0
      chestLidRef.current.rotation.x +=
        (target - chestLidRef.current.rotation.x) * Math.min(1, rawDt * 10)
    }
  })

  // 16 Stone-Brick Stair Slabs for Smooth Visual Treads
  const stairMeshes = useMemo(() => {
    const run = (STAIR_START_Z - STAIR_END_Z) / STAIR_STEPS
    const drop = Math.abs(BASEMENT_Y) / STAIR_STEPS
    return Array.from({ length: STAIR_STEPS }, (_, i) => ({
      key: i,
      z: STAIR_START_Z - (i + 0.5) * run,
      topY: -(i + 1) * drop,
      run,
      shade: Math.max(0.45, 0.88 - i * 0.02),
    }))
  }, [])

  // Central Basement Corridor Redstone Dust Trail Z positions
  const corridorDustZs = useMemo(() => {
    const list: number[] = []
    for (let z = -15.5; z >= layout.tunnelZ + 1.0; z -= 1.0) {
      list.push(z)
    }
    return list
  }, [layout.tunnelZ])

  return (
    <group name="stations-and-props">
      {/* ── Open Cabin Front Oak Doors + Exterior Welcome Sign ── */}
      {/* Left Door Leaf (swung inward into cabin) */}
      <group position={[-0.95, 0, 5.05]} rotation={[0, -1.42, 0]}>
        <mesh position={[0.45, 0.5, 0]}>
          <boxGeometry args={[0.9, 1.0, 0.14]} />
          <meshBasicMaterial map={pack.props.doorLower} />
        </mesh>
        <mesh position={[0.45, 1.5, 0]}>
          <boxGeometry args={[0.9, 1.0, 0.14]} />
          <meshBasicMaterial map={pack.props.doorUpper} alphaTest={0.5} transparent />
        </mesh>
      </group>
      {/* Right Door Leaf */}
      <group position={[0.95, 0, 5.05]} rotation={[0, 1.42, 0]}>
        <mesh position={[-0.45, 0.5, 0]}>
          <boxGeometry args={[0.9, 1.0, 0.14]} />
          <meshBasicMaterial map={pack.props.doorLower} />
        </mesh>
        <mesh position={[-0.45, 1.5, 0]}>
          <boxGeometry args={[0.9, 1.0, 0.14]} />
          <meshBasicMaterial map={pack.props.doorUpper} alphaTest={0.5} transparent />
        </mesh>
      </group>

      {/* Exterior Porch Oak Sign */}
      <OakSignBoard
        lines={
          locale === 'zh'
            ? ['William Li', '滑铁卢大学 ECE', '请进小屋 →']
            : ['William Li', 'UWaterloo ECE', 'Step Inside →']
        }
        position={[2.35, 1.25, 6.08]}
      />

      {/* ═══════════════ CABIN STATION 1: LECTERN (`lectern`) ═══════════════ */}
      <group position={[0, 0, 0.5]} userData={{ stationId: 'lectern' satisfies StationId }}>
        <mesh position={[0, 1.0, 0]}>
          <boxGeometry args={[1.6, 2.0, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {/* Base Slab */}
        <mesh position={[0, 0.08, 0]}>
          <boxGeometry args={[0.9, 0.16, 0.9]} />
          <meshBasicMaterial color="#9E7B4B" />
        </mesh>
        {/* Post */}
        <mesh position={[0, 0.54, 0]}>
          <boxGeometry args={[0.42, 0.76, 0.42]} />
          <meshBasicMaterial color="#B58E58" />
        </mesh>
        {/* Slanted Top + Open Two-Page Book */}
        <group position={[0, 0.98, 0.03]} rotation={[0.42, 0, 0]}>
          <mesh>
            <boxGeometry args={[0.92, 0.1, 0.72]} />
            <meshBasicMaterial color="#A6824E" />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <boxGeometry args={[0.76, 0.07, 0.56]} />
            <meshBasicMaterial map={pack.props.lecternBook} />
          </mesh>
        </group>

        {/* Standing Oak Sign on Post Beside Lectern */}
        <OakSignBoard
          withPost
          lines={stationSigns.lectern[locale]}
          position={[0.95, 0.85, 0.15]}
          rotation={[0, -0.25, 0]}
        />
      </group>

      {/* ═══════════════ CABIN STATION 2: RESUME CHEST (`resume-chest`) ═══════════════ */}
      <group
        position={[-4.3, 0, -2.5]}
        userData={{ stationId: 'resume-chest' satisfies StationId }}
      >
        <mesh position={[0, 1.1, 0]}>
          <boxGeometry args={[1.6, 2.2, 1.5]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {/* Chest Body */}
        <mesh position={[0, 0.3, 0]} material={chestMaterials}>
          <boxGeometry args={[0.88, 0.6, 0.88]} />
        </mesh>
        {/* Hinged Lid */}
        <group ref={chestLidRef} position={[0, 0.6, -0.44]}>
          <mesh position={[0, 0.14, 0.44]} material={chestMaterials}>
            <boxGeometry args={[0.88, 0.28, 0.88]} />
          </mesh>
        </group>
        {/* Wall-Mounted Oak Sign */}
        <OakSignBoard
          lines={stationSigns['resume-chest'][locale]}
          position={[0, 1.55, -0.44]}
        />
      </group>

      {/* ═══════════════ CABIN STATION 3: GUESTBOOK OAK SIGN WALL (`sign-wall`) ═══════════════ */}
      <group
        position={[-5.94, 0, 1.8]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'sign-wall' satisfies StationId }}
      >
        <mesh position={[0, 1.5, 0.2]}>
          <boxGeometry args={[3.6, 2.6, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {/* Header Oak Sign */}
        <OakSignBoard
          lines={stationSigns['sign-wall'][locale]}
          position={[0, 2.48, 0.04]}
        />
        {/* Up to 6 Real Oak Signs Mounted Directly on the Cabin Plank Wall */}
        {guestbookCardTextures.map((tex, idx) => {
          const col = idx % 3
          const row = Math.floor(idx / 3)
          const sx = (col - 1) * 1.12
          const sy = 1.72 - row * 0.64
          return (
            <group key={activeSigns[idx]?.id ?? idx} position={[sx, sy, 0.04]}>
              <mesh>
                <boxGeometry args={[0.98, 0.5, 0.07]} />
                <meshBasicMaterial color="#9E7B4B" />
              </mesh>
              <mesh position={[0, 0, 0.038]}>
                <planeGeometry args={[0.96, 0.48]} />
                <meshBasicMaterial map={tex} />
              </mesh>
            </group>
          )
        })}
      </group>

      {/* ═══════════════ CABIN STATION 4: CRAFTING DESK CONTACT (`contact-desk`) ═══════════════ */}
      <group
        position={[4.5, 0, -1.5]}
        rotation={[0, -Math.PI / 2, 0]}
        userData={{ stationId: 'contact-desk' satisfies StationId }}
      >
        <mesh position={[0, 1.15, 0.1]}>
          <boxGeometry args={[2.2, 2.3, 1.5]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {/* Small Parchment & Inkpot on top of the Voxel Crafting Desk */}
        <mesh position={[0.45, 1.02, 0]}>
          <boxGeometry args={[0.5, 0.03, 0.4]} />
          <meshBasicMaterial color="#F5E9C9" />
        </mesh>
        <mesh position={[0.75, 1.08, -0.15]}>
          <boxGeometry args={[0.14, 0.14, 0.14]} />
          <meshBasicMaterial color="#27272A" />
        </mesh>
        <OakSignBoard
          lines={stationSigns['contact-desk'][locale]}
          position={[0.4, 1.65, -0.44]}
        />
      </group>

      {/* ═══════════════ CABIN STATION 5: TRAPDOOR & STONE STAIRS (`trapdoor`) ═══════════════ */}
      <group userData={{ stationId: 'trapdoor' satisfies StationId }}>
        <mesh position={[0, 1.2, -4.6]}>
          <boxGeometry args={[3.2, 2.4, 1.2]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {/* Hinged Wooden Trapdoor Propped Open on Left Jamb */}
        <group position={[-1.85, 0.05, -4.75]} rotation={[0, 0, 1.38]}>
          <mesh position={[0.55, 0, 0]}>
            <boxGeometry args={[1.1, 0.14, 1.1]} />
            <meshBasicMaterial map={pack.props.trapdoor} />
          </mesh>
        </group>
        {/* Oak Sign Over Stairwell Entrance */}
        <OakSignBoard
          lines={stationSigns.trapdoor[locale]}
          position={[0, 2.45, -3.94]}
        />
      </group>

      {/* Smooth Half-Block Stone Stair Treads */}
      {stairMeshes.map((s) => (
        <mesh key={s.key} position={[0, s.topY - 0.19, s.z]}>
          <boxGeometry args={[3.96, 0.38, s.run + 0.03]} />
          <meshBasicMaterial
            color={new THREE.Color(s.shade * 0.52, s.shade * 0.52, s.shade * 0.52)}
          />
        </mesh>
      ))}

      {/* Return Oak Sign at Foot of Basement Stairs (`trapdoor`) */}
      <group
        position={[2.45, BASEMENT_Y, -14.1]}
        rotation={[0, Math.PI, 0]}
        userData={{ stationId: 'trapdoor' satisfies StationId }}
      >
        <mesh position={[0, 1.3, 0.2]}>
          <boxGeometry args={[1.4, 2.2, 0.8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        <OakSignBoard
          lines={locale === 'zh' ? ['↑ 返回地面小屋', '走楼梯或交互'] : ['↑ Back Upstairs', 'Cabin Hall']}
          position={[0, 1.55, 0.06]}
        />
      </group>

      {/* ═══════════════ BASEMENT FLOOR REDSTONE DUST LINE ═══════════════ */}
      {corridorDustZs.map((dz) => (
        <mesh
          key={dz}
          position={[0, BASEMENT_Y + 0.014, dz]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[1.0, 1.0]} />
          <meshBasicMaterial map={pack.props.redstoneDustOn} transparent alphaTest={0.4} />
        </mesh>
      ))}

      {/* ═══════════════ DYNAMIC PROJECT BAYS (`01–04`+) ═══════════════ */}
      {layout.bayPlacements.map((bay) => (
        <BasementProjectBay
          key={bay.stationId}
          bay={bay}
          pack={pack}
          locale={locale}
          playerPoseRef={playerPoseRef}
        />
      ))}

      {/* ═══════════════ VAULT 05: MINECART RAIL & BARRICADED TUNNEL (`tunnel`) ═══════════════ */}
      <group
        position={[0, BASEMENT_Y, layout.tunnelZ]}
        userData={{ stationId: 'tunnel' satisfies StationId }}
      >
        <mesh position={[0, 1.4, 0]}>
          <boxGeometry args={[3.8, 2.8, 1.4]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Minecart Rails Leading into Tunnel */}
        {[1.4, 0.4, -0.6, -1.6, -2.6, -3.6].map((rz) => (
          <mesh
            key={rz}
            position={[0, 0.02, rz]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[0.98, 1.0]} />
            <meshBasicMaterial map={pack.props.railTrack} transparent alphaTest={0.4} />
          </mesh>
        ))}

        {/* Blocky Iron Minecart Inside Tunnel */}
        <group position={[-0.05, 0.36, -1.75]}>
          <mesh>
            <boxGeometry args={[0.88, 0.52, 1.1]} />
            <meshBasicMaterial color="#6B7280" />
          </mesh>
          <mesh position={[0, 0.06, 0]}>
            <boxGeometry args={[0.74, 0.44, 0.96]} />
            <meshBasicMaterial color="#374151" />
          </mesh>
        </group>

        {/* Wooden Fence/Plank Barricade Across Tunnel Mouth */}
        <mesh position={[-1.5, 1.0, -0.35]}>
          <boxGeometry args={[0.18, 2.0, 0.18]} />
          <meshBasicMaterial color="#87673B" />
        </mesh>
        <mesh position={[1.5, 1.0, -0.35]}>
          <boxGeometry args={[0.18, 2.0, 0.18]} />
          <meshBasicMaterial color="#87673B" />
        </mesh>
        <mesh position={[0, 0.85, -0.28]} rotation={[0, 0, 0.08]}>
          <boxGeometry args={[3.6, 0.24, 0.1]} />
          <meshBasicMaterial color="#B8945F" />
        </mesh>
        <mesh position={[0, 1.55, -0.26]} rotation={[0, 0, -0.07]}>
          <boxGeometry args={[3.6, 0.24, 0.1]} />
          <meshBasicMaterial color="#A6824E" />
        </mesh>

        {/* Oak Sign on Barricade */}
        <OakSignBoard
          lines={stationSigns.tunnel[locale]}
          position={[0, 2.18, -0.18]}
        />
      </group>
    </group>
  )
}
