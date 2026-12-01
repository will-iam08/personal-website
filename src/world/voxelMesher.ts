import * as THREE from 'three'
import { ATLAS_COLS, ATLAS_ROWS, TILE, type TileIndex } from './textures'

export const VOXEL = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  GRAVEL: 3,
  SAND: 4,
  COBBLESTONE: 5,
  STONE_BRICKS: 6,
  MOSSY_BRICKS: 7,
  OAK_PLANKS: 8,
  SPRUCE_PLANKS: 9,
  DARK_OAK_LOG: 10,
  OAK_LOG: 11,
  BOOKSHELF: 12,
  CRAFTING_TABLE: 13,
  DEEPSLATE_BRICKS: 14,
  REDSTONE_ORE: 15,
  OAK_LEAVES: 16,
  GLASS: 17,
  WATER: 18,
} as const

export type VoxelId = (typeof VOXEL)[keyof typeof VOXEL]

interface BlockFaceTiles {
  top: TileIndex
  bottom: TileIndex
  side: TileIndex
}

const BLOCK_TILES: Record<Exclude<VoxelId, 0>, BlockFaceTiles> = {
  [VOXEL.GRASS]: { top: TILE.GRASS_TOP, bottom: TILE.DIRT, side: TILE.GRASS_SIDE },
  [VOXEL.DIRT]: { top: TILE.DIRT, bottom: TILE.DIRT, side: TILE.DIRT },
  [VOXEL.GRAVEL]: { top: TILE.GRAVEL, bottom: TILE.GRAVEL, side: TILE.GRAVEL },
  [VOXEL.SAND]: { top: TILE.SAND, bottom: TILE.SAND, side: TILE.SAND },
  [VOXEL.COBBLESTONE]: { top: TILE.COBBLESTONE, bottom: TILE.COBBLESTONE, side: TILE.COBBLESTONE },
  [VOXEL.STONE_BRICKS]: { top: TILE.STONE_BRICKS, bottom: TILE.STONE_BRICKS, side: TILE.STONE_BRICKS },
  [VOXEL.MOSSY_BRICKS]: { top: TILE.MOSSY_BRICKS, bottom: TILE.MOSSY_BRICKS, side: TILE.MOSSY_BRICKS },
  [VOXEL.OAK_PLANKS]: { top: TILE.OAK_PLANKS, bottom: TILE.OAK_PLANKS, side: TILE.OAK_PLANKS },
  [VOXEL.SPRUCE_PLANKS]: { top: TILE.SPRUCE_PLANKS, bottom: TILE.SPRUCE_PLANKS, side: TILE.SPRUCE_PLANKS },
  [VOXEL.DARK_OAK_LOG]: { top: TILE.LOG_TOP, bottom: TILE.LOG_TOP, side: TILE.DARK_OAK_LOG },
  [VOXEL.OAK_LOG]: { top: TILE.LOG_TOP, bottom: TILE.LOG_TOP, side: TILE.OAK_LOG },
  [VOXEL.BOOKSHELF]: { top: TILE.OAK_PLANKS, bottom: TILE.OAK_PLANKS, side: TILE.BOOKSHELF },
  [VOXEL.CRAFTING_TABLE]: { top: TILE.CRAFTING_TOP, bottom: TILE.OAK_PLANKS, side: TILE.CRAFTING_SIDE },
  [VOXEL.DEEPSLATE_BRICKS]: { top: TILE.DEEPSLATE_BRICKS, bottom: TILE.DEEPSLATE_BRICKS, side: TILE.DEEPSLATE_BRICKS },
  [VOXEL.REDSTONE_ORE]: { top: TILE.REDSTONE_ORE, bottom: TILE.REDSTONE_ORE, side: TILE.REDSTONE_ORE },
  [VOXEL.OAK_LEAVES]: { top: TILE.OAK_LEAVES, bottom: TILE.OAK_LEAVES, side: TILE.OAK_LEAVES },
  [VOXEL.GLASS]: { top: TILE.GLASS_PANE, bottom: TILE.GLASS_PANE, side: TILE.GLASS_PANE },
  [VOXEL.WATER]: { top: TILE.WATER, bottom: TILE.WATER, side: TILE.WATER },
}

