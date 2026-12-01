import * as THREE from 'three'
import type { Locale, Project, Sign } from '@/types/portfolio'
import { t } from '@/state'

/** Deterministic PRNG for procedural 16x16 fallback block art. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t0 = Math.imul(a ^ (a >>> 15), 1 | a)
    t0 = (t0 + Math.imul(t0 ^ (t0 >>> 7), 61 | t0)) ^ t0
    return ((t0 ^ (t0 >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(arr: readonly T[], rand: () => number): T {
  return arr[Math.floor(rand() * arr.length) % arr.length]
}

function make16x16Texture(
  seed: number,
  draw: (ctx: CanvasRenderingContext2D, rand: () => number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 16
  canvas.height = 16
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.imageSmoothingEnabled = false
    draw(ctx, mulberry32(seed))
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

/** Tile indices inside the 8x4 (128x64 px) 16x16 Voxel Block Atlas. */
export const ATLAS_COLS = 8
export const ATLAS_ROWS = 4

export const TILE = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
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
  LOG_TOP: 12,
  BOOKSHELF: 13,
  CRAFTING_TOP: 14,
  CRAFTING_SIDE: 15,
  DEEPSLATE_BRICKS: 16,
  REDSTONE_ORE: 17,
  OAK_LEAVES: 18,
  GLASS_PANE: 19,
  WATER: 20,
  LAMP_OFF: 21,
  LAMP_ON: 22,
} as const

export type TileIndex = (typeof TILE)[keyof typeof TILE]

function tileCoords(tileIndex: TileIndex): [number, number] {
  return [(tileIndex % ATLAS_COLS) * 16, Math.floor(tileIndex / ATLAS_COLS) * 16]
}

function drawTileIntoAtlas(
  atlasCtx: CanvasRenderingContext2D,
  tileIndex: TileIndex,
  seed: number,
  draw: (ctx: CanvasRenderingContext2D, rand: () => number) => void,
): void {
  const sub = document.createElement('canvas')
  sub.width = 16
  sub.height = 16
  const sctx = sub.getContext('2d')
  if (!sctx) return
  sctx.imageSmoothingEnabled = false
  draw(sctx, mulberry32(seed))
  const [dx, dy] = tileCoords(tileIndex)
  atlasCtx.drawImage(sub, dx, dy)
}

/** Multiplies a 16x16 grayscale biome-mask image by an RGB tint while preserving crisp pixel alpha. */
function renderTinted16x16(
  img: CanvasImageSource,
  rMul: number,
  gMul: number,
  bMul: number,
): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = 16
  c.height = 16
  const ctx = c.getContext('2d')
  if (!ctx) return c
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, 16, 16)
  ctx.drawImage(img, 0, 0, 16, 16)
  const imageData = ctx.getImageData(0, 0, 16, 16)
  const d = imageData.data
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue
    // Normalize around grayscale mask midpoint so Pixel Perfection's contrast stays vibrant
    const lum = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) / 148
    d[i] = Math.min(255, Math.round(rMul * lum))
    d[i + 1] = Math.min(255, Math.round(gMul * lum))
    d[i + 2] = Math.min(255, Math.round(bMul * lum))
  }
  ctx.putImageData(imageData, 0, 0)
  return c
}

function overwriteCanvas16x16(tex: THREE.CanvasTexture, src: CanvasImageSource): void {
  const canvas = tex.image as HTMLCanvasElement
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, 16, 16)
  ctx.drawImage(src, 0, 0, 16, 16)
  tex.needsUpdate = true
}

export interface VoxelTexturePack {
  atlas: THREE.CanvasTexture
  props: {
    chestFront: THREE.CanvasTexture
    chestSide: THREE.CanvasTexture
    chestTop: THREE.CanvasTexture
    trapdoor: THREE.CanvasTexture
    lecternBook: THREE.CanvasTexture
    redstoneLampOff: THREE.CanvasTexture
    redstoneLampOn: THREE.CanvasTexture
    redstoneDustOff: THREE.CanvasTexture
    redstoneDustOn: THREE.CanvasTexture
    railTrack: THREE.CanvasTexture
    doorUpper: THREE.CanvasTexture
    doorLower: THREE.CanvasTexture
    foliageAtlas: THREE.CanvasTexture
  }
  dispose: () => void
}

