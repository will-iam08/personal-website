import { L2, L2_Y } from './l2'
import { labExterior } from './labExterior'
import type { ChapterId, Floor, PortfolioContent, Project, StationId } from '@/types/portfolio'
import { content as defaultContent } from '@/content'
import type { LabData } from './labModel'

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
  /** Stand position `[x, y, z]` where the player stands when inspecting this station. */
  anchor: [number, number, number]
  /** Framing camera position `[x, y, z]` for auto-focus / station view. */
  eye: [number, number, number]
  /** Framing camera lookAt target `[x, y, z]`. */
  look: [number, number, number]
  /** Legacy alias equal to `look`. */
  focusPos: [number, number, number]
  standPose: PlayerPose
  /** Radius in floor-local XZ units within which `[E] 查看` triggers (`3.4` in lab). */
  radius: number
  /** True for v3.2/v3.3 camera-framing info-panel stations (`0.6s` idle auto-focus + `0.8s` ease). */
  autoFocus: boolean
}

/** walkable rectangle of the main lab hall (x/z extents) */
export interface LabBounds {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

export interface WorldLayout {
  /** v5: true when the lab comes from public/models/lab.glb (anchors, colliders and spawns read from it) */
  hasLabModel: boolean
  labBounds: LabBounds
  labEntry: PlayerPose
  labElevator: PlayerPose
  labExitDoor: [number, number, number] | null
  bayPlacements: BayPlacement[]
  tunnelProject: Project | undefined
  basementEndZ: number
  tunnelZ: number
  colliders: AABB[]
  stations: StationAnchor[]
  stationMap: Record<string, StationAnchor>
  sampleFloorY: (x: number, z: number, currentY: number) => number
}

export const PLAYER_RADIUS = 0.36
export const PLAYER_HEIGHT = 1.78
/** v5: player eye height 1.65 m, character height 1.78 m (the researcher is rescaled to match). */
export const PLAYER_EYE_HEIGHT = 1.65

/** Eye height inside the 34x42x11.6 two-hall starship lab (matches mockup's 5.2 camera & 4.05m NPCs). */
export const LAB_EYE_HEIGHT = 4.9
export const LAB_PLAYER_SCALE = 2.28
/**
 * v5: the whole interior (geometry, stations, colliders, NPC paths, lights) is authored in the original 34x42x11.6 lab units and
 * scaled by LAB_SCALE about (x=0, z=0, y=LAB_Y). 1.7 gives a 58 x 71 hall with a ~20 m ceiling plus an atrium on top.
 */
export const LAB_SCALE = 1.7
/** lab-authored (x, z) → world (x, z) */
export const labXZ = (x: number, z: number): [number, number] => [x * LAB_SCALE, z * LAB_SCALE]
/** lab-authored height above the lab floor → world y */
export const labY = (h: number): number => LAB_Y + h * LAB_SCALE

/** Rooftop deck Y height on the exterior Lab Tower (centered at X=0, Z=0). */
export const ROOF_Y = 48.5
/** Enclosed Grand Two-Hall Starship Lab Y height (`34 x 42 x 11.6` interior). */
export const LAB_Y = -80.0
/** Server-room lab basement floor Y height. */
export const BASEMENT_Y = -140.0
/** Z plane of the exterior hexagonal amber doorway on the Lab Tower rooftop. */
export const LAB_DOOR_Z = 2.8

/** Player pose where the fly-in lands on the rooftop forecourt facing the hexagonal Lab Pavilion door. */
export const ROOFTOP_SPAWN: PlayerPose = {
  x: 0,
  y: ROOF_Y,
  z: 10.2,
  yaw: 0,
  pitch: 0.08,
}

/** Pose on the rooftop when stepping back outside through the Lab Exit Door. */
export const ROOFTOP_RETURN_POSE: PlayerPose = {
  x: 0,
  y: ROOF_Y,
  z: 7.4,
  yaw: 0,
  pitch: 0.06,
}

/** Spawn pose just inside the Lab Front Hall Exit Door facing inward (`Z = 22.5`, facing `-Z`). */
export const LAB_ENTRY_SPAWN: PlayerPose = {
  x: 0,
  y: LAB_Y,
  z: 22.5 * LAB_SCALE,
  yaw: 0,
  pitch: -0.06,
}

/** Alias kept for shared imports. */
export const OUTDOOR_SPAWN: PlayerPose = ROOFTOP_SPAWN

export const BASEMENT_LANDING_POSE: PlayerPose = {
  x: 0,
  y: BASEMENT_Y,
  z: 0.6,
  yaw: Math.PI, // face +Z: the basement elevator door (trapdoor anchor at z = 3.0)
  pitch: 0,
}

export const UPSTAIRS_RETURN_POSE: PlayerPose = {
  x: 10.2 * LAB_SCALE,
  y: LAB_Y,
  z: 7.6 * LAB_SCALE,
  yaw: Math.PI / 2,
  pitch: -0.04,
}

export function getFloorForY(y: number): Floor {
  if (y < -110.0) return 'basement'
  if (y < 0) return 'main'
  return 'rooftop'
}

export function getFloorForPose(_x: number, y: number, _z: number): Floor {
  return getFloorForY(y)
}

/** `humanLab` = the authored lab.glb is in real metres, so the visitor keeps the 1.65 m eye height there too. */
export function getEyeHeightForY(y: number, humanLab = false): number {
  return y < 0 && y >= -110.0 && !humanLab ? LAB_EYE_HEIGHT : PLAYER_EYE_HEIGHT
}

function makePoseFacing(
  ax: number,
  ay: number,
  az: number,
  lx: number,
  lz: number,
  pitch = -0.06,
): PlayerPose {
  // Forward vector in PlayerController is (-sin(yaw), -cos(yaw))
  const dx = lx - ax
  const dz = lz - az
  const yaw = Math.atan2(-dx, -dz)
  return { x: ax, y: ay, z: az, yaw, pitch }
}

export function computeWorldLayout(content: PortfolioContent, lab: LabData | null = null): WorldLayout {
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
    /* ── 1. Rooftop Forecourt Colliders (ROOF_Y = 48.5, X ∈ [-11.4, +11.4], Z ∈ [+2.9, +11.8]) ── */
    { minX: -12.1, maxX: 12.1, minY: ROOF_Y - 0.5, maxY: ROOF_Y + 4.0, minZ: 11.75, maxZ: 12.4 },
    { minX: -12.1, maxX: -11.45, minY: ROOF_Y - 0.5, maxY: ROOF_Y + 4.0, minZ: 2.5, maxZ: 12.2 },
    { minX: 11.45, maxX: 12.1, minY: ROOF_Y - 0.5, maxY: ROOF_Y + 4.0, minZ: 2.5, maxZ: 12.2 },
    // South Pavilion Exterior Wall West & East of Hexagonal Doorway (X ∈ [-2.1, +2.1] triggers lab entry!)
    { minX: -12.0, maxX: -2.05, minY: ROOF_Y - 0.2, maxY: ROOF_Y + 6.2, minZ: 2.4, maxZ: 3.15 },
    { minX: 2.05, maxX: 12.0, minY: ROOF_Y - 0.2, maxY: ROOF_Y + 6.2, minZ: 2.4, maxZ: 3.15 },
    // Rooftop Machinery Props
    { minX: -10.8, maxX: -8.4, minY: ROOF_Y, maxY: ROOF_Y + 2.8, minZ: 6.4, maxZ: 9.0 },
    { minX: 8.4, maxX: 10.8, minY: ROOF_Y, maxY: ROOF_Y + 2.2, minZ: 6.4, maxZ: 9.0 },

    /* ── 2. Grand Two-Hall Starship Lab Colliders (LAB_Y = -80.0, X ∈ [-13.6, +13.6], Z ∈ [-11.5, +25.4]) ── */
    // Central Holo Table (`skills`, 7.6 x 7.6 around (0, -3))
    { minX: -4.25, maxX: 4.25, minY: LAB_Y, maxY: LAB_Y + 5.5, minZ: -7.25, maxZ: 1.25 },
    // Left & Right Forward Bridge Consoles (X = ±12.3, Z ∈ [-11.8, -3.0])
    { minX: -14.5, maxX: -10.8, minY: LAB_Y, maxY: LAB_Y + 5.0, minZ: -12.2, maxZ: -2.6 },
    { minX: 10.8, maxX: 14.5, minY: LAB_Y, maxY: LAB_Y + 5.0, minZ: -12.2, maxZ: -2.6 },
    // West Movie Counter & Gym Bench/Rack & Hiking Mountain Pedestal
    { minX: -16.0, maxX: -13.2, minY: LAB_Y, maxY: LAB_Y + 5.0, minZ: -8.6, maxZ: -4.4 },
    { minX: -16.0, maxX: -11.8, minY: LAB_Y, maxY: LAB_Y + 5.0, minZ: -1.5, maxZ: 3.4 },
    { minX: -16.0, maxX: -11.1, minY: LAB_Y, maxY: LAB_Y + 5.0, minZ: 5.1, maxZ: 8.1 },
    // East Tennis Arcade Cabinet
    { minX: 13.6, maxX: 16.0, minY: LAB_Y, maxY: LAB_Y + 7.0, minZ: 0.3, maxZ: 3.3 },
    // East Elevator Airlock Housing
    { minX: 12.6, maxX: 16.0, minY: LAB_Y, maxY: LAB_Y + 9.5, minZ: 5.6, maxZ: 9.6 },
    // Twin Pillared Archway between Bridge Hall and Front Hall (X = ±9, Z = 10)
    { minX: -9.95, maxX: -8.05, minY: LAB_Y, maxY: LAB_Y + 11.6, minZ: 9.05, maxZ: 10.95 },
    { minX: 8.05, maxX: 9.95, minY: LAB_Y, maxY: LAB_Y + 11.6, minZ: 9.05, maxZ: 10.95 },
    // Front Hall Right: Electronics Bench (`bench`, X = 11.5, Z = 18)
    { minX: 9.8, maxX: 16.0, minY: LAB_Y, maxY: LAB_Y + 6.0, minZ: 15.0, maxZ: 21.0 },
    // Front Hall Left: Awards Lounge Couch & Coffee Table (`awards`, Z = 20)
    { minX: -16.0, maxX: -11.0, minY: LAB_Y, maxY: LAB_Y + 4.5, minZ: 17.6, maxZ: 22.4 },
    { minX: -10.4, maxX: -8.4, minY: LAB_Y, maxY: LAB_Y + 3.0, minZ: 18.9, maxZ: 21.1 },
    // Front Hall Center-Left: Reception Desk (X = -5, Z = 21)
    { minX: -7.5, maxX: -2.5, minY: LAB_Y, maxY: LAB_Y + 4.0, minZ: 19.9, maxZ: 22.1 },
    // Front Hall Corner Plants & Resume / Comms Terminals
    { minX: -15.2, maxX: -12.8, minY: LAB_Y, maxY: LAB_Y + 5.0, minZ: 11.6, maxZ: 13.4 },
    { minX: -16.0, maxX: -12.8, minY: LAB_Y, maxY: LAB_Y + 6.0, minZ: 22.8, maxZ: 25.8 },
    { minX: 12.8, maxX: 16.0, minY: LAB_Y, maxY: LAB_Y + 6.0, minZ: 22.8, maxZ: 25.8 },

    /* ── 3. Server-Room Lab Basement Walls (BASEMENT_Y = -140.0, X ∈ [-7.0, +7.0]) ── */
    { minX: -7.6, maxX: 7.6, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: 4.1, maxZ: 4.7 },
    { minX: -7.5, maxX: -6.85, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: basementEndZ, maxZ: 4.6 },
    { minX: 6.85, maxX: 7.5, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: basementEndZ, maxZ: 4.6 },
    { minX: -7.6, maxX: 7.6, minY: BASEMENT_Y - 0.5, maxY: BASEMENT_Y + 4.8, minZ: tunnelZ - 1.2, maxZ: tunnelZ - 0.35 },
  ]