export function isOpaqueVoxel(id: number): boolean {
  return id > 0 && id < VOXEL.OAK_LEAVES
}

export function isSolidColliderVoxel(id: number): boolean {
  return id > 0 && id !== VOXEL.WATER
}

export interface TorchLightSource {
  x: number
  y: number
  z: number
  level?: number
}

export interface FoliageSpritePlacement {
  x: number
  y: number
  z: number
  kind: 0 | 1 | 2 | 3 // 0: tall grass, 1: dandelion, 2: poppy, 3: cornflower
}

export class VoxelGrid {
  readonly minX: number
  readonly maxX: number
  readonly minY: number
  readonly maxY: number
  readonly minZ: number
  readonly maxZ: number
  readonly sizeX: number
  readonly sizeY: number
  readonly sizeZ: number
  readonly data: Uint8Array
  readonly skyLight: Uint8Array
  readonly blockLight: Uint8Array

  constructor(minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number) {
    this.minX = minX
    this.maxX = maxX
    this.minY = minY
    this.maxY = maxY
    this.minZ = minZ
    this.maxZ = maxZ
    this.sizeX = maxX - minX + 1
    this.sizeY = maxY - minY + 1
    this.sizeZ = maxZ - minZ + 1
    const total = this.sizeX * this.sizeY * this.sizeZ
    this.data = new Uint8Array(total)
    this.skyLight = new Uint8Array(total)
    this.blockLight = new Uint8Array(total)
  }

  inBounds(x: number, y: number, z: number): boolean {
    return (
      x >= this.minX &&
      x <= this.maxX &&
      y >= this.minY &&
      y <= this.maxY &&
      z >= this.minZ &&
      z <= this.maxZ
    )
  }

  idx(x: number, y: number, z: number): number {
    return ((y - this.minY) * this.sizeZ + (z - this.minZ)) * this.sizeX + (x - this.minX)
  }

  get(x: number, y: number, z: number): VoxelId {
    if (!this.inBounds(x, y, z)) return VOXEL.AIR
    return this.data[this.idx(x, y, z)] as VoxelId
  }

  set(x: number, y: number, z: number, id: VoxelId): void {
    if (!this.inBounds(x, y, z)) return
    this.data[this.idx(x, y, z)] = id
  }

  fillBox(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    id: VoxelId,
  ): void {
    const lx0 = Math.max(this.minX, Math.min(x0, x1))
    const lx1 = Math.min(this.maxX, Math.max(x0, x1))
    const ly0 = Math.max(this.minY, Math.min(y0, y1))
    const ly1 = Math.min(this.maxY, Math.max(y0, y1))
    const lz0 = Math.max(this.minZ, Math.min(z0, z1))
    const lz1 = Math.min(this.maxZ, Math.max(z0, z1))
    for (let y = ly0; y <= ly1; y++) {
      for (let z = lz0; z <= lz1; z++) {
        for (let x = lx0; x <= lx1; x++) {
          this.data[this.idx(x, y, z)] = id
        }
      }
    }
  }

  getSky(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return y >= 0 ? 15 : 0
    return this.skyLight[this.idx(x, y, z)]
  }

  getTorch(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0
    return this.blockLight[this.idx(x, y, z)]
  }

  /** Computes true 0..15 skylight + warm torchlight propagation across the voxel world. */
  computeLighting(torches: TorchLightSource[]): void {
    this.skyLight.fill(0)
    this.blockLight.fill(0)

    const skyQueue: number[] = []
    const dirs = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ] as const

    // 1. Top-down daylight column pass
    for (let z = this.minZ; z <= this.maxZ; z++) {
      for (let x = this.minX; x <= this.maxX; x++) {
        let level = 15
        for (let y = this.maxY; y >= this.minY; y--) {
          const id = this.get(x, y, z)
          if (isOpaqueVoxel(id)) {
            level = 0
            break
          }
          if (id === VOXEL.OAK_LEAVES) {
            level = Math.max(6, level - 2)
          } else if (id === VOXEL.WATER) {
            level = Math.max(4, level - 3)
          }
          const cell = this.idx(x, y, z)
          this.skyLight[cell] = level
          if (level > 1) skyQueue.push(x, y, z)
        }
      }
    }

