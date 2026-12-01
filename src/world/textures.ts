import * as THREE from 'three'
import type { Locale, Project, Sign } from '@/types/portfolio'
import { t } from '@/state'

/** Deterministic fast PRNG so procedural 16x16 blocks look crisp and identical every load. */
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

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)))
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim()
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 128,
      parseInt(clean[1] + clean[1], 16) || 128,
      parseInt(clean[2] + clean[2], 16) || 128,
    ]
  }
  const n = parseInt(clean.slice(0, 6), 16)
  if (Number.isNaN(n)) return [128, 128, 128]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function tintHex(hex: string, delta: number): string {
  const [r, g, b] = parseHex(hex)
  return `rgb(${clampByte(r + delta)},${clampByte(g + delta)},${clampByte(b + delta)})`
}

function createPixelCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, rand: () => number) => void,
  seed: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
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
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.needsUpdate = true
  return tex
}

export type BlockTextureKey =
  | 'deepslateBricks'
  | 'deepslateTiles'
  | 'chiseledDeepslate'
  | 'darkOakPlanks'
  | 'sprucePlanks'
  | 'spruceLog'
  | 'stoneBricks'
  | 'bookshelf'
  | 'oakSign'
  | 'chestFront'
  | 'chestSide'
  | 'chestTop'
  | 'ironTrapdoor'
  | 'copperBlock'
  | 'redstoneLampOn'
  | 'redstoneLampOff'
  | 'redstoneBus'
  | 'redstoneOre'
  | 'lanternSide'
  | 'windowGlass'
  | 'grassTop'
  | 'pineLeaves'
  | 'hazardPlanks'
  | 'lecternBook'

export interface VoxelTextureAtlas {
  blocks: Record<BlockTextureKey, THREE.CanvasTexture>
  /** Get a cached UV-repeating clone sharing the 16x16 canvas image. */
  repeat: (key: BlockTextureKey, rx: number, ry: number) => THREE.Texture
  dispose: () => void
}

