import type { ChapterId, Floor, PortfolioContent, Project, StationId } from '@/types/portfolio'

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
  rotationY: number
}

export interface StationAnchor {
  id: StationId
  floor: Floor
  focusPos: [number, number, number]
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
  sampleFloorY: (x: number, z: number, currentY: number) => number
}

export const PLAYER_RADIUS = 0.36
export const PLAYER_HEIGHT = 1.78
export const PLAYER_EYE_HEIGHT = 1.62

/** Rooftop & Starship-Bridge Lab Main Floor Y height on the Lab Tower (centered at X=0, Z=0). */
export const ROOF_Y = 48.5
/** Server-room lab basement floor Y height inside the Lab Tower shaft. */
export const BASEMENT_Y = 34.0
/** Z plane of the hexagonal amber doorway separating the rooftop forecourt (+Z) from the starship bridge (-Z). */
export const LAB_DOOR_Z = 2.8

/** Player pose where the fly-in lands on the rooftop forecourt facing the hexagonal Lab Pavilion door. */
export const ROOFTOP_SPAWN: PlayerPose = {
  x: 0,
  y: ROOF_Y,
  z: 10.2,
  yaw: 0,
  pitch: 0.08,
}

/** Alias kept for shared imports. */
export const OUTDOOR_SPAWN: PlayerPose = ROOFTOP_SPAWN

export const BASEMENT_LANDING_POSE: PlayerPose = {
  x: 0,
  y: BASEMENT_Y,
  z: 1.8,
  yaw: 0,
  pitch: 0,
}

export const UPSTAIRS_RETURN_POSE: PlayerPose = {
  x: 7.2,
  y: ROOF_Y,
  z: -10.2,
  yaw: Math.PI / 2,
  pitch: 0,
}

export function getFloorForY(y: number): Floor {
  return y < 41.0 ? 'basement' : 'main'
}

export function getFloorForPose(x: number, y: number, z: number): Floor {
  if (y < 41.0) return 'basement'
  if (z > LAB_DOOR_Z - 0.15 || Math.abs(x) > 10.4) return 'rooftop'
  return 'main'
}