    // 2. Skylight BFS spread into doorways, porches, and windows
    let head = 0
    while (head < skyQueue.length) {
      const x = skyQueue[head++]
      const y = skyQueue[head++]
      const z = skyQueue[head++]
      const cur = this.skyLight[this.idx(x, y, z)]
      if (cur <= 1) continue
      const nextLevel = cur - 1
      for (const [dx, dy, dz] of dirs) {
        const nx = x + dx
        const ny = y + dy
        const nz = z + dz
        if (!this.inBounds(nx, ny, nz)) continue
        const nid = this.get(nx, ny, nz)
        if (isOpaqueVoxel(nid)) continue
        const nIdx = this.idx(nx, ny, nz)
        const atten = nid === VOXEL.OAK_LEAVES ? 2 : 1
        const candidate = cur - atten
        if (candidate > this.skyLight[nIdx]) {
          this.skyLight[nIdx] = candidate
          if (candidate > 1) skyQueue.push(nx, ny, nz)
        }
        void nextLevel
      }
    }

    // 3. Warm Torch / Lantern BFS propagation
    const torchQueue: number[] = []
    for (const src of torches) {
      const bx = Math.floor(src.x)
      const by = Math.floor(src.y)
      const bz = Math.floor(src.z)
      if (!this.inBounds(bx, by, bz)) continue
      const lv = Math.min(15, src.level ?? 15)
      const cIdx = this.idx(bx, by, bz)
      if (lv > this.blockLight[cIdx]) {
        this.blockLight[cIdx] = lv
        torchQueue.push(bx, by, bz)
      }
    }

    head = 0
    while (head < torchQueue.length) {
      const x = torchQueue[head++]
      const y = torchQueue[head++]
      const z = torchQueue[head++]
      const cur = this.blockLight[this.idx(x, y, z)]
      if (cur <= 1) continue
      for (const [dx, dy, dz] of dirs) {
        const nx = x + dx
        const ny = y + dy
        const nz = z + dz
        if (!this.inBounds(nx, ny, nz)) continue
        const nid = this.get(nx, ny, nz)
        if (isOpaqueVoxel(nid)) continue
        const nIdx = this.idx(nx, ny, nz)
        const candidate = cur - 1
        if (candidate > this.blockLight[nIdx]) {
          this.blockLight[nIdx] = candidate
          if (candidate > 1) torchQueue.push(nx, ny, nz)
        }
      }
    }
  }
}

interface FaceSpec {
  dir: [number, number, number]
  /** Classic directional face brightness: top 1.0, Z sides 0.8, X sides 0.6, bottom 0.5. */
  shade: number
  faceKind: 'top' | 'bottom' | 'side'
  /** 4 vertices in CCW order looking against `dir`, plus UV and tangent signs `(s1, s2)` for AO. */
  verts: Array<{
    pos: [number, number, number]
    uv: [number, number]
    t1: [number, number, number]
    t2: [number, number, number]
  }>
}