/**
 * Initializes procedural 16x16 fallback block textures immediately (so the world never breaks
 * offline or in headless tests) and upgrades every block & plant tile from `public/textures/blocks/*.png`
 * (Pixel Perfection by XSSheep, CC BY-SA 4.0) via `THREE.TextureLoader` with `NearestFilter` and no mipmaps.
 */
export function createVoxelTexturePack(): VoxelTexturePack {
  let disposed = false

  const atlasCanvas = document.createElement('canvas')
  atlasCanvas.width = ATLAS_COLS * 16
  atlasCanvas.height = ATLAS_ROWS * 16
  const actx = atlasCanvas.getContext('2d')

  if (actx) {
    actx.imageSmoothingEnabled = false

    const grassShades = ['#64B030', '#5CA52B', '#6DBA37', '#549925', '#75C23E'] as const
    const dirtShades = ['#866043', '#7A563B', '#926A4B', '#6E4C33'] as const

    drawTileIntoAtlas(actx, TILE.GRASS_TOP, 1, (ctx, rand) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = pick(grassShades, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.DIRT, 2, (ctx, rand) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = rand() > 0.93 ? '#9D9790' : pick(dirtShades, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.GRASS_SIDE, 3, (ctx, rand) => {
      const fringeHeights = [3, 4, 2, 3, 5, 3, 2, 4, 3, 2, 4, 5, 3, 2, 3, 4]
      for (let x = 0; x < 16; x++) {
        const fh = fringeHeights[x]
        for (let y = 0; y < 16; y++) {
          ctx.fillStyle =
            y < fh ? (y === fh - 1 ? '#4F9122' : pick(grassShades, rand)) : pick(dirtShades, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    const gravelShades = ['#8B8783', '#7C7874', '#9A9691', '#6D6966', '#A7A29C'] as const
    drawTileIntoAtlas(actx, TILE.GRAVEL, 4, (ctx, rand) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = pick(gravelShades, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    const sandShades = ['#DED39E', '#D5C992', '#E6DCAA', '#C9BC84'] as const
    drawTileIntoAtlas(actx, TILE.SAND, 5, (ctx, rand) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = pick(sandShades, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.COBBLESTONE, 6, (ctx) => {
      const centers = [
        [3, 3],
        [10, 2],
        [14, 6],
        [6, 7],
        [2, 11],
        [9, 12],
        [14, 13],
      ]
      const stoneShades = ['#848484', '#767676', '#929292', '#6B6B6B']
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          let d1 = 999
          let d2 = 999
          let bestIdx = 0
          centers.forEach(([cx, cy], idx) => {
            let dx = Math.abs(x - cx)
            let dy = Math.abs(y - cy)
            if (dx > 8) dx = 16 - dx
            if (dy > 8) dy = 16 - dy
            const d = Math.hypot(dx, dy)
            if (d < d1) {
              d2 = d1
              d1 = d
              bestIdx = idx
            } else if (d < d2) {
              d2 = d
            }
          })
          ctx.fillStyle = d2 - d1 < 1.05 ? '#4F4F4F' : stoneShades[bestIdx % stoneShades.length]
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.STONE_BRICKS, 7, (ctx, rand) => {
      const body = ['#808080', '#787878', '#888888'] as const
      for (let y = 0; y < 16; y++) {
        const offset = y >= 8 ? 8 : 0
        for (let x = 0; x < 16; x++) {
          const mortar = y === 0 || y === 8 || (x + offset) % 8 === 0
          ctx.fillStyle = mortar
            ? '#545454'
            : y === 1 || y === 9
              ? '#969696'
              : pick(body, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.MOSSY_BRICKS, 8, (ctx, rand) => {
      for (let y = 0; y < 16; y++) {
        const offset = y >= 8 ? 8 : 0
        for (let x = 0; x < 16; x++) {
          const mortar = y === 0 || y === 8 || (x + offset) % 8 === 0
          ctx.fillStyle = mortar ? (rand() > 0.45 ? '#547D2E' : '#545454') : '#7B7B7B'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.OAK_PLANKS, 9, (ctx, rand) => {
      const plankBody = ['#B8945F', '#C19D67', '#AE8A55'] as const
      const joints = [6, 13, 3, 10]
      for (let y = 0; y < 16; y++) {
        const row = y >> 2
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = y % 4 === 3 || x === joints[row] ? '#87673B' : pick(plankBody, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.SPRUCE_PLANKS, 10, (ctx, rand) => {
      const body = ['#755634', '#7E5E3B', '#6B4E2E'] as const
      const joints = [4, 11, 7, 14]
      for (let y = 0; y < 16; y++) {
        const row = y >> 2
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = y % 4 === 3 || x === joints[row] ? '#4F381F' : pick(body, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.DARK_OAK_LOG, 11, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = x % 4 === 0 ? '#2B1F13' : '#3B2C1C'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.OAK_LOG, 12, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = x % 4 === 1 ? '#4C3A23' : '#695133'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.LOG_TOP, 13, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const ring = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))
          ctx.fillStyle = ring > 6.4 ? '#4C3A23' : ring > 3.5 && ring < 4.6 ? '#9D7C4B' : '#C29F6B'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.BOOKSHELF, 14, (ctx) => {
      const spines = ['#A32929', '#2E6F9E', '#3A7D34', '#C48F2B', '#6E4594', '#B8522E']
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if (y < 2 || y === 7 || y === 8 || y >= 14 || x === 0 || x === 15) {
            ctx.fillStyle = '#B8945F'
          } else {
            ctx.fillStyle = spines[(Math.floor((x - 1) / 2) + (y > 8 ? 5 : 0)) % spines.length]
          }
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.CRAFTING_TOP, 15, (ctx) => {
      ctx.fillStyle = '#B8945F'
      ctx.fillRect(0, 0, 16, 16)
      ctx.fillStyle = '#523A21'
      for (const p of [2, 6, 10, 13]) {
        ctx.fillRect(p, 2, 1, 12)
        ctx.fillRect(2, p, 12, 1)
      }
    })

    drawTileIntoAtlas(actx, TILE.CRAFTING_SIDE, 16, (ctx) => {
      ctx.fillStyle = '#B8945F'
      ctx.fillRect(0, 0, 16, 16)
      ctx.fillStyle = '#6B4E2E'
      ctx.fillRect(0, 0, 16, 3)
    })

    drawTileIntoAtlas(actx, TILE.DEEPSLATE_BRICKS, 17, (ctx) => {
      for (let y = 0; y < 16; y++) {
        const offset = y >= 8 ? 8 : 0
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = y === 0 || y === 8 || (x + offset) % 8 === 0 ? '#23252A' : '#3D4047'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.REDSTONE_ORE, 18, (ctx) => {
      const specks = new Set(['3,4', '4,4', '11,3', '12,4', '6,10', '7,11', '12,12', '9,7'])
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = specks.has(`${x},${y}`) ? '#E02424' : '#787878'
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.OAK_LEAVES, 19, (ctx, rand) => {
      ctx.clearRect(0, 0, 16, 16)
      const leafShades = ['#469B29', '#3B8620', '#53AC34', '#317319'] as const
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          if ((x + y * 3) % 7 === 0 && rand() > 0.25) continue
          ctx.fillStyle = pick(leafShades, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.GLASS_PANE, 20, (ctx) => {
      ctx.clearRect(0, 0, 16, 16)
      ctx.fillStyle = '#9ED0E6'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillRect(15, 0, 1, 16)
    })

    drawTileIntoAtlas(actx, TILE.WATER, 21, (ctx, rand) => {
      const waterShades = ['#3B78E7', '#4784F0', '#336CD6', '#5590F5'] as const
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          ctx.fillStyle = pick(waterShades, rand)
          ctx.fillRect(x, y, 1, 1)
        }
      }
    })

    drawTileIntoAtlas(actx, TILE.LAMP_OFF, 22, (ctx) => {
      ctx.fillStyle = '#593D26'
      ctx.fillRect(0, 0, 16, 16)
    })

    drawTileIntoAtlas(actx, TILE.LAMP_ON, 23, (ctx) => {
      ctx.fillStyle = '#F6CE65'
      ctx.fillRect(0, 0, 16, 16)
    })
  }

  const atlas = new THREE.CanvasTexture(atlasCanvas)
  atlas.magFilter = THREE.NearestFilter
  atlas.minFilter = THREE.NearestFilter
  atlas.generateMipmaps = false
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.needsUpdate = true

  // 2x2 Foliage Sprite Atlas (procedural fallback)
  const foliageCanvas = document.createElement('canvas')
  foliageCanvas.width = 32
  foliageCanvas.height = 32
  const fctx = foliageCanvas.getContext('2d')
  if (fctx) {
    fctx.imageSmoothingEnabled = false
    fctx.clearRect(0, 0, 32, 32)
    fctx.fillStyle = '#4EA42E'
    for (const bx of [3, 6, 9, 12]) fctx.fillRect(bx, 5, 1, 11)
    fctx.fillStyle = '#FACC15'
    fctx.fillRect(21, 5, 6, 4)
    fctx.fillStyle = '#469928'
    fctx.fillRect(23, 9, 2, 7)
    fctx.fillStyle = '#DC2626'
    fctx.fillRect(5, 20, 6, 5)
    fctx.fillStyle = '#469928'
    fctx.fillRect(7, 25, 2, 7)
    fctx.fillStyle = '#3B82F6'
    fctx.fillRect(21, 20, 6, 5)
    fctx.fillStyle = '#469928'
    fctx.fillRect(23, 25, 2, 7)
  }
  const foliageAtlas = new THREE.CanvasTexture(foliageCanvas)
  foliageAtlas.magFilter = THREE.NearestFilter
  foliageAtlas.minFilter = THREE.NearestFilter
  foliageAtlas.generateMipmaps = false
  foliageAtlas.colorSpace = THREE.SRGBColorSpace
  foliageAtlas.needsUpdate = true

  const props = {
    chestFront: make16x16Texture(30, (ctx) => {
      ctx.fillStyle = '#A87532'
      ctx.fillRect(0, 0, 16, 16)
      ctx.fillStyle = '#2D241C'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillRect(15, 0, 1, 16)
      ctx.fillRect(0, 5, 16, 2)
      ctx.fillStyle = '#E5E7EB'
      ctx.fillRect(7, 4, 2, 4)
    }),
    chestSide: make16x16Texture(31, (ctx) => {
      ctx.fillStyle = '#A87532'
      ctx.fillRect(0, 0, 16, 16)
      ctx.fillStyle = '#2D241C'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillRect(15, 0, 1, 16)
      ctx.fillRect(0, 5, 16, 2)
    }),
    chestTop: make16x16Texture(32, (ctx) => {
      ctx.fillStyle = '#B5803A'
      ctx.fillRect(0, 0, 16, 16)
      ctx.fillStyle = '#2D241C'
      ctx.fillRect(0, 0, 16, 1)
      ctx.fillRect(0, 15, 16, 1)
      ctx.fillRect(0, 0, 1, 16)
      ctx.fillRect(15, 0, 1, 16)
    }),
    trapdoor: make16x16Texture(33, (ctx) => {
      ctx.fillStyle = '#8F683B'
      ctx.fillRect(0, 0, 16, 16)
    }),
    lecternBook: make16x16Texture(34, (ctx) => {
      ctx.fillStyle = '#732626'
      ctx.fillRect(0, 0, 16, 16)
      ctx.fillStyle = '#F5E9C9'
      ctx.fillRect(1, 2, 6, 12)
      ctx.fillRect(9, 2, 6, 12)
      ctx.fillStyle = '#C9A45C'
      ctx.fillRect(7, 1, 2, 14)
      ctx.fillStyle = '#3B2F26'
      for (let y = 4; y <= 11; y += 2) {
        ctx.fillRect(2, y, 4, 1)
        ctx.fillRect(10, y, 4, 1)
      }
    }),
    redstoneLampOff: make16x16Texture(35, (ctx) => {
      ctx.fillStyle = '#593D26'
      ctx.fillRect(0, 0, 16, 16)
    }),
    redstoneLampOn: make16x16Texture(36, (ctx) => {
      ctx.fillStyle = '#F7CF65'
      ctx.fillRect(0, 0, 16, 16)
    }),
    redstoneDustOff: make16x16Texture(37, (ctx) => {
      ctx.clearRect(0, 0, 16, 16)
      ctx.fillStyle = '#6B1111'
      ctx.fillRect(6, 0, 4, 16)
    }),
    redstoneDustOn: make16x16Texture(38, (ctx) => {
      ctx.clearRect(0, 0, 16, 16)
      ctx.fillStyle = '#FF3838'
      ctx.fillRect(5, 0, 6, 16)
    }),
    railTrack: make16x16Texture(39, (ctx) => {
      ctx.clearRect(0, 0, 16, 16)
      ctx.fillStyle = '#9CA3AF'
      ctx.fillRect(3, 0, 2, 16)
      ctx.fillRect(11, 0, 2, 16)
    }),
    doorUpper: make16x16Texture(40, (ctx) => {
      ctx.fillStyle = '#9E7747'
      ctx.fillRect(0, 0, 16, 16)
    }),
    doorLower: make16x16Texture(41, (ctx) => {
      ctx.fillStyle = '#9E7747'
      ctx.fillRect(0, 0, 16, 16)
    }),
    foliageAtlas,
  }

  /* ── Load Real 16x16 Pixel Perfection PNGs via THREE.TextureLoader (with fallback) ── */
  if (typeof window !== 'undefined') {
    const loader = new THREE.TextureLoader()

    const loadPng = (file: string, onImage: (img: CanvasImageSource) => void) => {
      loader.load(
        `/textures/blocks/${file}`,
        (loaded) => {
          loaded.magFilter = THREE.NearestFilter
          loaded.minFilter = THREE.NearestFilter
          loaded.generateMipmaps = false
          loaded.colorSpace = THREE.SRGBColorSpace
          if (!disposed && loaded.image) {
            onImage(loaded.image as CanvasImageSource)
          }
          loaded.dispose()
        },
        undefined,
        () => {
          /* Keep procedural fallback silently if load fails */
        },
      )
    }

    const blitTile = (tile: TileIndex, src: CanvasImageSource) => {
      if (!actx) return
      const [dx, dy] = tileCoords(tile)
      actx.clearRect(dx, dy, 16, 16)
      actx.drawImage(src, 0, 0, 16, 16, dx, dy, 16, 16)
      atlas.needsUpdate = true
    }

    const directTiles: ReadonlyArray<[TileIndex, string]> = [
      [TILE.GRAVEL, 'gravel.png'],
      [TILE.SAND, 'sand.png'],
      [TILE.COBBLESTONE, 'cobblestone.png'],
      [TILE.STONE_BRICKS, 'stone_bricks.png'],
      [TILE.MOSSY_BRICKS, 'mossy_stone_bricks.png'],
      [TILE.OAK_PLANKS, 'oak_planks.png'],
      [TILE.SPRUCE_PLANKS, 'spruce_planks.png'],
      [TILE.DARK_OAK_LOG, 'dark_oak_log.png'],
      [TILE.OAK_LOG, 'oak_log.png'],
      [TILE.LOG_TOP, 'oak_log_top.png'],
      [TILE.BOOKSHELF, 'bookshelf.png'],
      [TILE.CRAFTING_TOP, 'crafting_top.png'],
      [TILE.CRAFTING_SIDE, 'crafting_front.png'],
      [TILE.DEEPSLATE_BRICKS, 'deepslate_bricks.png'],
      [TILE.REDSTONE_ORE, 'redstone_ore.png'],
      [TILE.GLASS_PANE, 'glass.png'],
      [TILE.LAMP_OFF, 'redstone_lamp_off.png'],
      [TILE.LAMP_ON, 'redstone_lamp_on.png'],
    ]

    for (const [tile, filename] of directTiles) {
      loadPng(filename, (img) => blitTile(tile, img))
    }

    // Biome-tinted grass top & oak leaves
    loadPng('grass_top.png', (img) => {
      blitTile(TILE.GRASS_TOP, renderTinted16x16(img, 122, 196, 68))
    })
    loadPng('oak_leaves.png', (img) => {
      blitTile(TILE.OAK_LEAVES, renderTinted16x16(img, 96, 174, 52))
    })

    // Composite dirt.png + green-tinted grass_side_overlay.png for authentic grass block sides
    let dirtImg: CanvasImageSource | null = null
    let grassOverlayImg: CanvasImageSource | null = null
    const refreshGrassSide = () => {
      if (!actx || !dirtImg) return
      blitTile(TILE.DIRT, dirtImg)
      if (grassOverlayImg) {
        const [dx, dy] = tileCoords(TILE.GRASS_SIDE)
        actx.clearRect(dx, dy, 16, 16)
        actx.drawImage(dirtImg, 0, 0, 16, 16, dx, dy, 16, 16)
        const tintedFringe = renderTinted16x16(grassOverlayImg, 122, 196, 68)
        actx.drawImage(tintedFringe, 0, 0, 16, 16, dx, dy, 16, 16)
        atlas.needsUpdate = true
      }
    }
    loadPng('dirt.png', (img) => {
      dirtImg = img
      refreshGrassSide()
    })
    loadPng('grass_side_overlay.png', (img) => {
      grassOverlayImg = img
      refreshGrassSide()
    })

    // Foliage 2x2 sprite sheet quadrants
    const blitFoliage = (qx: number, qy: number, src: CanvasImageSource) => {
      if (!fctx) return
      fctx.clearRect(qx, qy, 16, 16)
      fctx.drawImage(src, 0, 0, 16, 16, qx, qy, 16, 16)
      foliageAtlas.needsUpdate = true
    }
    loadPng('tallgrass.png', (img) => blitFoliage(0, 0, renderTinted16x16(img, 118, 192, 66)))
    loadPng('dandelion.png', (img) => blitFoliage(16, 0, img))
    loadPng('poppy.png', (img) => blitFoliage(0, 16, img))
    loadPng('cornflower.png', (img) => blitFoliage(16, 16, img))

    // Prop block textures
    loadPng('trapdoor.png', (img) => overwriteCanvas16x16(props.trapdoor, img))
    loadPng('door_wood_upper.png', (img) => overwriteCanvas16x16(props.doorUpper, img))
    loadPng('door_wood_lower.png', (img) => overwriteCanvas16x16(props.doorLower, img))
    loadPng('rail.png', (img) => overwriteCanvas16x16(props.railTrack, img))
    loadPng('redstone_lamp_off.png', (img) => overwriteCanvas16x16(props.redstoneLampOff, img))
    loadPng('redstone_lamp_on.png', (img) => {
      // Brighten Pixel Perfection's warm lit lamp center so approach activation glows unmistakably
      const lit = renderTinted16x16(img, 255, 212, 118)
      overwriteCanvas16x16(props.redstoneLampOn, lit)
      blitTile(TILE.LAMP_ON, lit)
    })
    loadPng('redstone_dust_line.png', (img) => {
      overwriteCanvas16x16(props.redstoneDustOff, renderTinted16x16(img, 120, 20, 20))
      overwriteCanvas16x16(props.redstoneDustOn, renderTinted16x16(img, 255, 42, 42))
    })
  }

  const dispose = () => {
    disposed = true
    atlas.dispose()
    Object.values(props).forEach((tex) => tex.dispose())
  }

  return { atlas, props, dispose }
}

/* ───────────── Crisp Oak Sign Texture (Black Pixel Text on Oak Planks) ───────────── */

function truncateSignLine(ctx: CanvasRenderingContext2D, text: string, maxPx: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (ctx.measureText(clean).width <= maxPx) return clean
  let out = clean
  while (out.length > 1 && ctx.measureText(`${out}..`).width > maxPx) {
    out = out.slice(0, -1)
  }
  return `${out}..`
}

export function createOakSignTexture(lines: readonly string[]): THREE.CanvasTexture {
  const width = 192
  const height = 96
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.imageSmoothingEnabled = false
    const plankColors = ['#9A7756', '#A4805E', '#8F6D4E', '#9D7A59']
    for (let row = 0; row < 4; row++) {
      ctx.fillStyle = plankColors[row]
      ctx.fillRect(0, row * 24, width, 24)
      ctx.fillStyle = '#6E5239'
      ctx.fillRect(0, row * 24 + 22, width, 2)
    }
    ctx.strokeStyle = '#5C442E'
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, width - 2, height - 2)

    ctx.fillStyle = '#181109'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '700 15px "Fusion Pixel", "Silkscreen", "Press Start 2P", "Noto Sans SC", monospace'

    const trimmed = lines.slice(0, 4)
    const startY = trimmed.length <= 2 ? 34 : trimmed.length === 3 ? 24 : 15
    const stepY = trimmed.length <= 2 ? 28 : 22
    trimmed.forEach((line, idx) => {
      if (!line) return
      const safe = truncateSignLine(ctx, line, width - 18)
      ctx.fillText(safe, width / 2, startY + idx * stepY)
    })
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export function createGuestbookOakTexture(sign: Sign): THREE.CanvasTexture {
  const raw = sign.message.replace(/\s+/g, ' ').trim()
  const chunkLen = /[\u3400-\u9fff]/.test(raw) ? 10 : 18
  const msgLines: string[] = []
  for (let i = 0; i < raw.length && msgLines.length < 3; i += chunkLen) {
    msgLines.push(raw.slice(i, i + chunkLen))
  }
  msgLines.push(`- ${sign.author.slice(0, 14)}`)
  return createOakSignTexture(msgLines)
}

/* ───────────── Framed Pixelated Wall Painting / Map for Basement Bays ───────────── */

export function createPixelPaintingTexture(
  project: Project,
  locale: Locale,
  coverImg?: HTMLImageElement | null,
): THREE.CanvasTexture {
  const width = 96
  const height = 64
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.imageSmoothingEnabled = false

    if (coverImg && coverImg.complete && coverImg.naturalWidth > 0) {
      ctx.fillStyle = '#241B13'
      ctx.fillRect(0, 0, width, height)
      const scale = Math.max(width / coverImg.naturalWidth, height / coverImg.naturalHeight)
      const dw = Math.round(coverImg.naturalWidth * scale)
      const dh = Math.round(coverImg.naturalHeight * scale)
      ctx.drawImage(coverImg, Math.round((width - dw) / 2), Math.round((height - dh) / 2), dw, dh)
    } else {
      ctx.fillStyle = '#EAE0C8'
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = '#D5C7A3'
      for (let x = 8; x < width; x += 8) ctx.fillRect(x, 0, 1, height)
      for (let y = 8; y < height; y += 8) ctx.fillRect(0, y, width, 1)

      const accent = project.tabColor || '#B91C1C'
      ctx.fillStyle = accent
      ctx.fillRect(8, 8, 22, 12)
      ctx.fillStyle = '#2C2219'
      ctx.fillRect(10, 26, 76, 6)
      ctx.fillRect(10, 36, 56, 5)
      ctx.fillRect(10, 46, 66, 8)
      ctx.fillStyle = accent
      ctx.fillRect(68, 12, 18, 18)

      ctx.fillStyle = '#FFFFFF'
      ctx.font = '700 9px monospace'
      ctx.textBaseline = 'top'
      ctx.fillText(project.chapter, 12, 10)
      void locale
    }

    ctx.strokeStyle = 'rgba(30, 20, 10, 0.45)'
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, width - 2, height - 2)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.magFilter = THREE.NearestFilter
  tex.minFilter = THREE.NearestFilter
  tex.generateMipmaps = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

export function formatBaySignLines(project: Project, locale: Locale): string[] {
  const shortName = t(project.shortTitle, locale) || t(project.title, locale)
  return [`[${project.chapter}]`, shortName, locale === 'zh' ? '翻阅目录书' : 'Read in Book']
}