export function createVoxelTextureAtlas(): VoxelTextureAtlas {
  const blocks: Record<BlockTextureKey, THREE.CanvasTexture> = {
    deepslateBricks: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          const row = y < 8 ? 0 : 1
          const offset = row === 0 ? 0 : 8
          for (let x = 0; x < 16; x++) {
            const isMortarH = y === 0 || y === 8
            const isMortarV = (x + offset) % 8 === 0
            if (isMortarH || isMortarV) {
              ctx.fillStyle = tintHex('#181a22', (rand() - 0.5) * 8)
            } else {
              const bevel = y === 1 || y === 9 ? 14 : y === 7 || y === 15 ? -10 : 0
              ctx.fillStyle = tintHex('#323543', bevel + (rand() - 0.5) * 16)
            }
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      101,
    ),

    deepslateTiles: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const seam = (x + y) % 8 === 0 || (x - y + 16) % 8 === 0
            const base = seam ? '#1b1d26' : (x + y) % 4 === 0 ? '#363948' : '#2a2d3a'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 12)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      102,
    ),

    chiseledDeepslate: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const ring = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))
            let base = '#2e313e'
            if (ring > 6.5 || (ring > 3.2 && ring < 4.6)) base = '#1c1e27'
            else if (ring > 5.2 || ring < 2.0) base = '#434759'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 10)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      103,
    ),

    darkOakPlanks: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          const plank = Math.floor(y / 4)
          for (let x = 0; x < 16; x++) {
            const seam = y % 4 === 0 || x === (plank * 5 + 3) % 16
            const base = seam ? '#26170d' : y % 4 === 1 ? '#4d311c' : '#402816'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 14)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      104,
    ),

    sprucePlanks: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          const plank = Math.floor(y / 4)
          for (let x = 0; x < 16; x++) {
            const seam = y % 4 === 0 || x === (plank * 7 + 2) % 16
            const base = seam ? '#452e19' : y % 4 === 1 ? '#7c5733' : '#6b4a2b'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 14)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      105,
    ),

    spruceLog: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const ridge = x % 4 === 0 ? -12 : x % 4 === 2 ? 10 : 0
            ctx.fillStyle = tintHex('#3a2514', ridge + (rand() - 0.5) * 14)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      106,
    ),

    stoneBricks: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          const offset = y < 8 ? 0 : 8
          for (let x = 0; x < 16; x++) {
            const mortar = y === 0 || y === 8 || (x + offset) % 8 === 0
            const base = mortar ? '#3a3d46' : y === 1 || y === 9 ? '#757987' : '#5e6270'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 15)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      107,
    ),

    bookshelf: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        const bookPalette = ['#9e2a2b', '#2a6f97', '#386641', '#b58324', '#6a4c93', '#bc4749', '#2b9348']
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            if (y < 2 || y === 7 || y === 8 || y >= 14 || x === 0 || x === 15) {
              ctx.fillStyle = tintHex('#6b4a2b', (rand() - 0.5) * 12)
            } else {
              const shelf = y < 7 ? 0 : 1
              const bookIdx = Math.floor((x - 1) / 2) + shelf * 7
              const color = bookPalette[bookIdx % bookPalette.length]
              const band = y === 4 || y === 11 ? 26 : 0
              ctx.fillStyle = tintHex(color, band + (rand() - 0.5) * 14)
            }
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      108,
    ),

    oakSign: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const border = x === 0 || x === 15 || y === 0 || y === 15
            const base = border ? '#6d502b' : y % 4 === 0 ? '#9c7844' : '#b28b52'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 12)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      109,
    ),

    chestFront: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const edge = x === 0 || x === 15 || y === 0 || y === 15 || y === 5 || y === 6
            const latch = x >= 7 && x <= 8 && y >= 4 && y <= 8
            const base = latch ? '#f4c430' : edge ? '#28231f' : '#9b6429'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 10)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      110,
    ),

    chestSide: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const edge = x === 0 || x === 15 || y === 0 || y === 15 || y === 5 || y === 6
            const base = edge ? '#28231f' : '#9b6429'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 10)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      111,
    ),

    chestTop: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const edge = x <= 1 || x >= 14 || y <= 1 || y >= 14
            const base = edge ? '#2c2622' : '#a86e2f'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 10)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      112,
    ),

    ironTrapdoor: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const ironFrame = x <= 1 || x >= 14 || y <= 1 || y >= 14 || x === 7 || x === 8 || y === 7 || y === 8
            const rivet = (x === 2 || x === 13) && (y === 2 || y === 13)
            const base = rivet ? '#cbd5e1' : ironFrame ? '#4b5563' : '#3c2515'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 10)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      113,
    ),

    copperBlock: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const seam = x === 0 || y === 0 || x === 8 || y === 8
            const patina = rand() > 0.88
            const base = seam ? '#6c3823' : patina ? '#3d8b7d' : '#b8643f'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 14)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      114,
    ),

    redstoneLampOn: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const frame =
              x === 0 ||
              x === 15 ||
              y === 0 ||
              y === 15 ||
              ((x === 3 || x === 12) && (y <= 3 || y >= 12)) ||
              ((y === 3 || y === 12) && (x <= 3 || x >= 12))
            if (frame) {
              ctx.fillStyle = tintHex('#2c221e', (rand() - 0.5) * 8)
            } else {
              const dist = Math.hypot(x - 7.5, y - 7.5)
              const glow = dist < 3.2 ? '#fff7c2' : dist < 5.6 ? '#fbbf24' : '#d97706'
              ctx.fillStyle = tintHex(glow, (rand() - 0.5) * 12)
            }
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      115,
    ),

    redstoneLampOff: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const frame = x === 0 || x === 15 || y === 0 || y === 15 || x === 3 || x === 12 || y === 3 || y === 12
            const base = frame ? '#221c1a' : '#573726'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 10)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      116,
    ),

    redstoneBus: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const wire = x >= 6 && x <= 9
            const core = x >= 7 && x <= 8
            const base = core ? '#ff4d4d' : wire ? '#b91c1c' : x === 5 || x === 10 ? '#181a22' : '#262936'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 12)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      117,
    ),

    redstoneOre: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const speck =
              (x === 3 && y === 4) ||
              (x === 4 && y === 4) ||
              (x === 11 && y === 3) ||
              (x === 6 && y === 10) ||
              (x === 7 && y === 11) ||
              (x === 12 && y === 12) ||
              (x === 10 && y === 8)
            const base = speck ? (rand() > 0.4 ? '#ff3b3b' : '#b91c1c') : '#343746'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 16)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      118,
    ),

    lanternSide: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const iron = y <= 2 || y >= 13 || x <= 2 || x >= 13
            const core = x >= 6 && x <= 9 && y >= 5 && y <= 10
            const base = iron ? '#272a35' : core ? '#fffbeb' : '#f59e0b'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 10)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      119,
    ),

    windowGlass: createPixelCanvasTexture(
      16,
      (ctx) => {
        ctx.clearRect(0, 0, 16, 16)
        ctx.fillStyle = 'rgba(125, 195, 245, 0.24)'
        ctx.fillRect(0, 0, 16, 16)
        ctx.fillStyle = '#262936'
        ctx.fillRect(0, 0, 16, 1)
        ctx.fillRect(0, 15, 16, 1)
        ctx.fillRect(0, 0, 1, 16)
        ctx.fillRect(15, 0, 1, 16)
        ctx.fillRect(7, 0, 2, 16)
        ctx.fillRect(0, 7, 16, 2)
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'
        ctx.fillRect(2, 2, 2, 1)
        ctx.fillRect(2, 3, 1, 2)
        ctx.fillRect(10, 10, 2, 1)
      },
      120,
    ),

    grassTop: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const moss = rand() > 0.82 ? '#3a6b35' : '#2b502a'
            ctx.fillStyle = tintHex(moss, (rand() - 0.5) * 18)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      121,
    ),

    pineLeaves: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const base = rand() > 0.5 ? '#1f4433' : '#173528'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 16)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      122,
    ),

    hazardPlanks: createPixelCanvasTexture(
      16,
      (ctx, rand) => {
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 16; x++) {
            const stripe = ((x + y) >> 2) % 2 === 0
            const base = stripe ? '#d97706' : '#292524'
            ctx.fillStyle = tintHex(base, (rand() - 0.5) * 12)
            ctx.fillRect(x, y, 1, 1)
          }
        }
      },
      123,
    ),

    lecternBook: createPixelCanvasTexture(
      16,
      (ctx) => {
        ctx.fillStyle = '#5c1d24'
        ctx.fillRect(0, 0, 16, 16)
        ctx.fillStyle = '#f4ebd0'
        ctx.fillRect(1, 2, 6, 12)
        ctx.fillRect(9, 2, 6, 12)
        ctx.fillStyle = '#c8a96a'
        ctx.fillRect(7, 1, 2, 14)
        ctx.fillStyle = '#4a3f35'
        for (let row = 4; row <= 11; row += 2) {
          ctx.fillRect(2, row, 4, 1)
          ctx.fillRect(10, row, 4, 1)
        }
        const tabColors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b']
        tabColors.forEach((c, idx) => {
          ctx.fillStyle = c
          ctx.fillRect(15, 3 + idx * 3, 1, 2)
        })
      },
      124,
    ),
  }

  const repeatCache = new Map<string, THREE.Texture>()

  const repeat = (key: BlockTextureKey, rx: number, ry: number): THREE.Texture => {
    const cleanRx = Math.max(0.25, Math.round(rx * 4) / 4)
    const cleanRy = Math.max(0.25, Math.round(ry * 4) / 4)
    if (cleanRx === 1 && cleanRy === 1) return blocks[key]
    const cacheKey = `${key}:${cleanRx}:${cleanRy}`
    const existing = repeatCache.get(cacheKey)
    if (existing) return existing
    const cloned = blocks[key].clone()
    cloned.wrapS = THREE.RepeatWrapping
    cloned.wrapT = THREE.RepeatWrapping
    cloned.magFilter = THREE.NearestFilter
    cloned.minFilter = THREE.NearestFilter
    cloned.generateMipmaps = false
    cloned.colorSpace = THREE.SRGBColorSpace
    cloned.repeat.set(cleanRx, cleanRy)
    cloned.needsUpdate = true
    repeatCache.set(cacheKey, cloned)
    return cloned
  }

  const dispose = () => {
    for (const cloned of repeatCache.values()) cloned.dispose()
    repeatCache.clear()
    for (const tex of Object.values(blocks)) tex.dispose()
  }

  return { blocks, repeat, dispose }
}