const FACES: readonly FaceSpec[] = [
  // +Y (Top, 100%)
  {
    dir: [0, 1, 0],
    shade: 1.0,
    faceKind: 'top',
    verts: [
      { pos: [0, 1, 1], uv: [0, 0], t1: [-1, 0, 0], t2: [0, 0, 1] },
      { pos: [1, 1, 1], uv: [1, 0], t1: [1, 0, 0], t2: [0, 0, 1] },
      { pos: [1, 1, 0], uv: [1, 1], t1: [1, 0, 0], t2: [0, 0, -1] },
      { pos: [0, 1, 0], uv: [0, 1], t1: [-1, 0, 0], t2: [0, 0, -1] },
    ],
  },
  // -Y (Bottom, 50%)
  {
    dir: [0, -1, 0],
    shade: 0.5,
    faceKind: 'bottom',
    verts: [
      { pos: [0, 0, 0], uv: [0, 0], t1: [-1, 0, 0], t2: [0, 0, -1] },
      { pos: [1, 0, 0], uv: [1, 0], t1: [1, 0, 0], t2: [0, 0, -1] },
      { pos: [1, 0, 1], uv: [1, 1], t1: [1, 0, 0], t2: [0, 0, 1] },
      { pos: [0, 0, 1], uv: [0, 1], t1: [-1, 0, 0], t2: [0, 0, 1] },
    ],
  },
  // +Z (South, 80%)
  {
    dir: [0, 0, 1],
    shade: 0.8,
    faceKind: 'side',
    verts: [
      { pos: [0, 0, 1], uv: [0, 0], t1: [-1, 0, 0], t2: [0, -1, 0] },
      { pos: [1, 0, 1], uv: [1, 0], t1: [1, 0, 0], t2: [0, -1, 0] },
      { pos: [1, 1, 1], uv: [1, 1], t1: [1, 0, 0], t2: [0, 1, 0] },
      { pos: [0, 1, 1], uv: [0, 1], t1: [-1, 0, 0], t2: [0, 1, 0] },
    ],
  },
  // -Z (North, 80%)
  {
    dir: [0, 0, -1],
    shade: 0.8,
    faceKind: 'side',
    verts: [
      { pos: [1, 0, 0], uv: [0, 0], t1: [1, 0, 0], t2: [0, -1, 0] },
      { pos: [0, 0, 0], uv: [1, 0], t1: [-1, 0, 0], t2: [0, -1, 0] },
      { pos: [0, 1, 0], uv: [1, 1], t1: [-1, 0, 0], t2: [0, 1, 0] },
      { pos: [1, 1, 0], uv: [0, 1], t1: [1, 0, 0], t2: [0, 1, 0] },
    ],
  },
  // +X (East, 60%)
  {
    dir: [1, 0, 0],
    shade: 0.62,
    faceKind: 'side',
    verts: [
      { pos: [1, 0, 1], uv: [0, 0], t1: [0, 0, 1], t2: [0, -1, 0] },
      { pos: [1, 0, 0], uv: [1, 0], t1: [0, 0, -1], t2: [0, -1, 0] },
      { pos: [1, 1, 0], uv: [1, 1], t1: [0, 0, -1], t2: [0, 1, 0] },
      { pos: [1, 1, 1], uv: [0, 1], t1: [0, 0, 1], t2: [0, 1, 0] },
    ],
  },
  // -X (West, 60%)
  {
    dir: [-1, 0, 0],
    shade: 0.62,
    faceKind: 'side',
    verts: [
      { pos: [0, 0, 0], uv: [0, 0], t1: [0, 0, -1], t2: [0, -1, 0] },
      { pos: [0, 0, 1], uv: [1, 0], t1: [0, 0, 1], t2: [0, -1, 0] },
      { pos: [0, 1, 1], uv: [1, 1], t1: [0, 0, 1], t2: [0, 1, 0] },
      { pos: [0, 1, 0], uv: [0, 1], t1: [0, 0, -1], t2: [0, 1, 0] },
    ],
  },
]

const AO_CURVE = [1.0, 0.8, 0.64, 0.48] as const

interface GeometryAccumulator {
  positions: number[]
  uvs: number[]
  colors: number[]
  indices: number[]
  vertCount: number
}

function makeAccum(): GeometryAccumulator {
  return { positions: [], uvs: [], colors: [], indices: [], vertCount: 0 }
}

function finalizeGeometry(acc: GeometryAccumulator): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(acc.positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(acc.uvs, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(acc.colors, 3))
  geo.setIndex(acc.indices)
  geo.computeBoundingSphere()
  return geo
}

function tileUvBounds(tile: TileIndex): [number, number, number, number] {
  const col = tile % ATLAS_COLS
  const row = Math.floor(tile / ATLAS_COLS)
  const padU = 0.04 / (ATLAS_COLS * 16)
  const padV = 0.04 / (ATLAS_ROWS * 16)
  const u0 = col / ATLAS_COLS + padU
  const u1 = (col + 1) / ATLAS_COLS - padU
  // Canvas row 0 is at top (v = 1 -> 1 - 1/ATLAS_ROWS)
  const v1 = 1 - row / ATLAS_ROWS - padV
  const v0 = 1 - (row + 1) / ATLAS_ROWS + padV
  return [u0, v0, u1, v1]
}

