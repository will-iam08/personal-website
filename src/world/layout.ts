import type { ChapterId, Floor, PortfolioContent, Project, StationId } from '@/types/portfolio'
import {
  isSolidColliderVoxel,
  VOXEL,
  VoxelGrid,
  type FoliageSpritePlacement,
  type TorchLightSource,
} from './voxelMesher'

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

export interface TorchPropPlacement {
  x: number
  y: number
  z: number
  wallNormal?: [number, number, number] // omit for standing/lantern
  kind: 'torch' | 'lantern'
}

export interface WorldLayout {
  grid: VoxelGrid
  foliage: FoliageSpritePlacement[]
  torches: TorchPropPlacement[]
  bayPlacements: BayPlacement[]
  tunnelProject: Project | undefined
  basementEndZ: number
  tunnelZ: number
  propColliders: AABB[]
  stations: StationAnchor[]
  sampleFloorY: (x: number, z: number, currentY: number) => number
}

export const PLAYER_RADIUS = 0.34
export const PLAYER_HEIGHT = 1.72
export const PLAYER_EYE_HEIGHT = 1.6

/** v2: Player spawns outdoors in daylight on the garden path facing the cabin front door! */
export const OUTDOOR_SPAWN: PlayerPose = {
  x: 0,
  y: 0,
  z: 13.8,
  yaw: 0,
  pitch: 0.04,
}

export const BASEMENT_Y = -6.0
export const STAIR_START_Z = -5.0
export const STAIR_END_Z = -14.6
export const STAIR_STEPS = 16

export const BASEMENT_LANDING_POSE: PlayerPose = {
  x: 0,
  y: BASEMENT_Y,
  z: -15.4,
  yaw: 0,
  pitch: 0,
}

export const UPSTAIRS_RETURN_POSE: PlayerPose = {
  x: 0,
  y: 0,
  z: -3.2,
  yaw: Math.PI,
  pitch: 0,
}

export function getFloorForY(y: number): Floor {
  return y < -2.6 ? 'basement' : 'main'
}

function placeOakTree(grid: VoxelGrid, tx: number, tz: number, trunkH: number): void {
  for (let y = 0; y < trunkH; y++) {
    grid.set(tx, y, tz, VOXEL.OAK_LOG)
  }
  // Classic 2 lower 5x5 leaf layers + 2 upper 3x3 layers
  const leafBase = trunkH - 2
  for (let dy = 0; dy <= 1; dy++) {
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) === 2 && Math.abs(dz) === 2 && dy === 1) continue
        if (dx === 0 && dz === 0 && dy < 2) continue
        if (grid.get(tx + dx, leafBase + dy, tz + dz) === VOXEL.AIR) {
          grid.set(tx + dx, leafBase + dy, tz + dz, VOXEL.OAK_LEAVES)
        }
      }
    }
  }
  for (let dy = 2; dy <= 3; dy++) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dy === 3 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue
        if (dx === 0 && dz === 0 && dy === 2) {
          grid.set(tx, leafBase + dy, tz, VOXEL.OAK_LOG)
          continue
        }
        grid.set(tx + dx, leafBase + dy, tz + dz, VOXEL.OAK_LEAVES)
      }
    }
  }
}