/* ───────────── Mixed EN + CJK Word Wrapping for 3D Canvas Plaques ───────────── */

export function wrapMixedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return ['']
  const tokens = clean.match(
    /[\u3400-\u9fff\uf900-\ufaff\u3000-\u303f\uff00-\uffef]|[^\s\u3400-\u9fff\uf900-\ufaff]+|\s+/g,
  ) ?? [clean]
  const lines: string[] = []
  let current = ''

  for (const tok of tokens) {
    if (!current && /^\s+$/.test(tok)) continue
    const next = current + tok
    if (ctx.measureText(next).width <= maxWidth || !current) {
      current = next
    } else {
      lines.push(current.trimEnd())
      if (lines.length >= maxLines) {
        const last = lines[lines.length - 1]
        lines[lines.length - 1] = last.length > 2 ? `${last.slice(0, -1)}…` : `${last}…`
        return lines
      }
      current = tok.trimStart()
    }
  }
  if (current.trim()) lines.push(current.trimEnd())
  return lines.slice(0, maxLines)
}

export interface PlaqueOptions {
  badge?: string
  title: string
  subtitle?: string
  hint?: string
  accent?: string
  theme?: 'oak' | 'slate'
  width?: number
  height?: number
}

/** Crisp 3D plaque texture (bilingual EN/中文 safe, zero external font files required). */
export function createPlaqueTexture(opts: PlaqueOptions): THREE.CanvasTexture {
  const width = opts.width ?? 512
  const height = opts.height ?? 192
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const isOak = opts.theme === 'oak'
    const bg = isOak ? '#5b3c20' : '#181b26'
    const innerBg = isOak ? '#76502d' : '#222636'
    const border = opts.accent ?? (isOak ? '#d9a441' : '#f59e0b')

    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)

    ctx.fillStyle = innerBg
    ctx.fillRect(8, 8, width - 16, height - 16)

    ctx.strokeStyle = border
    ctx.lineWidth = 4
    ctx.strokeRect(10, 10, width - 20, height - 20)

    ctx.fillStyle = border
    const rivet = 8
    ctx.fillRect(14, 14, rivet, rivet)
    ctx.fillRect(width - 14 - rivet, 14, rivet, rivet)
    ctx.fillRect(14, height - 14 - rivet, rivet, rivet)
    ctx.fillRect(width - 14 - rivet, height - 14 - rivet, rivet, rivet)

    let cursorY = 36
    if (opts.badge) {
      ctx.font = '700 18px "Silkscreen", "Press Start 2P", "Noto Sans SC", monospace'
      const badgeW = Math.min(width - 64, ctx.measureText(opts.badge).width + 24)
      ctx.fillStyle = border
      ctx.fillRect((width - badgeW) / 2, 22, badgeW, 28)
      ctx.fillStyle = '#11131a'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(opts.badge, width / 2, 36)
      cursorY = 74
    } else {
      cursorY = 52
    }

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = isOak ? '#fff7e0' : '#f8fafc'
    ctx.font = '700 28px "Noto Sans SC", "Inter", "Silkscreen", sans-serif'
    const titleLines = wrapMixedText(ctx, opts.title, width - 56, 2)
    for (const line of titleLines) {
      ctx.fillText(line, width / 2, cursorY)
      cursorY += 34
    }

    if (opts.subtitle) {
      ctx.fillStyle = isOak ? '#f3d9a4' : '#cbd5e1'
      ctx.font = '500 20px "Noto Sans SC", "Inter", sans-serif'
      const subLines = wrapMixedText(ctx, opts.subtitle, width - 60, 2)
      for (const line of subLines) {
        ctx.fillText(line, width / 2, cursorY + 4)
        cursorY += 25
      }
    }

    if (opts.hint) {
      ctx.fillStyle = border
      ctx.font = '700 17px "Silkscreen", "Noto Sans SC", monospace'
      ctx.fillText(opts.hint, width / 2, height - 26)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.minFilter = THREE.LinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

/** Wooden Guestbook Sign Card (`留言告示牌`) rendered onto a crisp oak board texture. */
export function createGuestbookSignTexture(sign: Sign): THREE.CanvasTexture {
  const width = 320
  const height = 176
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')

  if (ctx) {
    ctx.fillStyle = '#8b6334'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#a37740'
    ctx.fillRect(6, 6, width - 12, height - 12)
    ctx.fillStyle = '#966c39'
    for (let y = 28; y < height - 12; y += 36) {
      ctx.fillRect(6, y, width - 12, 3)
    }
    ctx.strokeStyle = '#53381a'
    ctx.lineWidth = 4
    ctx.strokeRect(4, 4, width - 8, height - 8)

    ctx.fillStyle = '#e6b84c'
    ctx.fillRect(12, 12, 6, 6)
    ctx.fillRect(width - 18, 12, 6, 6)

    ctx.fillStyle = '#1e1308'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = '600 19px "Noto Sans SC", "Inter", sans-serif'
    const lines = wrapMixedText(ctx, `“${sign.message}”`, width - 38, 3)
    let y = lines.length === 1 ? 72 : lines.length === 2 ? 58 : 46
    for (const line of lines) {
      ctx.fillText(line, width / 2, y)
      y += 26
    }

    const shortDate = sign.createdAt ? sign.createdAt.slice(0, 10) : ''
    ctx.fillStyle = '#3c240e'
    ctx.font = '700 15px "Silkscreen", "Noto Sans SC", monospace'
    const footer = shortDate ? `— ${sign.author} · ${shortDate}` : `— ${sign.author}`
    ctx.fillText(footer.slice(0, 32), width / 2, height - 24)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.ClampToEdgeWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

/** High-contrast Redstone Engineering Terminal Screen for each Basement Project Bay. */
export function drawBayTerminalCanvas(
  canvas: HTMLCanvasElement,
  project: Project,
  locale: Locale,
  interactHint: string,
  coverImage?: HTMLImageElement | null,
): void {
  const width = 640
  const height = 400
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const accent = project.tabColor || '#ef4444'

  ctx.fillStyle = '#0d1018'
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)'
  ctx.lineWidth = 1
  for (let x = 24; x < width; x += 32) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = 24; y < height; y += 32) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  ctx.strokeStyle = accent
  ctx.lineWidth = 5
  ctx.strokeRect(8, 8, width - 16, height - 16)

  ctx.fillStyle = accent
  ctx.fillRect(14, 14, width - 28, 42)
  ctx.fillStyle = '#0b0d13'
  ctx.font = '700 20px "Silkscreen", "Press Start 2P", "Noto Sans SC", monospace'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  const headerLabel = `BAY ${project.chapter} · ${t(project.shortTitle, locale).toUpperCase()}`
  ctx.fillText(headerLabel.slice(0, 38), 26, 35)

  const hasPreview = !!(coverImage && coverImage.complete && coverImage.naturalWidth > 0)
  const textMaxW = hasPreview ? 344 : width - 56

  ctx.fillStyle = '#f8fafc'
  ctx.font = '700 27px "Noto Sans SC", "Inter", sans-serif'
  const titleLines = wrapMixedText(ctx, t(project.title, locale), textMaxW, 2)
  let y = 88
  for (const line of titleLines) {
    ctx.fillText(line, 26, y)
    y += 33
  }

  ctx.fillStyle = '#cbd5e1'
  ctx.font = '500 18px "Noto Sans SC", "Inter", sans-serif'
  const tagLines = wrapMixedText(ctx, t(project.tagline, locale), textMaxW, 3)
  y += 4
  for (const line of tagLines) {
    ctx.fillText(line, 26, y)
    y += 24
  }

  if (hasPreview && coverImage) {
    const imgX = 392
    const imgY = 72
    const imgW = 224
    const imgH = 156
    ctx.fillStyle = '#161b28'
    ctx.fillRect(imgX - 3, imgY - 3, imgW + 6, imgH + 6)
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.strokeRect(imgX - 3, imgY - 3, imgW + 6, imgH + 6)

    const scale = Math.min(imgW / coverImage.naturalWidth, imgH / coverImage.naturalHeight)
    const drawW = coverImage.naturalWidth * scale
    const drawH = coverImage.naturalHeight * scale
    ctx.drawImage(coverImage, imgX + (imgW - drawW) / 2, imgY + (imgH - drawH) / 2, drawW, drawH)
  }

  const metrics = project.metrics.slice(0, 3)
  if (metrics.length > 0) {
    const metricY = 250
    const cardW = Math.floor((width - 52 - (metrics.length - 1) * 12) / metrics.length)
    metrics.forEach((m, idx) => {
      const mx = 26 + idx * (cardW + 12)
      ctx.fillStyle = 'rgba(30, 41, 59, 0.85)'
      ctx.fillRect(mx, metricY, cardW, 58)
      ctx.strokeStyle = accent
      ctx.lineWidth = 1.5
      ctx.strokeRect(mx, metricY, cardW, 58)

      ctx.fillStyle = accent
      ctx.font = '700 20px "Silkscreen", "Inter", monospace'
      ctx.fillText(m.value.slice(0, 14), mx + 12, metricY + 21)

      ctx.fillStyle = '#e2e8f0'
      ctx.font = '500 14px "Noto Sans SC", "Inter", sans-serif'
      const mLabel = wrapMixedText(ctx, t(m.label, locale), cardW - 20, 1)[0] ?? ''
      ctx.fillText(mLabel, mx + 12, metricY + 43)
    })
  }

  let chipX = 26
  const chipY = 326
  ctx.font = '600 14px "Inter", "Noto Sans SC", monospace'
  for (const badge of project.stack.slice(0, 6)) {
    const bw = ctx.measureText(badge).width + 18
    if (chipX + bw > width - 26) break
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(chipX, chipY, bw, 26)
    ctx.fillStyle = '#94a3b8'
    ctx.fillText(badge, chipX + 9, chipY + 13)
    chipX += bw + 8
  }

  ctx.fillStyle = accent
  ctx.textAlign = 'center'
  ctx.font = '700 16px "Silkscreen", "Noto Sans SC", monospace'
  ctx.fillText(interactHint, width / 2, height - 24)
}