export interface MeshedVoxelWorld {
  opaqueGeo: THREE.BufferGeometry
  cutoutGeo: THREE.BufferGeometry
  waterGeo: THREE.BufferGeometry
  foliageGeo: THREE.BufferGeometry
  dispose: () => void
}

export function buildVoxelGeometries(
  grid: VoxelGrid,
  foliage: FoliageSpritePlacement[],
): MeshedVoxelWorld {
  const opaque = makeAccum()
  const cutout = makeAccum()
  const water = makeAccum()

  for (let y = grid.minY; y <= grid.maxY; y++) {
    for (let z = grid.minZ; z <= grid.maxZ; z++) {
      for (let x = grid.minX; x <= grid.maxX; x++) {
        const id = grid.get(x, y, z)
        if (id === VOXEL.AIR) continue

        const tiles = BLOCK_TILES[id]
        const isLeafOrGlass = id === VOXEL.OAK_LEAVES || id === VOXEL.GLASS
        const isWater = id === VOXEL.WATER
        const target = isWater ? water : isLeafOrGlass ? cutout : opaque

        for (const face of FACES) {
          const nx = x + face.dir[0]
          const ny = y + face.dir[1]
          const nz = z + face.dir[2]
          const neighbor = grid.get(nx, ny, nz)

          if (isWater) {
            // Only draw water top surface when exposed to air
            if (face.faceKind !== 'top' || neighbor !== VOXEL.AIR) continue
          } else if (id === VOXEL.GLASS) {
            if (neighbor === VOXEL.GLASS || isOpaqueVoxel(neighbor)) continue
          } else if (id === VOXEL.OAK_LEAVES) {
            // Cull interior leaf-to-leaf faces sparingly to stay crisp while keeping <2k leaf tris
            if (isOpaqueVoxel(neighbor) || neighbor === VOXEL.OAK_LEAVES) continue
          } else {
            // Opaque block: cull only when neighbor is also opaque
            if (isOpaqueVoxel(neighbor)) continue
          }

          const tile = tiles[face.faceKind]
          const [u0, v0, u1, v1] = tileUvBounds(tile)

          const cornerAo: number[] = []
          const baseIndex = target.vertCount

          for (const v of face.verts) {
            const s1x = nx + v.t1[0]
            const s1y = ny + v.t1[1]
            const s1z = nz + v.t1[2]

            const s2x = nx + v.t2[0]
            const s2y = ny + v.t2[1]
            const s2z = nz + v.t2[2]

            const cx = nx + v.t1[0] + v.t2[0]
            const cy = ny + v.t1[1] + v.t2[1]
            const cz = nz + v.t1[2] + v.t2[2]

            const occ1 = isOpaqueVoxel(grid.get(s1x, s1y, s1z)) ? 1 : 0
            const occ2 = isOpaqueVoxel(grid.get(s2x, s2y, s2z)) ? 1 : 0
            const occC = isOpaqueVoxel(grid.get(cx, cy, cz)) ? 1 : 0
            const aoLevel = occ1 && occ2 ? 3 : occ1 + occ2 + occC
            const ao = isLeafOrGlass ? 1 - (3 - AO_CURVE[aoLevel] * 3) * 0.08 : AO_CURVE[aoLevel]
            cornerAo.push(ao)

            // Smooth 4-sample light average across open neighbors touching this vertex
            let skySum = grid.getSky(nx, ny, nz)
            let torchSum = grid.getTorch(nx, ny, nz)
            let count = 1
            if (!occ1) {
              skySum += grid.getSky(s1x, s1y, s1z)
              torchSum += grid.getTorch(s1x, s1y, s1z)
              count++
            }
            if (!occ2) {
              skySum += grid.getSky(s2x, s2y, s2z)
              torchSum += grid.getTorch(s2x, s2y, s2z)
              count++
            }
            if (!(occ1 && occ2) && !occC) {
              skySum += grid.getSky(cx, cy, cz)
              torchSum += grid.getTorch(cx, cy, cz)
              count++
            }

            const skyNorm = skySum / (count * 15)
            const torchNorm = Math.pow(torchSum / (count * 15), 1.22)
            const minAmbient = 0.24

            const rLight = Math.min(1.0, Math.max(minAmbient, skyNorm * 0.99 + torchNorm * 1.0))
            const gLight = Math.min(1.0, Math.max(minAmbient, skyNorm * 0.99 + torchNorm * 0.91))
            const bLight = Math.min(1.0, Math.max(minAmbient, skyNorm * 1.0 + torchNorm * 0.74))

            const vyOffset = isWater && v.pos[1] === 1 ? 0.86 : v.pos[1]
            target.positions.push(x + v.pos[0], y + vyOffset, z + v.pos[2])
            target.uvs.push(v.uv[0] === 0 ? u0 : u1, v.uv[1] === 0 ? v0 : v1)
            target.colors.push(
              rLight * face.shade * ao,
              gLight * face.shade * ao,
              bLight * face.shade * ao,
            )
            target.vertCount++
          }

          // Flip quad diagonal when opposing AO sum differs to prevent interpolation Mach bands
          if (cornerAo[0] + cornerAo[2] >= cornerAo[1] + cornerAo[3]) {
            target.indices.push(
              baseIndex,
              baseIndex + 1,
              baseIndex + 2,
              baseIndex,
              baseIndex + 2,
              baseIndex + 3,
            )
          } else {
            target.indices.push(
              baseIndex + 1,
              baseIndex + 2,
              baseIndex + 3,
              baseIndex + 1,
              baseIndex + 3,
              baseIndex,
            )
          }
        }
      }
    }
  }

  // Merged Crossed-Quad Foliage Sprites (1 single draw call for all tall grass & flowers!)
  const fol = makeAccum()
  for (const sp of foliage) {
    const col = sp.kind % 2
    const row = Math.floor(sp.kind / 2)
    const u0 = col * 0.5 + 0.004
    const u1 = (col + 1) * 0.5 - 0.004
    const v1 = 1 - row * 0.5 - 0.004
    const v0 = 1 - (row + 1) * 0.5 + 0.004

    const sky = grid.getSky(Math.floor(sp.x), Math.floor(sp.y), Math.floor(sp.z)) / 15
    const shade = Math.max(0.45, sky * 0.95)
    const half = 0.42
    const h = 0.88

    const quads = [
      [
        [sp.x - half, sp.y, sp.z - half],
        [sp.x + half, sp.y, sp.z + half],
        [sp.x + half, sp.y + h, sp.z + half],
        [sp.x - half, sp.y + h, sp.z - half],
      ],
      [
        [sp.x - half, sp.y, sp.z + half],
        [sp.x + half, sp.y, sp.z - half],
        [sp.x + half, sp.y + h, sp.z - half],
        [sp.x - half, sp.y + h, sp.z + half],
      ],
    ] as const

    for (const q of quads) {
      const base = fol.vertCount
      const uvs = [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
      ] as const
      q.forEach((p, idx) => {
        fol.positions.push(p[0], p[1], p[2])
        fol.uvs.push(uvs[idx][0], uvs[idx][1])
        fol.colors.push(shade, shade, shade)
        fol.vertCount++
      })
      // Double-sided indices so crossed quads are visible from all directions
      fol.indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
      fol.indices.push(base + 2, base + 1, base, base + 3, base + 2, base)
    }
  }

  const opaqueGeo = finalizeGeometry(opaque)
  const cutoutGeo = finalizeGeometry(cutout)
  const waterGeo = finalizeGeometry(water)
  const foliageGeo = finalizeGeometry(fol)

  return {
    opaqueGeo,
    cutoutGeo,
    waterGeo,
    foliageGeo,
    dispose: () => {
      opaqueGeo.dispose()
      cutoutGeo.dispose()
      waterGeo.dispose()
      foliageGeo.dispose()
    },
  }
}