  // v5: lab colliders are authored in lab units; scale them (all of them start exactly at the lab floor)
  if (lab) {
    for (let i = colliders.length - 1; i >= 0; i--) if (colliders[i].minY === LAB_Y) colliders.splice(i, 1)
    colliders.push(...lab.colliders)
  }
  for (const b of colliders) {
    if (!lab && b.minY === LAB_Y) {
      b.minX *= LAB_SCALE
      b.maxX *= LAB_SCALE
      b.minZ *= LAB_SCALE
      b.maxZ *= LAB_SCALE
      b.maxY = LAB_Y + (b.maxY - LAB_Y) * LAB_SCALE
    }
  }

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

  const mkLabStation = (
    id: StationId,
    ax: number,
    az: number,
    eye: [number, number, number],
    look: [number, number, number],
    autoFocus: boolean,
    radius = 3.4,
  ): StationAnchor => {
    const S = LAB_SCALE
    const e: [number, number, number] = [eye[0] * S, LAB_Y + eye[1] * S, eye[2] * S]
    const l: [number, number, number] = [look[0] * S, LAB_Y + look[1] * S, look[2] * S]
    return {
      id,
      floor: 'main',
      anchor: [ax * S, LAB_Y, az * S],
      eye: e,
      look: l,
      focusPos: l,
      standPose: makePoseFacing(ax * S, LAB_Y, az * S, l[0], l[2], -0.05),
      radius: radius * 1.3,
      autoFocus,
    }
  }

