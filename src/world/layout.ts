import type { ChapterId, Floor, PortfolioContent, Project, StationId } from '@/types/portfolio'

/** Axis-Aligned Bounding Box in world coordinates (meters). */
export interface AABB {
  minX: number
  maxX: number
  minY: number
  maxY: number
  minZ: number
  maxZ: number
}

export interface PlayerPose {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
}

export interface BayPlacement {
  project: Project
  stationId: `bay:${string}`
  side: 'west' | 'east'
  rowIndex: number
  centerX: number
  centerY: number
  centerZ: number
  /** Rotation around Y so bay faces the central redstone corridor. */
  rotationY: number
}

export interface StationAnchor {
  id: StationId
  floor: Floor
  /** Point in 3D space used for proximity / raycast distance & teleport look-target. */
  focusPos: [number, number, number]
  /** Standing pose when teleporting to this station. */
  standPose: PlayerPose
  maxDistance: number
}

export interface WorldLayout {
  bayPlacements: BayPlacement[]
  tunnelProject: Project | undefined
  basementEndZ: number
  tunnelZ: number
  colliders: AABB[]
  stations: StationAnchor[]
  /** Sample walkable floor height directly beneath `(x, z)` near current `y`. */
  sampleFloorY: (x: number, z: number, currentY: number) => number
}

/* ───────────── Architectural Constants ───────────── */

export const PLAYER_RADIUS = 0.38
export const PLAYER_HEIGHT = 1.72
export const PLAYER_EYE_HEIGHT = 1.62

export const MAIN_SPAWN: PlayerPose = {
  x: 0,
  y: 0,
  z: 4.5,
  yaw: 0,
  pitch: -0.04,
}

export const BASEMENT_LANDING_POSE: PlayerPose = {
  x: 0,
  y: -5.0,
  z: -13.6,
  yaw: 0,
  pitch: -0.02,
}

export const UPSTAIRS_RETURN_POSE: PlayerPose = {
  x: 0,
  y: 0,
  z: -3.4,
  yaw: Math.PI,
  pitch: -0.04,
}

/** Stairwell connects Main Hall North Portal (`z = -5.0, y = 0`) to Basement (`z = -13.0, y = -5.0`). */
export const STAIR_START_Z = -5.0
export const STAIR_END_Z = -13.0
export const STAIR_HALF_WIDTH = 1.75
export const BASEMENT_Y = -5.0
export const STAIR_STEPS = 16

export function getFloorForY(y: number): Floor {
  return y < -2.35 ? 'basement' : 'main'
}

