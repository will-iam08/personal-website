import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Locale, PortfolioContent, Sign, StationId } from '@/types/portfolio'
import { t } from '@/state'
import {
  createGuestbookSignTexture,
  createPlaqueTexture,
  type VoxelTextureAtlas,
} from './textures'
import { BASEMENT_Y, STAIR_END_Z, STAIR_START_Z, STAIR_STEPS } from './layout'

interface FortressCabinProps {
  atlas: VoxelTextureAtlas
  content: PortfolioContent
  locale: Locale
  signs: Sign[]
  focusedStation: StationId | null
}

const FALLBACK_SIGNS: Sign[] = [
  {
    id: 'seed-1',
    author: 'William Li',
    message: 'Welcome to the Redstone Fortress! Grab the Lectern book or head downstairs.',
    createdAt: '2026-11-30',
  },
  {
    id: 'seed-2',
    author: 'UWaterloo ECE',
    message: 'Check out Bay 01-04 in the basement lab!',
    createdAt: '2026-11-30',
  },
]

export const FortressCabin: React.FC<FortressCabinProps> = ({
  atlas,
  content,
  locale,
  signs,
  focusedStation,
}) => {
  const quillRef = useRef<THREE.Group | null>(null)
  const chestLidRef = useRef<THREE.Group | null>(null)
  const chestGemRef = useRef<THREE.Mesh | null>(null)
  const ravenHeadRef = useRef<THREE.Mesh | null>(null)
  const hearthGlowRef = useRef<THREE.Mesh | null>(null)

  const interactPrompt =
    locale === 'zh' ? '[ E / 点击交互 ]' : '[ Press E / Click ]'

  // Bilingual 3D Canvas Plaques (disposed cleanly whenever locale/profile changes)
  const plaques = useMemo(() => {
    const ui = content.ui
    const ownerName = t(content.profile.name, locale) || 'William Li'
    const school = t(content.profile.school, locale) || 'University of Waterloo'
    const program = t(content.profile.program, locale) || 'ECE'

    return {
      crest: createPlaqueTexture({
        badge: 'STRONGHOLD PORTFOLIO',
        title: `${ownerName} · ${school}`,
        subtitle: `${program} · ${t(content.profile.headline, locale)}`,
        accent: '#f59e0b',
        theme: 'slate',
        width: 640,
        height: 192,
      }),
      lectern: createPlaqueTexture({
        badge: locale === 'zh' ? '00 · 目录总览' : '00 · CONTENTS',
        title: t(ui['station.lectern'], locale) || (locale === 'zh' ? '讲台作品集目录' : 'Lectern Book (目录)'),
        subtitle: locale === 'zh' ? '一键翻阅全部章节与项目案例' : 'Flip through all chapters & case studies',
        hint: interactPrompt,
        accent: '#fbbf24',
        theme: 'oak',
      }),
      chest: createPlaqueTexture({
        badge: 'RESUME & LINKS',
        title: t(ui['station.resumeChest'], locale) || (locale === 'zh' ? '简历与外链宝箱' : 'Resume & Links Chest'),
        subtitle: `PDF · GitHub (${content.profile.githubUser || 'will-iam08'}) · LinkedIn`,
        hint: interactPrompt,
        accent: '#34d399',
        theme: 'slate',
      }),
      signWallHeader: createPlaqueTexture({
        badge: locale === 'zh' ? '留言告示牌墙' : 'GUESTBOOK WALL',
        title: t(ui['station.signWall'], locale) || (locale === 'zh' ? '访客留言告示牌' : 'Visitor Sign Wall'),
        subtitle: locale === 'zh' ? '钉一块橡木告示牌留下你的足迹' : 'Pin an oak sign to the fortress wall',
        hint: interactPrompt,
        accent: '#f59e0b',
        theme: 'oak',
        width: 576,
        height: 176,
      }),
      contact: createPlaqueTexture({
        badge: 'RAVEN MAIL',
        title: t(ui['station.contactDesk'], locale) || (locale === 'zh' ? '信鸦联络台' : 'Raven Mail Desk'),
        subtitle: locale === 'zh' ? 'Co-op / 实习机会与技术交流直达信箱' : 'Direct message for SWE / ECE Co-op & collabs',
        hint: interactPrompt,
        accent: '#60a5fa',
        theme: 'slate',
      }),
      trapdoor: createPlaqueTexture({
        badge: locale === 'zh' ? '⬇️ 地下一层' : '⬇️ BASEMENT LAB',
        title: t(ui['station.trapdoor'], locale) || (locale === 'zh' ? '前往地下红石工程实验室' : 'Redstone Engineering Basement'),
        subtitle: locale === 'zh' ? '沿石梯步行向下，或按 E 走活板门捷径' : 'Walk down the stone stairs or press E to drop in',
        hint: interactPrompt,
        accent: '#ef4444',
        theme: 'slate',
      }),
    }
  }, [content.profile, content.ui, interactPrompt, locale])

  useEffect(() => {
    return () => {
      Object.values(plaques).forEach((tex) => tex.dispose())
    }
  }, [plaques])

  // Guestbook Wooden Sign Cards (up to 6 displayed on wall)
  const displaySigns = signs.length > 0 ? signs.slice(0, 6) : FALLBACK_SIGNS
  const signCardTextures = useMemo(
    () => displaySigns.map((s) => createGuestbookSignTexture(s)),
    [displaySigns],
  )

  useEffect(() => {
    return () => {
      signCardTextures.forEach((tex) => tex.dispose())
    }
  }, [signCardTextures])

  // Idle & Focus Animations (60fps lightweight transforms)
  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const elapsed = clock.getElapsedTime()

    if (quillRef.current) {
      quillRef.current.position.y = 1.48 + Math.sin(elapsed * 2.4) * 0.045
      quillRef.current.rotation.y = Math.sin(elapsed * 1.2) * 0.25
    }

    if (chestLidRef.current) {
      const targetAngle = focusedStation === 'resume-chest' ? -0.52 : -0.06
      chestLidRef.current.rotation.x += (targetAngle - chestLidRef.current.rotation.x) * Math.min(1, dt * 10)
    }

    if (chestGemRef.current) {
      chestGemRef.current.rotation.y = elapsed * 1.6
      chestGemRef.current.position.y = 1.42 + Math.sin(elapsed * 2.8) * 0.05
    }

    if (ravenHeadRef.current) {
      ravenHeadRef.current.rotation.y = Math.sin(elapsed * 1.9) * 0.32
      ravenHeadRef.current.rotation.z = Math.cos(elapsed * 1.3) * 0.08
    }

    if (hearthGlowRef.current) {
      const scale = 0.94 + Math.sin(elapsed * 9.5) * 0.06
      hearthGlowRef.current.scale.set(scale, scale, scale)
    }
  })

  // Precompute 16 descending stone brick stairs (Z: -5.0 -> -13.0, Y: 0 -> -5.0)
  const stairSteps = useMemo(() => {
    const run = (STAIR_START_Z - STAIR_END_Z) / STAIR_STEPS // 0.5m per step
    const drop = Math.abs(BASEMENT_Y) / STAIR_STEPS // 0.3125m per step
    return Array.from({ length: STAIR_STEPS }, (_, i) => ({
      key: i,
      z: STAIR_START_Z - (i + 0.5) * run,
      topY: -(i + 1) * drop,
      run,
      drop,
    }))
  }, [])

  // Chest multi-material array (right, left, top, bottom, front, back)
  const chestBoxMaterials = useMemo(
    () => [
      new THREE.MeshLambertMaterial({ map: atlas.blocks.chestSide }),
      new THREE.MeshLambertMaterial({ map: atlas.blocks.chestSide }),
      new THREE.MeshLambertMaterial({ map: atlas.blocks.chestTop }),
      new THREE.MeshLambertMaterial({ map: atlas.blocks.chestTop }),
      new THREE.MeshLambertMaterial({ map: atlas.blocks.chestFront }),
      new THREE.MeshLambertMaterial({ map: atlas.blocks.chestSide }),
    ],
    [atlas],
  )

  useEffect(() => {
    return () => {
      chestBoxMaterials.forEach((m) => m.dispose())
    }
  }, [chestBoxMaterials])

  return (
    <group name="fortress-cabin">
      {/* ─────────────── Exterior Starlit Pine Courtyard (seen through windows) ─────────────── */}
      <mesh position={[-13.5, -0.15, 0.5]} receiveShadow>
        <boxGeometry args={[12, 0.3, 20]} />
        <meshLambertMaterial map={atlas.repeat('grassTop', 12, 20)} />
      </mesh>
      <mesh position={[13.5, -0.15, 0.5]} receiveShadow>
        <boxGeometry args={[12, 0.3, 20]} />
        <meshLambertMaterial map={atlas.repeat('grassTop', 12, 20)} />
      </mesh>
      {[
        [-10.5, -2.5],
        [-11.8, 2.8],
        [10.6, -2.2],
        [11.6, 3.2],
      ].map(([tx, tz], idx) => (
        <group key={idx} position={[tx, 0, tz]}>
          <mesh position={[0, 1.4, 0]}>
            <boxGeometry args={[0.7, 2.8, 0.7]} />
            <meshLambertMaterial map={atlas.repeat('spruceLog', 1, 3)} />
          </mesh>
          <mesh position={[0, 3.1, 0]}>
            <boxGeometry args={[2.6, 1.4, 2.6]} />
            <meshLambertMaterial map={atlas.repeat('pineLeaves', 3, 2)} />
          </mesh>
          <mesh position={[0, 4.3, 0]}>
            <boxGeometry args={[1.8, 1.3, 1.8]} />
            <meshLambertMaterial map={atlas.repeat('pineLeaves', 2, 2)} />
          </mesh>
        </group>
      ))}

      {/* ─────────────── Main Stronghold Hall Floor & Carpet Runner ─────────────── */}
      {/* Outer Deepslate Tile Floor Slab (Z: -5.0 to +6.6, X: -7.0 to +7.0) */}
      <mesh position={[0, -0.2, 0.8]} receiveShadow>
        <boxGeometry args={[14.2, 0.4, 11.8]} />
        <meshLambertMaterial map={atlas.repeat('deepslateTiles', 14, 12)} />
      </mesh>
      {/* Inlaid Dark Oak Plank Hall Floor */}
      <mesh position={[0, 0.005, 0.8]} receiveShadow>
        <boxGeometry args={[10.4, 0.02, 9.2]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 10, 9)} />
      </mesh>
      {/* Crimson & Gold Fortress Runner Rug */}
      <mesh position={[0, 0.02, 0.2]} receiveShadow>
        <boxGeometry args={[2.1, 0.02, 9.8]} />
        <meshLambertMaterial color="#7f1d1d" />
      </mesh>
      <mesh position={[-1.08, 0.022, 0.2]}>
        <boxGeometry args={[0.1, 0.02, 9.8]} />
        <meshLambertMaterial color="#d97706" />
      </mesh>
      <mesh position={[1.08, 0.022, 0.2]}>
        <boxGeometry args={[0.1, 0.02, 9.8]} />
        <meshLambertMaterial color="#d97706" />
      </mesh>

      {/* ─────────────── Fortress Walls, Timber Pillars & Rafter Ceiling ─────────────── */}
      {/* South Wall (behind spawn, Z = 6.6) */}
      <mesh position={[0, 0.85, 6.65]}>
        <boxGeometry args={[14.2, 1.7, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 14, 2)} />
      </mesh>
      <mesh position={[0, 3.55, 6.65]}>
        <boxGeometry args={[14.2, 3.7, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 14, 4)} />
      </mesh>
      {/* South Crest Banner */}
      <mesh position={[0, 3.35, 6.36]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[3.8, 1.14]} />
        <meshBasicMaterial map={plaques.crest} />
      </mesh>

      {/* West Wall (X = -6.95, with mullioned window at Z = -3.2.. -1.6? Keep Z=-3.8 window clear of sign wall) */}
      <mesh position={[-6.95, 0.85, 0.8]}>
        <boxGeometry args={[0.5, 1.7, 11.8]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 12, 2)} />
      </mesh>
      <mesh position={[-6.95, 3.55, 2.2]}>
        <boxGeometry args={[0.5, 3.7, 9.0]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 9, 4)} />
      </mesh>
      <mesh position={[-6.95, 4.6, -3.65]}>
        <boxGeometry args={[0.5, 1.6, 2.7]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 3, 2)} />
      </mesh>
      {/* West Window Pane */}
      <mesh position={[-6.92, 2.75, -3.65]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[2.4, 2.1]} />
        <meshBasicMaterial map={atlas.repeat('windowGlass', 2, 2)} transparent side={THREE.DoubleSide} />
      </mesh>

      {/* East Wall (X = +6.95, with window + Hearth) */}
      <mesh position={[6.95, 0.85, 0.8]}>
        <boxGeometry args={[0.5, 1.7, 11.8]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 12, 2)} />
      </mesh>
      <mesh position={[6.95, 3.55, 2.2]}>
        <boxGeometry args={[0.5, 3.7, 9.0]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 9, 4)} />
      </mesh>
      <mesh position={[6.95, 4.6, -3.65]}>
        <boxGeometry args={[0.5, 1.6, 2.7]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 3, 2)} />
      </mesh>
      <mesh position={[6.92, 2.75, -3.65]} rotation={[0, -Math.PI / 2, 0]}>
        <planeGeometry args={[2.4, 2.1]} />
        <meshBasicMaterial map={atlas.repeat('windowGlass', 2, 2)} transparent side={THREE.DoubleSide} />
      </mesh>

      {/* East Wall Cozy Fortress Hearth & Bookshelves (X = 6.3, Z = 1.2) */}
      <group position={[6.35, 0, 1.2]}>
        <mesh position={[0, 1.5, 0]}>
          <boxGeometry args={[0.9, 3.0, 2.4]} />
          <meshLambertMaterial map={atlas.repeat('deepslateBricks', 2, 3)} />
        </mesh>
        <mesh position={[0.15, 4.1, 0]}>
          <boxGeometry args={[0.6, 2.2, 1.4]} />
          <meshLambertMaterial map={atlas.repeat('deepslateBricks', 1, 2)} />
        </mesh>
        {/* Glowing Fireplace Embers */}
        <mesh ref={hearthGlowRef} position={[-0.36, 0.55, 0]}>
          <boxGeometry args={[0.35, 0.65, 1.1]} />
          <meshBasicMaterial color="#ff6b1a" />
        </mesh>
        <mesh position={[-0.32, 0.22, 0]}>
          <boxGeometry args={[0.42, 0.22, 1.2]} />
          <meshLambertMaterial map={atlas.blocks.spruceLog} />
        </mesh>
        {/* Flanking East Bookshelves */}
        <mesh position={[0.05, 1.0, -1.85]}>
          <boxGeometry args={[0.75, 2.0, 1.1]} />
          <meshLambertMaterial map={atlas.repeat('bookshelf', 1, 2)} />
        </mesh>
        <mesh position={[0.05, 1.0, 1.85]}>
          <boxGeometry args={[0.75, 2.0, 1.1]} />
          <meshLambertMaterial map={atlas.repeat('bookshelf', 1, 2)} />
        </mesh>
      </group>

      {/* North Wall West & East Wings (framing the central Stairwell Portal at X ∈ [-1.75, +1.75]) */}
      <mesh position={[-4.45, 0.85, -5.1]}>
        <boxGeometry args={[5.3, 1.7, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 5, 2)} />
      </mesh>
      <mesh position={[-4.45, 3.55, -5.1]}>
        <boxGeometry args={[5.3, 3.7, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 5, 4)} />
      </mesh>
      <mesh position={[4.45, 0.85, -5.1]}>
        <boxGeometry args={[5.3, 1.7, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('deepslateBricks', 5, 2)} />
      </mesh>
      <mesh position={[4.45, 3.55, -5.1]}>
        <boxGeometry args={[5.3, 3.7, 0.5]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 5, 4)} />
      </mesh>
      {/* Header Lintel Above North Stairway Portal */}
      <mesh position={[0, 4.45, -5.1]}>
        <boxGeometry args={[3.7, 1.9, 0.55]} />
        <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 4, 2)} />
      </mesh>
      {/* North Wall Crest Above Stairway */}
      <mesh position={[0, 4.35, -4.8]}>
        <planeGeometry args={[3.5, 1.05]} />
        <meshBasicMaterial map={plaques.crest} />
      </mesh>

      {/* Structural Spruce Log Pillars & Rafter Ceiling */}
      {[
        [-6.6, -4.8],
        [6.6, -4.8],
        [-6.6, 6.3],
        [6.6, 6.3],
        [-1.95, -4.85],
        [1.95, -4.85],
      ].map(([px, pz], idx) => (
        <mesh key={idx} position={[px, 2.65, pz]}>
          <boxGeometry args={[0.45, 5.3, 0.45]} />
          <meshLambertMaterial map={atlas.repeat('spruceLog', 1, 5)} />
        </mesh>
      ))}

      {/* Main Hall Ceiling + Spruce Crossbeams + Hanging Voxel Lanterns */}
      <mesh position={[0, 5.45, 0.8]}>
        <boxGeometry args={[14.4, 0.35, 12.0]} />
        <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 14, 12)} />
      </mesh>
      {[-3.2, 0.4, 4.0].map((bz) => (
        <group key={bz}>
          <mesh position={[0, 5.1, bz]}>
            <boxGeometry args={[13.8, 0.36, 0.36]} />
            <meshLambertMaterial map={atlas.repeat('spruceLog', 14, 1)} />
          </mesh>
          <mesh position={[0, 4.55, bz]}>
            <boxGeometry args={[0.08, 0.75, 0.08]} />
            <meshLambertMaterial color="#272a35" />
          </mesh>
          <mesh position={[0, 4.05, bz]}>
            <boxGeometry args={[0.38, 0.46, 0.38]} />
            <meshStandardMaterial
              map={atlas.blocks.lanternSide}
              emissive="#f59e0b"
              emissiveIntensity={0.85}
            />
          </mesh>
        </group>
      ))}

      {/* ═══════════════ STATION 1: CENTERPIECE LECTERN (`目录`) ═══════════════ */}
      <group position={[0, 0, -0.65]} userData={{ stationId: 'lectern' satisfies StationId }}>
        {/* Generous Invisible Raycast Hitbox */}
        <mesh position={[0, 1.15, 0]}>
          <boxGeometry args={[1.65, 2.3, 1.55]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Chiseled Deepslate Dais */}
        <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.55, 0.2, 1.35]} />
          <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 2, 2)} />
        </mesh>
        {/* Focus highlight trim */}
        <mesh position={[0, 0.21, 0]}>
          <boxGeometry args={[1.38, 0.03, 1.18]} />
          <meshBasicMaterial color={focusedStation === 'lectern' ? '#fde047' : '#b45309'} />
        </mesh>

        {/* Carved Spruce Lectern Pedestal */}
        <mesh position={[0, 0.32, 0]} castShadow>
          <boxGeometry args={[0.88, 0.2, 0.78]} />
          <meshLambertMaterial map={atlas.blocks.sprucePlanks} />
        </mesh>
        <mesh position={[0, 0.74, 0]} castShadow>
          <boxGeometry args={[0.42, 0.68, 0.42]} />
          <meshLambertMaterial map={atlas.blocks.spruceLog} />
        </mesh>
        {/* Slanted Book Rest */}
        <group position={[0, 1.14, 0.04]} rotation={[0.42, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.96, 0.1, 0.72]} />
            <meshLambertMaterial map={atlas.blocks.sprucePlanks} />
          </mesh>
          {/* Open Two-Page Pixel Book & Quill (`目录`) */}
          <mesh position={[0, 0.08, 0]}>
            <boxGeometry args={[0.78, 0.07, 0.56]} />
            <meshStandardMaterial
              map={atlas.blocks.lecternBook}
              emissive={focusedStation === 'lectern' ? '#fbbf24' : '#78350f'}
              emissiveIntensity={focusedStation === 'lectern' ? 0.45 : 0.12}
            />
          </mesh>
        </group>

        {/* Floating Pixel Feather Quill */}
        <group ref={quillRef} position={[0.24, 1.48, 0.05]}>
          <mesh rotation={[0, 0, -0.35]}>
            <boxGeometry args={[0.06, 0.34, 0.04]} />
            <meshBasicMaterial color="#fef3c7" />
          </mesh>
          <mesh position={[-0.04, -0.16, 0]} rotation={[0, 0, -0.35]}>
            <boxGeometry args={[0.03, 0.1, 0.03]} />
            <meshBasicMaterial color="#f59e0b" />
          </mesh>
        </group>

        {/* Floating Bilingual Plaque Above Lectern (readable from both sides) */}
        <mesh position={[0, 2.15, -0.13]}>
          <planeGeometry args={[1.95, 0.73]} />
          <meshBasicMaterial map={plaques.lectern} />
        </mesh>
        <mesh position={[0, 2.15, -0.17]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[1.95, 0.73]} />
          <meshBasicMaterial map={plaques.lectern} />
        </mesh>
      </group>

      {/* ═══════════════ STATION 2: RESUME & LINKS CHEST (`resume-chest`) ═══════════════ */}
      <group
        position={[-4.35, 0, -2.75]}
        rotation={[0, 0.42, 0]}
        userData={{ stationId: 'resume-chest' satisfies StationId }}
      >
        <mesh position={[0, 1.2, 0]}>
          <boxGeometry args={[2.3, 2.4, 1.5]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Flanking Pixel Bookshelf Towers */}
        <mesh position={[-1.08, 0.95, -0.15]} castShadow>
          <boxGeometry args={[0.82, 1.9, 0.82]} />
          <meshLambertMaterial map={atlas.repeat('bookshelf', 1, 2)} />
        </mesh>
        <mesh position={[1.08, 0.95, -0.15]} castShadow>
          <boxGeometry args={[0.82, 1.9, 0.82]} />
          <meshLambertMaterial map={atlas.repeat('bookshelf', 1, 2)} />
        </mesh>

        {/* Chest Plinth */}
        <mesh position={[0, 0.12, 0]} castShadow>
          <boxGeometry args={[1.25, 0.24, 0.96]} />
          <meshLambertMaterial map={atlas.blocks.chiseledDeepslate} />
        </mesh>
        {/* Stronghold Chest Base */}
        <mesh position={[0, 0.5, 0]} material={chestBoxMaterials} castShadow>
          <boxGeometry args={[0.96, 0.54, 0.74]} />
        </mesh>
        {/* Inner Golden Glow when chest opens */}
        <mesh position={[0, 0.76, 0]}>
          <boxGeometry args={[0.82, 0.06, 0.6]} />
          <meshBasicMaterial color={focusedStation === 'resume-chest' ? '#fde047' : '#34d399'} />
        </mesh>
        {/* Hinged Chest Lid */}
        <group ref={chestLidRef} position={[0, 0.77, -0.37]}>
          <mesh position={[0, 0.13, 0.37]} material={chestBoxMaterials} castShadow>
            <boxGeometry args={[0.98, 0.26, 0.76]} />
          </mesh>
        </group>

        {/* Floating Spinning Emerald Emblem */}
        <mesh ref={chestGemRef} position={[0, 1.42, 0]}>
          <octahedronGeometry args={[0.16, 0]} />
          <meshBasicMaterial color="#34d399" />
        </mesh>

        {/* Bilingual Plaque */}
        <mesh position={[0, 2.1, -0.2]}>
          <planeGeometry args={[2.0, 0.75]} />
          <meshBasicMaterial map={plaques.chest} />
        </mesh>
      </group>

      {/* ═══════════════ STATION 3: GUESTBOOK SIGN WALL (`sign-wall`) ═══════════════ */}
      <group
        position={[-6.55, 0, 1.0]}
        rotation={[0, Math.PI / 2, 0]}
        userData={{ stationId: 'sign-wall' satisfies StationId }}
      >
        <mesh position={[0, 1.6, 0.25]}>
          <boxGeometry args={[4.6, 3.0, 0.9]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Spruce Timber Frame Backing */}
        <mesh position={[0, 1.65, 0]}>
          <boxGeometry args={[4.5, 2.6, 0.18]} />
          <meshLambertMaterial map={atlas.repeat('sprucePlanks', 5, 3)} />
        </mesh>
        {/* Highlight Border */}
        <mesh position={[0, 1.65, -0.02]}>
          <boxGeometry args={[4.66, 2.76, 0.12]} />
          <meshBasicMaterial color={focusedStation === 'sign-wall' ? '#fbbf24' : '#3f2a17'} />
        </mesh>

        {/* Top Header Banner */}
        <mesh position={[0, 3.35, 0.08]}>
          <planeGeometry args={[2.6, 0.8]} />
          <meshBasicMaterial map={plaques.signWallHeader} />
        </mesh>

        {/* 6 Mounted Oak Guestbook Cards (3 columns x 2 rows) */}
        {signCardTextures.map((tex, idx) => {
          const col = idx % 3
          const row = Math.floor(idx / 3)
          const sx = (col - 1) * 1.38
          const sy = 2.12 - row * 0.96
          return (
            <group key={displaySigns[idx]?.id ?? idx} position={[sx, sy, 0.13]}>
              <mesh>
                <boxGeometry args={[1.22, 0.68, 0.07]} />
                <meshLambertMaterial map={atlas.blocks.oakSign} />
              </mesh>
              <mesh position={[0, 0, 0.04]}>
                <planeGeometry args={[1.18, 0.65]} />
                <meshBasicMaterial map={tex} />
              </mesh>
            </group>
          )
        })}
      </group>

      {/* ═══════════════ STATION 4: RAVEN MAIL CONTACT DESK (`contact-desk`) ═══════════════ */}
      <group
        position={[4.35, 0, -2.75]}
        rotation={[0, -0.42, 0]}
        userData={{ stationId: 'contact-desk' satisfies StationId }}
      >
        <mesh position={[0, 1.2, 0]}>
          <boxGeometry args={[2.3, 2.4, 1.5]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Dark Oak Scribe Table */}
        <mesh position={[0, 0.9, 0]} castShadow>
          <boxGeometry args={[1.95, 0.14, 1.05]} />
          <meshLambertMaterial map={atlas.repeat('darkOakPlanks', 2, 1)} />
        </mesh>
        {[
          [-0.82, -0.4],
          [0.82, -0.4],
          [-0.82, 0.4],
          [0.82, 0.4],
        ].map(([lx, lz], idx) => (
          <mesh key={idx} position={[lx, 0.44, lz]} castShadow>
            <boxGeometry args={[0.16, 0.88, 0.16]} />
            <meshLambertMaterial map={atlas.blocks.spruceLog} />
          </mesh>
        ))}

        {/* Parchment Scroll + Wax Seal + Desk Lantern */}
        <mesh position={[-0.2, 0.99, 0.06]}>
          <boxGeometry args={[0.68, 0.03, 0.48]} />
          <meshBasicMaterial color="#f5ebd2" />
        </mesh>
        <mesh position={[0.02, 1.01, 0.16]}>
          <boxGeometry args={[0.1, 0.04, 0.1]} />
          <meshBasicMaterial color="#dc2626" />
        </mesh>
        <mesh position={[-0.72, 1.15, -0.22]}>
          <boxGeometry args={[0.28, 0.36, 0.28]} />
          <meshStandardMaterial
            map={atlas.blocks.lanternSide}
            emissive="#fbbf24"
            emissiveIntensity={focusedStation === 'contact-desk' ? 1.1 : 0.7}
          />
        </mesh>

        {/* Perched Voxel Messenger Raven */}
        <group position={[0.62, 0.98, -0.15]} rotation={[0, -0.35, 0]}>
          <mesh position={[0, 0.18, 0]}>
            <boxGeometry args={[0.24, 0.28, 0.34]} />
            <meshLambertMaterial color="#1e293b" />
          </mesh>
          <group position={[0, 0.38, 0.1]}>
            <mesh ref={ravenHeadRef}>
              <boxGeometry args={[0.2, 0.2, 0.22]} />
              <meshLambertMaterial color="#0f172a" />
            </mesh>
            {/* Golden Beak + Tiny Letter */}
            <mesh position={[0, -0.02, 0.15]}>
              <boxGeometry args={[0.08, 0.06, 0.12]} />
              <meshBasicMaterial color="#f59e0b" />
            </mesh>
          </group>
        </group>

        {/* Bilingual Plaque */}
        <mesh position={[0, 2.08, -0.22]}>
          <planeGeometry args={[2.0, 0.75]} />
          <meshBasicMaterial map={plaques.contact} />
        </mesh>
      </group>

      {/* ═══════════════ STATION 5: HEAVY TRAPDOOR & STONE STAIRCASE (`trapdoor`) ═══════════════ */}
      <group userData={{ stationId: 'trapdoor' satisfies StationId }}>
        {/* Stairway Entrance Hitbox */}
        <mesh position={[0, 1.35, -5.05]}>
          <boxGeometry args={[3.3, 2.7, 1.1]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        {/* Heavy Iron-Banded Stronghold Trapdoor Leaf propped open on West Jamb */}
        <group position={[-1.68, 0.08, -5.05]} rotation={[0, 0, 1.32]}>
          <mesh castShadow>
            <boxGeometry args={[1.65, 0.16, 1.65]} />
            <meshLambertMaterial map={atlas.blocks.ironTrapdoor} />
          </mesh>
        </group>

        {/* Glowing Redstone Beacon Strip on Portal Threshold */}
        <mesh position={[0, 0.02, -4.95]}>
          <boxGeometry args={[3.4, 0.04, 0.16]} />
          <meshBasicMaterial color={focusedStation === 'trapdoor' ? '#fde047' : '#ef4444'} />
        </mesh>

        {/* Portal Directional Plaque */}
        <mesh position={[0, 2.95, -4.8]}>
          <planeGeometry args={[2.5, 0.92]} />
          <meshBasicMaterial map={plaques.trapdoor} />
        </mesh>
      </group>

      {/* ─────────────── Descending Vaulted Stone Stairwell (Z: -5.0 -> -13.0) ─────────────── */}
      <group name="descending-stairwell">
        {stairSteps.map((s) => (
          <mesh key={s.key} position={[0, s.topY - 0.35, s.z]} receiveShadow>
            <boxGeometry args={[3.55, 0.7, s.run + 0.04]} />
            <meshLambertMaterial map={atlas.repeat('stoneBricks', 4, 1)} />
          </mesh>
        ))}

        {/* Stairwell Side Walls */}
        <mesh position={[-2.0, -0.5, -9.0]}>
          <boxGeometry args={[0.5, 9.2, 8.4]} />
          <meshLambertMaterial map={atlas.repeat('deepslateBricks', 8, 9)} />
        </mesh>
        <mesh position={[2.0, -0.5, -9.0]}>
          <boxGeometry args={[0.5, 9.2, 8.4]} />
          <meshLambertMaterial map={atlas.repeat('deepslateBricks', 8, 9)} />
        </mesh>

        {/* Sloped Stairwell Ceiling (always 3.7m above stairs!) */}
        <mesh position={[0, 1.35, -9.0]} rotation={[-Math.atan2(5.0, 8.0), 0, 0]}>
          <boxGeometry args={[4.2, 0.45, 9.8]} />
          <meshLambertMaterial map={atlas.repeat('chiseledDeepslate', 4, 10)} />
        </mesh>

        {/* Warm Redstone Stairwell Sconces */}
        {[-6.8, -9.6, -12.0].map((sz, idx) => {
          const tNorm = (STAIR_START_Z - sz) / (STAIR_START_Z - STAIR_END_Z)
          const sy = tNorm * BASEMENT_Y + 2.1
          return (
            <group key={sz}>
              <mesh position={[-1.68, sy, sz]}>
                <boxGeometry args={[0.24, 0.32, 0.24]} />
                <meshStandardMaterial
                  map={atlas.blocks.redstoneLampOn}
                  emissive={idx === 2 ? '#ef4444' : '#f59e0b'}
                  emissiveIntensity={0.9}
                />
              </mesh>
              <mesh position={[1.68, sy, sz]}>
                <boxGeometry args={[0.24, 0.32, 0.24]} />
                <meshStandardMaterial
                  map={atlas.blocks.redstoneLampOn}
                  emissive={idx === 2 ? '#ef4444' : '#f59e0b'}
                  emissiveIntensity={0.9}
                />
              </mesh>
            </group>
          )
        })}
      </group>
    </group>
  )
}