  const stations: StationAnchor[] = [
    /* ── 9 Camera-Framing Info-Panel Stations (exact coordinates from neon-noir-mockup.html) ── */
    mkLabStation('project-screen', 0, -6.5, [0, 5.4, -5.6], [0, 6.9, -13.7], true, 3.5),
    mkLabStation('skills', 0, 2.4, [0, 6.8, 2.2], [0, 4.0, -3.0], true, 3.5),
    mkLabStation('hobbies', -10.5, -6.5, [-10.2, 5.4, -6.5], [-15.1, 5.4, -6.5], true, 3.4),
    mkLabStation('gym', -10.5, 0.6, [-10.2, 5.0, 0.6], [-15.1, 5.0, 0.6], true, 3.4),
    mkLabStation('hiking', -10.0, 6.6, [-9.4, 4.6, 6.6], [-15.1, 4.4, 6.6], true, 3.4),
    mkLabStation('tennis', 11.0, 1.8, [11.6, 4.2, 1.8], [14.3, 3.9, 1.8], true, 3.4),
    mkLabStation('sign-wall', 10.5, -5.0, [10.3, 5.2, -5.0], [15.3, 5.2, -5.0], true, 3.4),
    mkLabStation('bench', 8.6, 18.0, [7.4, 4.8, 18.0], [12.6, 2.6, 18.0], true, 3.5),
    mkLabStation('awards', -9.8, 15.0, [-9.6, 5.4, 16.0], [-15.0, 5.2, 16.0], true, 3.5),

    /* ── Direct Action / Modal / Doorway Stations in the Lab ── */
    mkLabStation('lectern', -5.0, 18.2, [-5.0, 4.8, 17.6], [-5.0, 2.4, 21.0], false, 3.2),
    mkLabStation('resume-chest', -10.8, 23.6, [-10.2, 4.8, 23.6], [-14.2, 3.8, 23.6], false, 3.2),
    mkLabStation('contact-desk', 10.8, 23.6, [10.2, 4.8, 23.6], [14.2, 3.8, 23.6], false, 3.2),
    mkLabStation('trapdoor', 10.4, 7.6, [9.8, 4.8, 7.6], [13.2, 4.2, 7.6], false, 3.3),
    mkLabStation('exit', 0, 23.6, [0, 4.8, 22.0], [0, 4.5, 26.0], false, 2.8),

    /* ── Server-Room Basement Stations (`BASEMENT_Y = -140.0`) ── */
    ...bayPlacements.map((bay): StationAnchor => {
      const ax = bay.side === 'west' ? -1.8 : 1.8
      const az = bay.centerZ + 0.45
      const lx = bay.side === 'west' ? -5.1 : 5.1
      const lz = bay.centerZ
      return {
        id: bay.stationId,
        floor: 'basement',
        anchor: [ax, BASEMENT_Y, az],
        eye: [ax, BASEMENT_Y + PLAYER_EYE_HEIGHT, az],
        look: [lx, BASEMENT_Y + 1.6, lz],
        focusPos: [lx, BASEMENT_Y + 1.6, lz],
        standPose: makePoseFacing(ax, BASEMENT_Y, az, lx, lz, -0.02),
        radius: 3.4,
        autoFocus: false,
      }
    }),
    {
      id: 'tunnel',
      floor: 'basement',
      anchor: [0, BASEMENT_Y, tunnelZ + 2.8],
      eye: [0, BASEMENT_Y + PLAYER_EYE_HEIGHT, tunnelZ + 2.8],
      look: [0, BASEMENT_Y + 1.5, tunnelZ],
      focusPos: [0, BASEMENT_Y + 1.5, tunnelZ],
      standPose: {
        x: 0,
        y: BASEMENT_Y,
        z: tunnelZ + 2.8,
        yaw: 0,
        pitch: -0.03,
      },
      radius: 3.4,
      autoFocus: false,
    },
    {
      id: 'trapdoor',
      floor: 'basement',
      anchor: [0, BASEMENT_Y, 3.0],
      eye: [0, BASEMENT_Y + PLAYER_EYE_HEIGHT, 2.2],
      look: [0, BASEMENT_Y + 1.65, 3.85],
      focusPos: [0, BASEMENT_Y + 1.65, 3.85],
      standPose: makePoseFacing(0, BASEMENT_Y, 3.0, 0, 3.85, -0.02),
      radius: 3.6,
      autoFocus: false,
    },
  ]