export function computeWorldLayout(content: PortfolioContent): WorldLayout {
  const bayProjects = content.projects.filter(
    (p) => p.chapter !== '00' && p.status !== 'under-excavation',
  )
  const tunnelProject = content.projects.find(
    (p) => p.status === 'under-excavation' || p.chapter === '05',
  )

  const rowCount = Math.max(2, Math.ceil(bayProjects.length / 2))
  const firstRowZ = -18.5
  const rowSpacing = 6.0

  const bayPlacements: BayPlacement[] = bayProjects.map((project, index) => {
    const side: 'west' | 'east' = index % 2 === 0 ? 'west' : 'east'
    const rowIndex = Math.floor(index / 2)
    const centerZ = firstRowZ - rowIndex * rowSpacing
    const centerX = side === 'west' ? -5.85 : 5.85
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

  const tunnelZ = firstRowZ - (rowCount - 1) * rowSpacing - 5.5
  const basementEndVz = Math.floor(tunnelZ) - 5

  // Build 3D Voxel Grid: X ∈ [-25, 25], Y ∈ [-9, 13], Z ∈ [basementEndVz - 2, 25]
  const grid = new VoxelGrid(-25, 25, -9, 13, Math.min(-36, basementEndVz - 2), 25)
  const torches: TorchPropPlacement[] = []
  const lightSources: TorchLightSource[] = []

  const addTorch = (
    x: number,
    y: number,
    z: number,
    kind: 'torch' | 'lantern',
    wallNormal?: [number, number, number],
  ) => {
    torches.push({ x, y, z, kind, wallNormal })
    lightSources.push({ x, y, z, level: 15 })
  }

  /* ── 1. 48x48 Grassy Island with Tapered Dirt/Stone Underside ── */
  for (let z = -24; z <= 23; z++) {
    for (let x = -24; x <= 23; x++) {
      const rx = (x + 0.5) / 24.2
      const rz = (z + 0.5) / 24.2
      const dist = Math.hypot(rx, rz)
      if (dist > 1.06) continue

      grid.set(x, -1, z, VOXEL.GRASS)
      const depth = dist < 0.72 ? 5 : dist < 0.9 ? 4 : 2
      for (let d = 2; d <= depth; d++) {
        grid.set(x, -d, z, d <= 3 ? VOXEL.DIRT : VOXEL.COBBLESTONE)
      }
    }
  }

  // Garden Path (Cobblestone & Gravel) from Spawn (z = 15) to Cabin Front Door (z = 6)
  for (let z = 6; z <= 16; z++) {
    for (let x = -1; x <= 0; x++) {
      grid.set(x, -1, z, (x + z) % 3 === 0 ? VOXEL.COBBLESTONE : VOXEL.GRAVEL)
    }
  }
  // Natural Dirt & Gravel Yard Patches
  const patches: Array<[number, number, typeof VOXEL.GRAVEL | typeof VOXEL.DIRT]> = [
    [-2, 9, VOXEL.GRAVEL],
    [1, 11, VOXEL.GRAVEL],
    [-4, 12, VOXEL.DIRT],
    [-5, 11, VOXEL.DIRT],
    [4, 14, VOXEL.GRAVEL],
    [5, 14, VOXEL.DIRT],
    [-8, 6, VOXEL.GRAVEL],
  ]
  for (const [px, pz, mat] of patches) {
    grid.set(px, -1, pz, mat)
  }

  // Small Clear Pond on East Lawn (X ∈ [8, 13], Z ∈ [8, 12])
  for (let z = 7; z <= 13; z++) {
    for (let x = 7; x <= 14; x++) {
      const dx = (x - 10.5) / 3.4
      const dz = (z - 10.0) / 2.8
      const d = Math.hypot(dx, dz)
      if (d <= 0.85) {
        grid.set(x, -1, z, VOXEL.WATER)
        grid.set(x, -2, z, VOXEL.SAND)
      } else if (d <= 1.12) {
        grid.set(x, -1, z, VOXEL.SAND)
      }
    }
  }

  // 5 Classic Outdoor Oak Trees
  placeOakTree(grid, -12, 10, 5)
  placeOakTree(grid, 15, 3, 5)
  placeOakTree(grid, -13, -5, 4)
  placeOakTree(grid, 13, -9, 5)
  placeOakTree(grid, -9, -15, 5)

  /* ── 2. Cabin Exterior & Warm Bright Plank Interior (vx ∈ [-7, +6], vz ∈ [-5, +5]) ── */
  // Interior Oak Plank Floor (vx: -6..+5, vz: -5..+5)
  grid.fillBox(-6, -1, -5, 5, -1, 5, VOXEL.OAK_PLANKS)

  // Perimeter Cobblestone/Deepslate Foundation (vy = 0) + Oak Plank Walls (vy = 1..3)
  for (let x = -7; x <= 6; x++) {
    for (const z of [-5, 5]) {
      grid.set(x, 0, z, (x + z) % 2 === 0 ? VOXEL.COBBLESTONE : VOXEL.DEEPSLATE_BRICKS)
      for (let y = 1; y <= 3; y++) {
        grid.set(x, y, z, VOXEL.OAK_PLANKS)
      }
    }
  }
  for (let z = -5; z <= 5; z++) {
    for (const x of [-7, 6]) {
      grid.set(x, 0, z, (x + z) % 2 === 0 ? VOXEL.COBBLESTONE : VOXEL.DEEPSLATE_BRICKS)
      for (let y = 1; y <= 3; y++) {
        grid.set(x, y, z, VOXEL.OAK_PLANKS)
      }
    }
  }

  // Dark Oak Log Corner & Door-Frame Pillars (vy = 0..3)
  const logPillars: Array<[number, number]> = [
    [-7, -5],
    [6, -5],
    [-7, 5],
    [6, 5],
    [-2, 5],
    [1, 5],
    [-3, -5],
    [2, -5],
  ]
  for (const [lx, lz] of logPillars) {
    for (let y = 0; y <= 3; y++) {
      grid.set(lx, y, lz, VOXEL.DARK_OAK_LOG)
    }
  }

  // Framed Glass-Pane Windows (vy = 1..2)
  for (const wx of [-5, -4, 3, 4]) {
    grid.set(wx, 1, 5, VOXEL.GLASS)
    grid.set(wx, 2, 5, VOXEL.GLASS)
  }
  for (const wz of [-3, -2]) {
    grid.set(-7, 1, wz, VOXEL.GLASS)
    grid.set(-7, 2, wz, VOXEL.GLASS)
  }
  for (const wz of [-3, -2, 1, 2]) {
    grid.set(6, 1, wz, VOXEL.GLASS)
    grid.set(6, 2, wz, VOXEL.GLASS)
  }

  // Front Double Doorway Opening on South Wall (vx = -1..0, vy = 0..2, vz = 5)
  grid.fillBox(-1, 0, 5, 0, 2, 5, VOXEL.AIR)
  // Front Cobblestone Porch Apron
  grid.fillBox(-2, -1, 6, 1, -1, 6, VOXEL.COBBLESTONE)

  // Gabled Stair-Block Roof (Spruce Tiers + Oak Gable Triangles, overhanging eaves vz = -6..+6)
  for (let tier = 0; tier <= 4; tier++) {
    const y = 4 + tier
    const leftX = -8 + tier * 2
    const rightX = 7 - tier * 2
    for (let z = -6; z <= 6; z++) {
      if (tier === 4) {
        // Ridge cap along center
        grid.fillBox(-1, y, z, 0, y, z, VOXEL.DARK_OAK_LOG)
      } else {
        grid.set(leftX, y, z, VOXEL.SPRUCE_PLANKS)
        grid.set(leftX + 1, y, z, VOXEL.SPRUCE_PLANKS)
        grid.set(rightX, y, z, VOXEL.SPRUCE_PLANKS)
        grid.set(rightX - 1, y, z, VOXEL.SPRUCE_PLANKS)
      }
    }
    // Fill South & North Gable End Walls under the roof pitch
    if (tier < 4) {
      for (let gx = leftX + 2; gx <= rightX - 2; gx++) {
        grid.set(gx, y, 5, VOXEL.OAK_PLANKS)
        grid.set(gx, y, -5, VOXEL.OAK_PLANKS)
      }
    }
  }

  // Interior Voxel Bookshelves (flanking Resume Chest on West-North & North corners)
  grid.fillBox(-6, 0, -4, -5, 1, -4, VOXEL.BOOKSHELF)
  grid.fillBox(-6, 0, -1, -6, 1, -1, VOXEL.BOOKSHELF)
  grid.fillBox(4, 0, -4, 5, 1, -4, VOXEL.BOOKSHELF)

  // Interior Crafting-Table Contact Desk Voxel Block (East side: vx = 4, vy = 0, vz = -2)
  grid.set(4, 0, -2, VOXEL.CRAFTING_TABLE)
  grid.set(5, 0, -2, VOXEL.OAK_PLANKS)

  /* ── 3. North Cellar Stairwell Annex & Underground Stone-Brick Redstone Basement ── */
  const cellarFloorVy = -7 // Top surface Y = -6.0
  const cellarCeilVy = -2 // Bottom face Y = -2.0 (keeps vy = -1 grass island above 100% intact!)

  // Surface Cobblestone Cellar Dormer enclosing full stair run (vx: -3..+2, vz: -13..-6, vy: 0..3)
  grid.fillBox(-3, 0, -13, 2, 2, -6, VOXEL.COBBLESTONE)
  grid.fillBox(-3, 3, -13, 2, 3, -6, VOXEL.SPRUCE_PLANKS)
  // Solid back wall on cellar dormer at vz = -13 (vy = -2..2) so zero sky/grass leaks into stairs
  grid.fillBox(-3, -2, -13, 2, 2, -13, VOXEL.COBBLESTONE)

  // Underground Basement Shell (vx: -7..+6, vy: -7..-2, vz: basementEndVz..-13)
  grid.fillBox(-7, cellarFloorVy, basementEndVz, 6, cellarCeilVy, -13, VOXEL.STONE_BRICKS)
  // Carve Basement Interior Corridor & Alcoves (vx: -6..+5, vy: -6..-3, vz: Math.ceil(tunnelZ)..-14)
  grid.fillBox(-6, -6, Math.ceil(tunnelZ), 5, -3, -14, VOXEL.AIR)

  // Mossy brick accents & bay divider pillars along Basement walls
  for (let z = -15; z >= Math.ceil(tunnelZ) + 1; z--) {
    if (z % 5 === 0) {
      grid.set(-7, -5, z, VOXEL.MOSSY_BRICKS)
      grid.set(6, -5, z, VOXEL.MOSSY_BRICKS)
    }
    if ((z + 15) % 6 === 0) {
      grid.fillBox(-6, -6, z, -6, -3, z, VOXEL.DARK_OAK_LOG)
      grid.fillBox(5, -6, z, 5, -3, z, VOXEL.DARK_OAK_LOG)
    }
  }

  // Vault 05 Excavation Minecart Shaft at North End (vx: -2..+1, vy: -6..-4, vz: basementEndVz+1..Math.ceil(tunnelZ))
  grid.fillBox(-2, -6, basementEndVz + 1, 1, -4, Math.ceil(tunnelZ), VOXEL.AIR)
  // Redstone Ore veins exposed in Vault 05 rock face
  for (const [ox, oy] of [
    [-2, -5],
    [-1, -6],
    [0, -4],
    [1, -5],
  ]) {
    grid.set(ox, oy, basementEndVz, VOXEL.REDSTONE_ORE)
  }

  // Replace grass/dirt around stairwell shaft with solid Stone Bricks before carving steps
  grid.fillBox(-3, -7, -14, 2, -1, -6, VOXEL.STONE_BRICKS)
  // Carve North Cabin Stairwell Portal & Descending Staircase (vx: -2..+1 -> X ∈ [-2, +2])
  grid.fillBox(-2, 0, -5, 1, 2, -5, VOXEL.AIR)
  for (let i = 0; i < STAIR_STEPS; i++) {
    const zCenter = STAIR_START_Z - (i + 0.5) * ((STAIR_START_Z - STAIR_END_Z) / STAIR_STEPS)
    const vz = Math.floor(zCenter)
    const stepTopY = -((i + 1) / STAIR_STEPS) * Math.abs(BASEMENT_Y)
    const floorVy = Math.floor(stepTopY) - 1
    // Solid stone-brick foundation under steps + 4-block vaulted headroom above
    for (let x = -2; x <= 1; x++) {
      grid.set(x, floorVy, vz, VOXEL.STONE_BRICKS)
      for (let clearY = floorVy + 1; clearY <= floorVy + 4; clearY++) {
        if (clearY <= 2) grid.set(x, clearY, vz, VOXEL.AIR)
      }
    }
    // Side walls around stairwell underground
    for (let wy = floorVy; wy <= Math.min(2, floorVy + 4); wy++) {
      if (grid.get(-3, wy, vz) === VOXEL.AIR) grid.set(-3, wy, vz, VOXEL.STONE_BRICKS)
      if (grid.get(2, wy, vz) === VOXEL.AIR) grid.set(2, wy, vz, VOXEL.STONE_BRICKS)
    }
  }
  // Ensure clean open passage from bottom of stairs (vz = -15..-13) into basement landing
  grid.fillBox(-2, -6, -15, 1, -3, -13, VOXEL.AIR)

  /* ── 4. Warm Torches & Lanterns (Exterior, Cabin Interior, Stairwell, Basement) ── */
  // Cabin Front Door Lantern & Flanking Exterior Wall Torches
  addTorch(0, 3.2, 6.35, 'lantern')
  addTorch(-2.5, 1.7, 6.15, 'torch', [0, 0, 1])
  addTorch(2.5, 1.7, 6.15, 'torch', [0, 0, 1])

  // Cabin Interior Warm Wall Torches & Overhead Lantern
  addTorch(0, 4.4, 0.5, 'lantern')
  addTorch(-5.85, 2.2, 0.2, 'torch', [1, 0, 0])
  addTorch(-5.85, 2.2, 3.6, 'torch', [1, 0, 0])
  addTorch(5.85, 2.2, -0.5, 'torch', [-1, 0, 0])
  addTorch(5.85, 2.2, 3.4, 'torch', [-1, 0, 0])
  addTorch(-2.4, 2.2, -3.85, 'torch', [0, 0, 1])
  addTorch(2.4, 2.2, -3.85, 'torch', [0, 0, 1])

  // Stairwell Sconce Torches
  addTorch(-1.85, -0.4, -7.5, 'torch', [1, 0, 0])
  addTorch(1.85, -2.2, -10.5, 'torch', [-1, 0, 0])
  addTorch(-1.85, -3.8, -13.2, 'torch', [1, 0, 0])

  // Basement Corridor Torches & Bay Ambient Light Seeds
  addTorch(-2.6, BASEMENT_Y + 2.4, -14.2, 'torch', [0, 0, -1])
  addTorch(2.6, BASEMENT_Y + 2.4, -14.2, 'torch', [0, 0, -1])
  for (let r = 0; r < rowCount; r++) {
    const rz = firstRowZ - r * rowSpacing
    addTorch(-5.8, BASEMENT_Y + 2.5, rz - 2.2, 'torch', [1, 0, 0])
    addTorch(5.8, BASEMENT_Y + 2.5, rz - 2.2, 'torch', [-1, 0, 0])
    lightSources.push({ x: 0, y: BASEMENT_Y + 2.8, z: rz, level: 13 })
  }
  addTorch(-2.2, BASEMENT_Y + 2.1, tunnelZ + 0.6, 'torch', [0, 0, 1])
  addTorch(2.2, BASEMENT_Y + 2.1, tunnelZ + 0.6, 'torch', [0, 0, 1])
  lightSources.push({ x: 0, y: BASEMENT_Y + 1.5, z: tunnelZ - 1.5, level: 11 })

  // Compute full 3D skylight + warm torchlight across the voxel grid
  grid.computeLighting(lightSources)

  /* ── 5. Crossed-Quad Tall Grass & Wildflowers Across Sunny Lawn ── */
  const foliage: FoliageSpritePlacement[] = []
  let fSeed = 777
  const nextRand = () => {
    fSeed = (fSeed * 1664525 + 1013904223) >>> 0
    return fSeed / 4294967296
  }
  for (let i = 0; i < 95; i++) {
    const fx = Math.floor(nextRand() * 40) - 20
    const fz = Math.floor(nextRand() * 40) - 20
    // Keep cabin footprint, cellar, and front path clear
    if (fx >= -8 && fx <= 7 && fz >= -11 && fz <= 7) continue
    if (fx >= -2 && fx <= 1 && fz >= 6 && fz <= 17) continue
    if (grid.get(fx, -1, fz) !== VOXEL.GRASS) continue
    if (grid.get(fx, 0, fz) !== VOXEL.AIR) continue
    const r = nextRand()
    const kind: 0 | 1 | 2 | 3 = r < 0.58 ? 0 : r < 0.76 ? 1 : r < 0.9 ? 2 : 3
    foliage.push({ x: fx + 0.5, y: 0, z: fz + 0.5, kind })
  }

  /* ── 6. Non-Block Prop Colliders (Lectern, Chest, Barricade, Island Safety Rim) ── */
  const propColliders: AABB[] = [
    // Lectern stand at cabin center (0, 0, 0.5)
    { minX: -0.45, maxX: 0.45, minY: 0, maxY: 1.35, minZ: 0.05, maxZ: 0.95 },
    // Resume Chest at (-4.3, 0, -2.5)
    { minX: -4.85, maxX: -3.75, minY: 0, maxY: 1.1, minZ: -2.95, maxZ: -2.05 },
    // Vault 05 Barricade (keeps player right in front of minecart tunnel)
    { minX: -3.0, maxX: 3.0, minY: BASEMENT_Y, maxY: BASEMENT_Y + 3.0, minZ: tunnelZ - 0.9, maxZ: tunnelZ - 0.2 },
  ]

  const stations: StationAnchor[] = [
    {
      id: 'lectern',
      floor: 'main',
      focusPos: [0, 1.05, 0.5],
      standPose: { x: 0, y: 0, z: 2.3, yaw: 0, pitch: -0.12 },
      maxDistance: 4.5,
    },
    {
      id: 'resume-chest',
      floor: 'main',
      focusPos: [-4.3, 0.85, -2.5],
      standPose: { x: -2.8, y: 0, z: -1.6, yaw: 0.98, pitch: -0.12 },
      maxDistance: 4.5,
    },
    {
      id: 'sign-wall',
      floor: 'main',
      focusPos: [-5.85, 1.5, 1.8],
      standPose: { x: -3.8, y: 0, z: 1.8, yaw: Math.PI / 2, pitch: 0 },
      maxDistance: 4.6,
    },
    {
      id: 'contact-desk',
      floor: 'main',
      focusPos: [4.5, 1.0, -1.5],
      standPose: { x: 2.8, y: 0, z: -1.5, yaw: -Math.PI / 2, pitch: -0.1 },
      maxDistance: 4.5,
    },
    {
      id: 'trapdoor',
      floor: 'main',
      focusPos: [0, 1.1, -4.5],
      standPose: BASEMENT_LANDING_POSE,
      maxDistance: 4.6,
    },
    ...bayPlacements.map(
      (bay): StationAnchor => ({
        id: bay.stationId,
        floor: 'basement',
        focusPos: [bay.centerX, BASEMENT_Y + 1.65, bay.centerZ],
        standPose: {
          x: bay.side === 'west' ? -2.6 : 2.6,
          y: BASEMENT_Y,
          z: bay.centerZ,
          yaw: bay.side === 'west' ? Math.PI / 2 : -Math.PI / 2,
          pitch: 0,
        },
        maxDistance: 5.2,
      }),
    ),
    {
      id: 'tunnel',
      floor: 'basement',
      focusPos: [0, BASEMENT_Y + 1.35, tunnelZ - 0.25],
      standPose: { x: 0, y: BASEMENT_Y, z: tunnelZ + 2.2, yaw: 0, pitch: -0.04 },
      maxDistance: 5.0,
    },
  ]

  const sampleFloorY = (x: number, z: number, currentY: number): number => {
    // Stairwell zone (X ∈ [-2.05, +2.05], Z ∈ [-14.6, -5.0]) when descending/ascending
    if (z < STAIR_START_Z && z > STAIR_END_Z && Math.abs(x) <= 2.05 && currentY < 0.8) {
      // Only treat as stairwell if player entered from cabin/basement (not walking on cellar roof!)
      const tNorm = Math.min(1, Math.max(0, (STAIR_START_Z - z) / (STAIR_START_Z - STAIR_END_Z)))
      const stepped = Math.floor(tNorm * STAIR_STEPS) / STAIR_STEPS
      return (stepped * 0.3 + tNorm * 0.7) * BASEMENT_Y
    }
    if (currentY < -2.6) {
      return BASEMENT_Y
    }
    // Slight dip in pond
    const vx = Math.floor(x)
    const vz = Math.floor(z)
    if (grid.get(vx, -1, vz) === VOXEL.WATER) {
      return -0.35
    }
    return 0
  }

  return {
    grid,
    foliage,
    torches,
    bayPlacements,
    tunnelProject,
    basementEndZ: basementEndVz,
    tunnelZ,
    propColliders,
    stations,
    sampleFloorY,
  }
}

/** True if `(x, z)` with player cylinder at `y` collides with voxel blocks or prop colliders. */
export function resolvePlayerHorizontal(
  layout: WorldLayout,
  startX: number,
  startZ: number,
  targetX: number,
  targetZ: number,
  y: number,
): [number, number] {
  let nx = targetX
  let nz = targetZ

  // Keep player safely on the 48x48 island rim when outdoors
  if (y > -1.5) {
    const rad = Math.hypot(nx / 22.2, nz / 22.2)
    if (rad > 1) {
      nx /= rad
      nz /= rad
    }
  }

  const boxes: AABB[] = [...layout.propColliders]

  // Gather nearby solid voxel cells overlapping the player's vertical body span
  const yLow = Math.floor(y + 0.42)
  const yHigh = Math.floor(y + PLAYER_HEIGHT - 0.05)
  const bxMin = Math.floor(nx - 1.2)
  const bxMax = Math.ceil(nx + 1.2)
  const bzMin = Math.floor(nz - 1.2)
  const bzMax = Math.ceil(nz + 1.2)

  for (let by = yLow; by <= yHigh; by++) {
    for (let bz = bzMin; bz <= bzMax; bz++) {
      for (let bx = bxMin; bx <= bxMax; bx++) {
        // In stairwell, ignore stair tread blocks below shoulder height
        if (
          bx >= -2 &&
          bx <= 1 &&
          bz < STAIR_START_Z &&
          bz >= Math.floor(STAIR_END_Z) &&
          by < y + 0.55
        ) {
          continue
        }
        const vid = layout.grid.get(bx, by, bz)
        if (isSolidColliderVoxel(vid)) {
          boxes.push({
            minX: bx,
            maxX: bx + 1,
            minY: by,
            maxY: by + 1,
            minZ: bz,
            maxZ: bz + 1,
          })
        }
      }
    }
  }

  void startX
  void startZ

  for (let pass = 0; pass < 2; pass++) {
    for (const box of boxes) {
      if (y + PLAYER_HEIGHT <= box.minY + 0.05 || y + 0.38 >= box.maxY) continue
      const cx = Math.max(box.minX, Math.min(nx, box.maxX))
      const cz = Math.max(box.minZ, Math.min(nz, box.maxZ))
      const dx = nx - cx
      const dz = nz - cz
      const distSq = dx * dx + dz * dz
      if (distSq < PLAYER_RADIUS * PLAYER_RADIUS) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq)
          const push = PLAYER_RADIUS - dist
          nx += (dx / dist) * push
          nz += (dz / dist) * push
        } else {
          const pL = Math.abs(nx - box.minX)
          const pR = Math.abs(box.maxX - nx)
          const pB = Math.abs(nz - box.minZ)
          const pF = Math.abs(box.maxZ - nz)
          const m = Math.min(pL, pR, pB, pF)
          if (m === pL) nx = box.minX - PLAYER_RADIUS
          else if (m === pR) nx = box.maxX + PLAYER_RADIUS
          else if (m === pB) nz = box.minZ - PLAYER_RADIUS
          else nz = box.maxZ + PLAYER_RADIUS
        }
      }
    }
  }

  return [nx, nz]
}

export function resolveTeleportPose(
  layout: WorldLayout,
  target: StationId | ChapterId,
  currentFloor: Floor,
): PlayerPose | null {
  if (target === '00') return OUTDOOR_SPAWN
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