export function computeWorldLayout(content: PortfolioContent): WorldLayout {
  const bayProjects = content.projects.filter(
    (p) => p.chapter !== '00' && p.status !== 'under-excavation',
  )
  const tunnelProject = content.projects.find(
    (p) => p.status === 'under-excavation' || p.chapter === '05',
  )

  const rowCount = Math.max(2, Math.ceil(bayProjects.length / 2))
  const firstRowZ = -3.2
  const rowSpacing = 5.8

  const bayPlacements: BayPlacement[] = bayProjects.map((project, index) => {
    const side: 'west' | 'east' = index % 2 === 0 ? 'west' : 'east'
    const rowIndex = Math.floor(index / 2)
    const centerZ = firstRowZ - rowIndex * rowSpacing
    const centerX = side === 'west' ? -5.6 : 5.6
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

  const tunnelZ = firstRowZ - (rowCount - 1) * rowSpacing - 5.2
  const basementEndZ = tunnelZ - 1.6

  const colliders: AABB[] = [
    /* ── Rooftop Deck Perimeter Railings (X ∈ [-11.5, +11.5], Z ∈ [-14.4, +11.8], Y = 48.5) ── */
    { minX: -12.1, maxX: 12.1, minY: ROOF_Y - 0.5, maxY: ROOF_Y + 3.8, minZ: 11.75, maxZ: 12.4 },
    { minX: -12.1, maxX: 12.1, minY: ROOF_Y - 0.5, maxY: ROOF_Y + 3.8, minZ: -14.8, maxZ: -14.1 },
    { minX: -12.1, maxX: -11.45, minY: ROOF_Y - 0.5, maxY: ROOF_Y + 3.8, minZ: -14.6, maxZ: 12.2 },
    { minX: 11.45, maxX: 12.1, minY: ROOF_Y - 0.5, maxY: ROOF_Y + 3.8, minZ: -14.6, maxZ: 12.2 },

    /* ── Rooftop Machinery Props (West & East Forecourt) ── */
    { minX: -10.8, maxX: -8.4, minY: ROOF_Y, maxY: ROOF_Y + 2.8, minZ: 6.4, maxZ: 9.0 },
    { minX: 8.4, maxX: 10.8, minY: ROOF_Y, maxY: ROOF_Y + 2.2, minZ: 6.4, maxZ: 9.0 },

    /* ── Starship-Bridge Lab Pavilion Walls (X ∈ [-10.2, +10.2], Z ∈ [-13.8, +2.8], Hex Doorway X ∈ [-1.95, +1.95]) ── */
    // South front wall West & East of Hexagonal Amber Doorway
    { minX: -10.55, maxX: -1.95, minY: ROOF_Y, maxY: ROOF_Y + 6.2, minZ: 2.6, maxZ: 3.05 },
    { minX: 1.95, maxX: 10.55, minY: ROOF_Y, maxY: ROOF_Y + 6.2, minZ: 2.6, maxZ: 3.05 },
    // West, East, and North Bridge Bulkhead Walls
    { minX: -10.55, maxX: -10.05, minY: ROOF_Y, maxY: ROOF_Y + 6.2, minZ: -14.0, maxZ: 3.0 },
    { minX: 10.05, maxX: 10.55, minY: ROOF_Y, maxY: ROOF_Y + 6.2, minZ: -14.0, maxZ: 3.0 },
    { minX: -10.55, maxX: 10.55, minY: ROOF_Y, maxY: ROOF_Y + 6.2, minZ: -14.1, maxZ: -13.6 },

    /* ── Starship-Bridge Interior Pedestals & Consoles ── */
    // Central Holo Table (`lectern`) at (0, 48.5, -3.4)
    { minX: -1.45, maxX: 1.45, minY: ROOF_Y, maxY: ROOF_Y + 1.4, minZ: -4.85, maxZ: -1.95 },
    // Bridge Consoles (West & East forward banks near viewports)
    { minX: -7.4, maxX: -5.2, minY: ROOF_Y, maxY: ROOF_Y + 1.5, minZ: -11.4, maxZ: -9.8 },
    { minX: 5.2, maxX: 7.4, minY: ROOF_Y, maxY: ROOF_Y + 1.5, minZ: -11.4, maxZ: -9.8 },
    // Resume Locker (`resume-chest`) on Front-West wall (-9.4, 48.5, -1.0)
    { minX: -10.1, maxX: -8.65, minY: ROOF_Y, maxY: ROOF_Y + 2.6, minZ: -2.0, maxZ: 0.0 },
    // Hobbies Counter & Popcorn Stand (`hobbies`) on Mid-West wall (-9.4, 48.5, -5.6)
    { minX: -10.1, maxX: -8.75, minY: ROOF_Y, maxY: ROOF_Y + 1.5, minZ: -7.4, maxZ: -3.8 },
    // Comms Terminal (`contact-desk`) on Front-East wall (+9.4, 48.5, -1.0)
    { minX: 8.65, maxX: 10.1, minY: ROOF_Y, maxY: ROOF_Y + 1.8, minZ: -2.0, maxZ: 0.0 },
    // Lab Elevator Airlock (`trapdoor`) on Rear-East wall (+9.4, 48.5, -10.2)
    { minX: 8.85, maxX: 10.15, minY: ROOF_Y, maxY: ROOF_Y + 3.4, minZ: -11.6, maxZ: -8.8 },

    /* ── Server-Room Lab Basement Walls (X ∈ [-7.0, +7.0], Z ∈ [tunnelZ - 0.5, +4.2], Y = 34.0) ── */
    { minX: -7.6, maxX: 7.6, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: 4.1, maxZ: 4.7 },
    { minX: -7.5, maxX: -6.85, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: basementEndZ, maxZ: 4.6 },
    { minX: 6.85, maxX: 7.5, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: basementEndZ, maxZ: 4.6 },
    // Sealed Sector 05 Corridor Bulkhead
    { minX: -7.6, maxX: 7.6, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: tunnelZ - 1.2, maxZ: tunnelZ - 0.35 },
  ]

  for (const bay of bayPlacements) {
    if (bay.side === 'west') {
      colliders.push({
        minX: -6.9,
        maxX: -4.75,
        minY: BASEMENT_Y,
        maxY: BASEMENT_Y + 3.2,
        minZ: bay.centerZ - 1.65,
        maxZ: bay.centerZ + 1.65,
      })
    } else {
      colliders.push({
        minX: 4.75,
        maxX: 6.9,
        minY: BASEMENT_Y,
        maxY: BASEMENT_Y + 3.2,
        minZ: bay.centerZ - 1.65,
        maxZ: bay.centerZ + 1.65,
      })
    }
  }

  const stations: StationAnchor[] = [
    {
      id: 'lectern',
      floor: 'main',
      focusPos: [0, ROOF_Y + 1.35, -3.4],
      standPose: { x: 0, y: ROOF_Y, z: 0.2, yaw: 0, pitch: 0.02 },
      maxDistance: 4.6,
    },
    {
      id: 'project-screen',
      floor: 'main',
      focusPos: [0, ROOF_Y + 3.2, -13.5],
      standPose: { x: 0, y: ROOF_Y, z: -8.2, yaw: 0, pitch: 0.08 },
      maxDistance: 6.5,
    },
    {
      id: 'hobbies',
      floor: 'main',
      focusPos: [-9.65, ROOF_Y + 2.2, -5.6],
      standPose: { x: -4.9, y: ROOF_Y, z: -5.6, yaw: Math.PI / 2, pitch: 0.05 },
      maxDistance: 5.4,
    },
    {
      id: 'resume-chest',
      floor: 'main',
      focusPos: [-9.35, ROOF_Y + 1.45, -1.0],
      standPose: { x: -6.4, y: ROOF_Y, z: -1.0, yaw: Math.PI / 2, pitch: -0.03 },
      maxDistance: 4.2,
    },
    {
      id: 'contact-desk',
      floor: 'main',
      focusPos: [9.35, ROOF_Y + 1.35, -1.0],
      standPose: { x: 6.4, y: ROOF_Y, z: -1.0, yaw: -Math.PI / 2, pitch: -0.03 },
      maxDistance: 4.2,
    },
    {
      id: 'sign-wall',
      floor: 'main',
      focusPos: [9.75, ROOF_Y + 2.1, -5.6],
      standPose: { x: 5.8, y: ROOF_Y, z: -5.6, yaw: -Math.PI / 2, pitch: 0.03 },
      maxDistance: 4.8,
    },
    {
      id: 'trapdoor',
      floor: 'main',
      focusPos: [9.35, ROOF_Y + 1.5, -10.2],
      standPose: { x: 6.4, y: ROOF_Y, z: -10.2, yaw: -Math.PI / 2, pitch: 0 },
      maxDistance: 4.2,
    },
    ...bayPlacements.map((bay): StationAnchor => ({
      id: bay.stationId,
      floor: 'basement',
      focusPos: [
        bay.side === 'west' ? -5.1 : 5.1,
        BASEMENT_Y + 1.6,
        bay.centerZ,
      ],
      standPose: {
        x: bay.side === 'west' ? -1.65 : 1.65,
        y: BASEMENT_Y,
        z: bay.centerZ + 0.55,
        yaw: bay.side === 'west' ? Math.PI / 2 - 0.14 : -Math.PI / 2 + 0.14,
        pitch: -0.02,
      },
      maxDistance: 4.6,
    })),
    {
      id: 'tunnel',
      floor: 'basement',
      focusPos: [0, BASEMENT_Y + 1.5, tunnelZ],
      standPose: {
        x: 0,
        y: BASEMENT_Y,
        z: tunnelZ + 2.8,
        yaw: 0,
        pitch: -0.03,
      },
      maxDistance: 4.4,
    },
  ]

  const sampleFloorY = (_x: number, _z: number, currentY: number): number => {
    return currentY < 41.0 ? BASEMENT_Y : ROOF_Y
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

export function resolvePlayerHorizontal(
  layout: WorldLayout,
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  playerY: number,
): [number, number] {
  const minY = playerY + 0.15
  const maxY = playerY + PLAYER_HEIGHT

  const collides = (cx: number, cz: number): boolean => {
    if (playerY >= 41.0) {
      if (cx < -11.4 || cx > 11.4 || cz < -14.1 || cz > 11.75) return true
    } else {
      if (cx < -6.85 || cx > 6.85 || cz < layout.basementEndZ + 0.4 || cz > 4.05) return true
    }

    for (const box of layout.colliders) {
      if (maxY <= box.minY || minY >= box.maxY) continue
      const closestX = Math.max(box.minX, Math.min(cx, box.maxX))
      const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ))
      const dx = cx - closestX
      const dz = cz - closestZ
      if (dx * dx + dz * dz < PLAYER_RADIUS * PLAYER_RADIUS) {
        return true
      }
    }
    return false
  }

  let rx = nextX
  if (collides(rx, prevZ)) {
    rx = prevX
  }
  let rz = nextZ
  if (collides(rx, rz)) {
    rz = prevZ
  }
  return [rx, rz]
}

export function resolveTeleportPose(
  layout: WorldLayout,
  target: StationId | ChapterId,
  currentFloor: Floor,
): PlayerPose | null {
  if (target === '00') {
    return layout.stations.find((s) => s.id === 'lectern')?.standPose ?? ROOFTOP_SPAWN
  }
  if (target === '05') {
    return layout.stations.find((s) => s.id === 'tunnel')?.standPose ?? null
  }
  if (target === 'trapdoor') {
    return currentFloor === 'basement' ? UPSTAIRS_RETURN_POSE : BASEMENT_LANDING_POSE
  }
  if (target === ('rooftop' as string)) {
    return ROOFTOP_SPAWN
  }

  const byStation = layout.stations.find((s) => s.id === target)
  if (byStation) return byStation.standPose

  const byChapter = layout.bayPlacements.find((b) => b.project.chapter === target)
  if (byChapter) {
    const anchor = layout.stations.find((s) => s.id === byChapter.stationId)
    if (anchor) return anchor.standPose
  }

  const bySlug = layout.bayPlacements.find((b) => b.project.id === target)
  if (bySlug) {
    const anchor = layout.stations.find((s) => s.id === bySlug.stationId)
    if (anchor) return anchor.standPose
  }

  return null
}