  if (lab) {
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i]
      const d = lab.stations[st.id]
      if (!d || st.floor !== 'main' || !d.anchor) continue
      const eye = d.eye ?? ([d.anchor[0], d.anchor[1] + PLAYER_EYE_HEIGHT, d.anchor[2]] as [number, number, number])
      const look = d.look ?? ([d.anchor[0] - Math.sin(d.yaw) * 6, d.anchor[1] + PLAYER_EYE_HEIGHT, d.anchor[2] - Math.cos(d.yaw) * 6] as [number, number, number])
      stations[i] = {
        ...st,
        anchor: d.anchor,
        eye,
        look,
        focusPos: look,
        standPose: { x: d.anchor[0], y: d.anchor[1], z: d.anchor[2], yaw: d.yaw, pitch: -0.05 },
        radius: d.radius,
      }
    }
  }
  const stationMap: Record<string, StationAnchor> = {}
  for (const s of stations) {
    if (!stationMap[s.id]) stationMap[s.id] = s
  }

  const sampleFloorY = (x: number, _z: number, currentY: number): number => {
    if (currentY < -110.0) return BASEMENT_Y
    if (currentY < 0 && x > 300) return L2_Y
    if (currentY < 0) return LAB_Y
    return ROOF_Y
  }

  const S = LAB_SCALE
  return {
    hasLabModel: !!lab,
    labBounds: lab?.bounds
      ? { minX: lab.bounds.minX, maxX: lab.bounds.maxX, minZ: lab.bounds.minZ, maxZ: lab.bounds.maxZ }
      : { minX: -13.6 * S, maxX: 13.6 * S, minZ: -11.5 * S, maxZ: 25.55 * S },
    labEntry: lab?.entry ?? LAB_ENTRY_SPAWN,
    labElevator: lab?.elevator ?? UPSTAIRS_RETURN_POSE,
    labExitDoor: lab?.exitDoor ?? null,
    bayPlacements,
    tunnelProject,
    basementEndZ,
    tunnelZ,
    colliders,
    stations,
    stationMap,
    sampleFloorY,
  }
}