export function computeWorldLayout(content: PortfolioContent): WorldLayout {
  const bayProjects = content.projects.filter(
    (p) => p.chapter !== '00' && p.status !== 'under-excavation',
  )
  const tunnelProject = content.projects.find(
    (p) => p.status === 'under-excavation' || p.chapter === '05',
  )

  const rowCount = Math.max(2, Math.ceil(bayProjects.length / 2))
  const firstRowZ = -17.5
  const rowSpacing = 6.4

  const bayPlacements: BayPlacement[] = bayProjects.map((project, index) => {
    const side: 'west' | 'east' = index % 2 === 0 ? 'west' : 'east'
    const rowIndex = Math.floor(index / 2)
    const centerZ = firstRowZ - rowIndex * rowSpacing
    const centerX = side === 'west' ? -5.35 : 5.35
    const rotationY = side === 'west' ? Math.PI / 2 : -Math.PI / 2
    return {
      project,
      stationId: `bay:${project.id}`,
      side,
      rowIndex,
      centerX,
      centerY: BASEMENT_Y,
      centerZ,
      rotationY,
    }
  })

  const tunnelZ = firstRowZ - (rowCount - 1) * rowSpacing - 5.6
  const basementEndZ = tunnelZ - 1.2

  const colliders: AABB[] = [
    /* ── Main Stronghold Cabin Perimeter Walls (X ∈ [-7, +7], Z ∈ [-5, +6.5], Y ∈ [-0.5, 5.6]) ── */
    { minX: -7.6, maxX: 7.6, minY: -0.5, maxY: 5.8, minZ: 6.4, maxZ: 7.2 },
    { minX: -7.4, maxX: -6.7, minY: -0.5, maxY: 5.8, minZ: -5.4, maxZ: 6.8 },
    { minX: 6.7, maxX: 7.4, minY: -0.5, maxY: 5.8, minZ: -5.4, maxZ: 6.8 },
    // North wall West & East wings (leaves center stairwell X ∈ [-1.75, +1.75] open)
    { minX: -7.2, maxX: -1.75, minY: -0.5, maxY: 5.8, minZ: -5.5, maxZ: -4.85 },
    { minX: 1.75, maxX: 7.2, minY: -0.5, maxY: 5.8, minZ: -5.5, maxZ: -4.85 },

    /* ── Main Hall Furniture Colliders ── */
    // Centerpiece Lectern plinth
    { minX: -0.75, maxX: 0.75, minY: 0, maxY: 1.5, minZ: -1.25, maxZ: -0.05 },
    // Resume Chest + flanking bookshelves (West-North)
    { minX: -5.6, maxX: -3.2, minY: 0, maxY: 2.2, minZ: -3.55, maxZ: -2.15 },
    // Guestbook Sign Wall frame (West wall)
    { minX: -6.8, maxX: -6.15, minY: 0, maxY: 3.0, minZ: -1.4, maxZ: 3.4 },
    // Raven Mail Contact Desk (East-North)
    { minX: 3.2, maxX: 5.6, minY: 0, maxY: 1.4, minZ: -3.55, maxZ: -2.15 },
    // Cozy Hearth / Bookshelf Nook (East wall)
    { minX: 5.85, maxX: 6.8, minY: 0, maxY: 3.2, minZ: -0.4, maxZ: 2.8 },

    /* ── Descending Stone Stairwell Side Walls (Z ∈ [-13.1, -4.9]) ── */
    { minX: -2.55, maxX: -1.75, minY: -5.5, maxY: 4.5, minZ: -13.1, maxZ: -4.9 },
    { minX: 1.75, maxX: 2.55, minY: -5.5, maxY: 4.5, minZ: -13.1, maxZ: -4.9 },

    /* ── Underground Redstone Basement Perimeter Walls (X ∈ [-7.0, +7.0], Z ∈ [basementEndZ, -13.0]) ── */
    { minX: -7.8, maxX: -1.75, minY: -5.5, maxY: 0, minZ: -13.1, maxZ: -12.4 },
    { minX: 1.75, maxX: 7.8, minY: -5.5, maxY: 0, minZ: -13.1, maxZ: -12.4 },
    { minX: -7.8, maxX: -7.0, minY: -5.5, maxY: 0, minZ: basementEndZ - 2, maxZ: -12.6 },
    { minX: 7.0, maxX: 7.8, minY: -5.5, maxY: 0, minZ: basementEndZ - 2, maxZ: -12.6 },
    // Basement North end wall + Vault 05 Barricade
    { minX: -7.8, maxX: 7.8, minY: -5.5, maxY: 0, minZ: tunnelZ - 2.2, maxZ: tunnelZ - 0.55 },
  ]

  for (const bay of bayPlacements) {
    if (bay.side === 'west') {
      colliders.push({
        minX: -7.0,
        maxX: -4.55,
        minY: BASEMENT_Y,
        maxY: BASEMENT_Y + 2.8,
        minZ: bay.centerZ - 1.55,
        maxZ: bay.centerZ + 1.55,
      })
    } else {
      colliders.push({
        minX: 4.55,
        maxX: 7.0,
        minY: BASEMENT_Y,
        maxY: BASEMENT_Y + 2.8,
        minZ: bay.centerZ - 1.55,
        maxZ: bay.centerZ + 1.55,
      })
    }
  }

  const stations: StationAnchor[] = [
    {
      id: 'lectern',
      floor: 'main',
      focusPos: [0, 1.25, -0.65],
      standPose: { x: 0, y: 0, z: 1.25, yaw: 0, pitch: -0.1 },
      maxDistance: 4.5,
    },
    {
      id: 'resume-chest',
      floor: 'main',
      focusPos: [-4.35, 1.0, -2.75],
      standPose: { x: -3.2, y: 0, z: -0.95, yaw: 0.56, pitch: -0.12 },
      maxDistance: 4.6,
    },
    {
      id: 'sign-wall',
      floor: 'main',
      focusPos: [-6.35, 1.55, 1.0],
      standPose: { x: -4.2, y: 0, z: 1.0, yaw: Math.PI / 2, pitch: 0 },
      maxDistance: 4.8,
    },
    {
      id: 'contact-desk',
      floor: 'main',
      focusPos: [4.35, 1.15, -2.75],
      standPose: { x: 3.2, y: 0, z: -0.95, yaw: -0.56, pitch: -0.1 },
      maxDistance: 4.6,
    },
    {
      id: 'trapdoor',
      floor: 'main',
      focusPos: [0, 1.1, -4.95],
      standPose: BASEMENT_LANDING_POSE,
      maxDistance: 4.8,
    },
    ...bayPlacements.map(
      (bay): StationAnchor => ({
        id: bay.stationId,
        floor: 'basement',
        focusPos: [bay.centerX, BASEMENT_Y + 1.55, bay.centerZ],
        standPose: {
          x: bay.side === 'west' ? -2.35 : 2.35,
          y: BASEMENT_Y,
          z: bay.centerZ,
          yaw: bay.side === 'west' ? Math.PI / 2 : -Math.PI / 2,
          pitch: -0.02,
        },
        maxDistance: 5.2,
      }),
    ),
    {
      id: 'tunnel',
      floor: 'basement',
      focusPos: [0, BASEMENT_Y + 1.45, tunnelZ - 0.6],
      standPose: { x: 0, y: BASEMENT_Y, z: tunnelZ + 2.3, yaw: 0, pitch: -0.03 },
      maxDistance: 5.2,
    },
  ]

  const sampleFloorY = (x: number, z: number, _currentY: number): number => {
    if (z >= STAIR_START_Z) {
      return 0
    }
    if (z < STAIR_START_Z && z > STAIR_END_Z && Math.abs(x) <= STAIR_HALF_WIDTH + 0.35) {
      const tNorm = (STAIR_START_Z - z) / (STAIR_START_Z - STAIR_END_Z)
      const stepped = Math.min(1, Math.max(0, Math.floor(tNorm * STAIR_STEPS) / STAIR_STEPS))
      const smooth = Math.min(1, Math.max(0, tNorm))
      return (stepped * 0.35 + smooth * 0.65) * BASEMENT_Y
    }
    return BASEMENT_Y
  }

  return {
    bayPlacements,
    tunnelProject,
    basementEndZ,
    tunnelZ,
    colliders,
    stations,
    sampleFloorY,
  }
}

export function resolveTeleportPose(
  layout: WorldLayout,
  target: StationId | ChapterId,
  currentFloor: Floor,
): PlayerPose | null {
  if (target === '00') return MAIN_SPAWN
  if (target === 'trapdoor') {
    return currentFloor === 'main' ? BASEMENT_LANDING_POSE : UPSTAIRS_RETURN_POSE
  }
  const direct = layout.stations.find((s) => s.id === target)
  if (direct) return direct.standPose

  const byChapter = layout.bayPlacements.find((b) => b.project.chapter === target)
  if (byChapter) {
    return layout.stations.find((s) => s.id === byChapter.stationId)?.standPose ?? null
  }
  if (target === '05' || (layout.tunnelProject && target === layout.tunnelProject.chapter)) {
    return layout.stations.find((s) => s.id === 'tunnel')?.standPose ?? null
  }
  return null
}