/** Exported per-StationId `anchor`, `eye`, and `look` table (DESIGN.md v3.2). */
export function getStationAnchors(
  portfolioContent: PortfolioContent = defaultContent,
): Record<string, Pick<StationAnchor, 'id' | 'floor' | 'anchor' | 'eye' | 'look' | 'autoFocus'>> {
  const layout = computeWorldLayout(portfolioContent)
  const out: Record<
    string,
    Pick<StationAnchor, 'id' | 'floor' | 'anchor' | 'eye' | 'look' | 'autoFocus'>
  > = {}
  for (const st of layout.stations) {
    if (out[st.id]) continue
    out[st.id] = {
      id: st.id,
      floor: st.floor,
      anchor: st.anchor,
      eye: st.eye,
      look: st.look,
      autoFocus: st.autoFocus,
    }
  }
  return out
}

export const STATION_ANCHORS = getStationAnchors(defaultContent)

export function resolvePlayerHorizontal(
  layout: WorldLayout,
  prevX: number,
  prevZ: number,
  nextX: number,
  nextZ: number,
  playerY: number,
): [number, number] {
  const inLab = playerY < 0 && playerY >= -110.0
  const radius = inLab && !layout.hasLabModel ? 0.55 : PLAYER_RADIUS
  const height = inLab && !layout.hasLabModel ? 4.2 : PLAYER_HEIGHT
  const minY = playerY + 0.15
  const maxY = playerY + height

  const collides = (cx: number, cz: number): boolean => {
    if (playerY >= 0) {
      // Rooftop Forecourt bounds (doorway X ∈ [-2.05, +2.05] lets player walk up to Z = 2.6!)
      if (cx < -11.4 || cx > 11.4 || cz > 11.75) return true
      if (cz < 2.55) return true
    } else if (inLab && cx > 300) {
      // L2 observation deck (registry in l2.ts: procedural or observatory.glb)
      const b = L2.bounds
      if (cx < b.minX || cx > b.maxX || cz < b.minZ || cz > b.maxZ) return true
    } else if (inLab) {
      // Grand Two-Hall Starship Lab bounds (X ∈ [-13.6, +13.6], Z ∈ [-11.5, +25.5])
      const lb = layout.labBounds
      if (cx < lb.minX || cx > lb.maxX || cz < lb.minZ || cz > lb.maxZ) return true
    } else {
      // Server-Room Basement bounds
      if (cx < -6.85 || cx > 6.85 || cz < layout.basementEndZ + 0.4 || cz > 4.05) return true
    }

    // rooftop: lab_exterior.glb's COL_* boxes replace the legacy rooftop boxes once it has loaded (src/world/labExterior.ts)
    const boxes =
      playerY >= 0 && labExterior.colliders.length ? labExterior.colliders : inLab && cx > 300 ? L2.colliders : layout.colliders
    for (const box of boxes) {
      if (maxY <= box.minY || minY >= box.maxY) continue
      const closestX = Math.max(box.minX, Math.min(cx, box.maxX))
      const closestZ = Math.max(box.minZ, Math.min(cz, box.maxZ))
      const dx = cx - closestX
      const dz = cz - closestZ
      if (dx * dx + dz * dz < radius * radius) {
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
    return layout.labEntry
  }
  if (target === '05') {
    return layout.stationMap.tunnel?.standPose ?? null
  }
  if (target === 'trapdoor') {
    return currentFloor === 'basement' ? layout.labElevator : BASEMENT_LANDING_POSE
  }
  if (target === 'exit' || target === ('rooftop' as string)) {
    return ROOFTOP_RETURN_POSE
  }
  if (target === ('lab' as string) || target === ('main' as string)) {
    return layout.labEntry
  }

  const byStation = layout.stationMap[target]
  if (byStation) return byStation.standPose

  const byChapter = layout.bayPlacements.find((b) => b.project.chapter === target)
  if (byChapter) {
    const anchor = layout.stationMap[byChapter.stationId]
    if (anchor) return anchor.standPose
  }

  const bySlug = layout.bayPlacements.find((b) => b.project.id === target)
  if (bySlug) {
    const anchor = layout.stationMap[bySlug.stationId]
    if (anchor) return anchor.standPose
  }

  return null
}
