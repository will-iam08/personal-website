/**
 * Original procedural pixel art for the UI (no external assets).
 * Everything is drawn on tiny canvases and exposed as data-URLs rendered with `image-rendering: pixelated`.
 */

type Ctx = CanvasRenderingContext2D

function make(w: number, h: number, draw: (g: Ctx) => void): string {
  if (typeof document === 'undefined') return ''
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return ''
  g.imageSmoothingEnabled = false
  draw(g)
  return c.toDataURL('image/png')
}

/** Tiny seeded PRNG so textures are identical on every load. */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const cache = new Map<string, string>()
function memo(key: string, f: () => string) {
  let v = cache.get(key)
  if (v === undefined) {
    v = f()
    cache.set(key, v)
  }
  return v
}

/* ───────── block-style tiles (16×16) ───────── */

export function dirtTile(): string {
  return memo('dirt', () =>
    make(16, 16, (g) => {
      const r = rng(7)
      const shades = ['#5b4129', '#6b4b2f', '#7a5638', '#4a3320', '#8a6341']
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          g.fillStyle = shades[Math.floor(r() * r() * shades.length)]
          g.fillRect(x, y, 1, 1)
        }
    }),
  )
}

export function planksTile(): string {
  return memo('planks', () =>
    make(16, 16, (g) => {
      const r = rng(21)
      const base = ['#b8945f', '#c19a62', '#a98550', '#b08a55']
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          g.fillStyle = base[Math.floor(r() * base.length)]
          g.fillRect(x, y, 1, 1)
        }
      // board seams every 4 rows + staggered end joints
      g.fillStyle = '#6f5430'
      for (const y of [3, 7, 11, 15]) g.fillRect(0, y, 16, 1)
      g.fillRect(5, 0, 1, 3)
      g.fillRect(11, 4, 1, 3)
      g.fillRect(3, 8, 1, 3)
      g.fillRect(9, 12, 1, 3)
    }),
  )
}

export function stoneTile(): string {
  return memo('stone', () =>
    make(16, 16, (g) => {
      const r = rng(99)
      const shades = ['#7d7d7d', '#8a8a8a', '#757575', '#939393', '#6c6c6c']
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          g.fillStyle = shades[Math.floor(r() * shades.length)]
          g.fillRect(x, y, 1, 1)
        }
    }),
  )
}

/** Parchment page texture (32×32) — gentle fibre noise on a warm base. */
export function parchmentTile(): string {
  return memo('parchment', () =>
    make(32, 32, (g) => {
      const r = rng(5)
      const shades = ['#f1e4bd', '#ecdcb0', '#f4e9c8', '#e9d8a9']
      for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++) {
          g.fillStyle = shades[Math.floor(r() * r() * shades.length)]
          g.fillRect(x, y, 1, 1)
        }
    }),
  )
}

/* ───────── "WILLIAM LI" stone-block logo ───────── */

const GLYPHS: Record<string, string[]> = {
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  ' ': ['000', '000', '000', '000', '000', '000', '000'],
}

export interface LogoImage {
  url: string
  width: number
  height: number
}

/** Chunky stone letters with bevel + drop shadow, one block per pixel. Original lettering, not any game's logo. */
export function logoImage(text: string, cell = 8): LogoImage {
  const key = `${text}:${cell}`
  let v = logoCache.get(key)
  if (!v) {
    v = drawLogo(text, cell)
    logoCache.set(key, v)
  }
  return v
}
const logoCache = new Map<string, LogoImage>()

function drawLogo(text: string, cell: number): LogoImage {
  const chars = [...text.toUpperCase()].filter((c) => GLYPHS[c])
  const gap = 1
  const cols = chars.reduce((n, c) => n + GLYPHS[c][0].length + gap, 0) - gap
  const pad = 2 // room for drop shadow (in cells)
  const w = (cols + pad) * cell
  const h = (7 + pad) * cell
  const url = make(w, h, (g) => {
    const r = rng(1234)
    const stone = ['#8b8b8b', '#7f7f7f', '#979797', '#757575', '#868686']
    let cx = 0
    const cells: [number, number][] = []
    for (const ch of chars) {
      const gl = GLYPHS[ch]
      gl.forEach((row, y) => [...row].forEach((v, x) => v === '1' && cells.push([cx + x, y])))
      cx += gl[0].length + gap
    }
    const on = new Set(cells.map(([x, y]) => `${x},${y}`))
    // drop shadow
    g.fillStyle = '#2b2b2b'
    for (const [x, y] of cells) g.fillRect((x + 1) * cell + cell / 2, (y + 1) * cell, cell, cell)
    for (const [x, y] of cells) {
      const px = x * cell
      const py = y * cell
      // 4×4 stone speckle per cell (cell is 8px → 2px texels)
      const t = cell / 4
      for (let ty = 0; ty < 4; ty++)
        for (let tx = 0; tx < 4; tx++) {
          g.fillStyle = stone[Math.floor(r() * stone.length)]
          g.fillRect(px + tx * t, py + ty * t, t, t)
        }
      // bevel only where the neighbour cell is empty
      if (!on.has(`${x},${y - 1}`)) {
        g.fillStyle = '#c9c9c9'
        g.fillRect(px, py, cell, t)
      }
      if (!on.has(`${x - 1},${y}`)) {
        g.fillStyle = '#b4b4b4'
        g.fillRect(px, py, t, cell)
      }
      if (!on.has(`${x},${y + 1}`)) {
        g.fillStyle = '#4d4d4d'
        g.fillRect(px, py + cell - t, cell, t)
      }
      if (!on.has(`${x + 1},${y}`)) {
        g.fillStyle = '#5d5d5d'
        g.fillRect(px + cell - t, py, t, cell)
      }
      // dark outline on exposed edges
      g.fillStyle = '#1c1c1c'
      if (!on.has(`${x},${y - 1}`)) g.fillRect(px, py - 1, cell, 1)
      if (!on.has(`${x},${y + 1}`)) g.fillRect(px, py + cell, cell, 1)
      if (!on.has(`${x - 1},${y}`)) g.fillRect(px - 1, py, 1, cell)
      if (!on.has(`${x + 1},${y}`)) g.fillRect(px + cell, py, 1, cell)
    }
  })
  return { url, width: w, height: h }
}

/* ───────── page-turn arrows ───────── */

const ARROW = [
  '.....kk..........',
  '.....kGk.........',
  '.....kGGk........',
  'kkkkkkGGGk.......',
  'kGGGGGGGGGk......',
  'kGGGGGGGGGGk.....',
  'kGGGGGGGGGGGk....',
  'kGGGGGGGGGGk.....',
  'kGGGGGGGGGk......',
  'kkkkkkGGGk.......',
  '.....kGGk........',
  '.....kGk.........',
  '.....kk..........',
]

// source art points right; 'prev' mirrors it
export function arrowImage(dir: 'prev' | 'next', hover = false): string {
  return memo(`arrow:${dir}:${hover}`, () =>
    make(16, 13, (g) => {
      const pal: Record<string, string> = { k: '#1a1a1a', G: hover ? '#9be85a' : '#5fbf3a' }
      ARROW.forEach((row, y) =>
        [...row.slice(0, 16)].forEach((c, x) => {
          const col = pal[c]
          if (!col) return
          g.fillStyle = col
          g.fillRect(dir === 'prev' ? 15 - x : x, y, 1, 1)
        }),
      )
    }),
  )
}

/* ───────── hotbar item icons (16×16) ───────── */

export type IconName = 'book' | 'paper' | 'compass' | 'sign' | 'feather' | 'globe' | 'eye' | 'note' | 'door'

function px(g: Ctx, x: number, y: number, c: string, w = 1, h = 1) {
  g.fillStyle = c
  g.fillRect(x, y, w, h)
}
function disc(g: Ctx, cx: number, cy: number, r: number, c: string) {
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.6) px(g, Math.round(cx + x), Math.round(cy + y), c)
}

const ICONS: Record<IconName, (g: Ctx) => void> = {
  // Book & quill style: brown cover, gold bands, page edge
  book(g) {
    px(g, 3, 1, '#1a1a1a', 10, 14)
    px(g, 4, 2, '#5a3a1a', 8, 11)
    px(g, 5, 2, '#8a5a2b', 6, 11)
    px(g, 4, 2, '#a8723a', 1, 11)
    px(g, 6, 4, '#d4a73c', 4, 1)
    px(g, 6, 6, '#d4a73c', 4, 1)
    px(g, 6, 8, '#d4a73c', 3, 1)
    px(g, 4, 13, '#efe3c2', 8, 1)
    px(g, 4, 14, '#c9b987', 8, 1)
    px(g, 11, 2, '#c4261f', 1, 4)
  },
  paper(g) {
    px(g, 3, 1, '#1a1a1a', 10, 14)
    px(g, 4, 2, '#f4f4f4', 8, 12)
    px(g, 10, 1, '#1a1a1a', 3, 3)
    px(g, 10, 2, '#cfcfcf', 2, 2)
    for (const y of [4, 6, 8, 10]) px(g, 5, y, '#3b3b3b', y === 4 ? 4 : 6, 1)
    px(g, 5, 12, '#c4261f', 3, 1)
  },
  // Compass: gold rim, red/white needle
  compass(g) {
    disc(g, 8, 8, 7, '#1a1a1a')
    disc(g, 8, 8, 6, '#c79a1f')
    disc(g, 8, 8, 5, '#e9e2cc')
    for (let i = 0; i < 5; i++) px(g, 8 + i - 1, 8 - i + 1, '#c4261f', 1, 1)
    for (let i = 0; i < 4; i++) px(g, 7 - i, 9 + i, '#3b3b3b', 1, 1)
    px(g, 8, 8, '#1a1a1a')
    px(g, 8, 3, '#1a1a1a')
  },
  sign(g) {
    px(g, 1, 2, '#1a1a1a', 14, 9)
    px(g, 2, 3, '#b8945f', 12, 7)
    px(g, 2, 3, '#d1ab75', 12, 1)
    px(g, 2, 9, '#8a6a3a', 12, 1)
    px(g, 4, 5, '#3b2a18', 8, 1)
    px(g, 4, 7, '#3b2a18', 6, 1)
    px(g, 7, 11, '#1a1a1a', 2, 4)
    px(g, 7, 11, '#6b4a2f', 1, 4)
  },
  // Feather quill
  feather(g) {
    for (let i = 0; i < 11; i++) {
      px(g, 12 - i, 2 + i, '#1a1a1a')
      px(g, 11 - i, 2 + i, '#f4f4f4')
      px(g, 10 - i, 2 + i, '#cfd6e2')
      px(g, 13 - i, 2 + i, '#1a1a1a')
    }
    px(g, 11, 2, '#f4f4f4', 3, 1)
    px(g, 3, 13, '#1a1a1a', 2, 2)
    px(g, 2, 14, '#6b4a2f', 2, 2)
  },
  globe(g) {
    disc(g, 8, 8, 7, '#1a1a1a')
    disc(g, 8, 8, 6, '#2f6fd1')
    // continents
    for (const [x, y, w, h] of [[5, 4, 3, 2], [4, 6, 3, 3], [9, 7, 3, 3], [10, 4, 2, 2], [8, 10, 2, 2]] as const) px(g, x, y, '#3fae4a', w, h)
    px(g, 5, 4, '#5fd36a', 1, 1)
    px(g, 6, 3, '#9ec9ff', 2, 1)
  },
  eye(g) {
    px(g, 1, 6, '#1a1a1a', 14, 4)
    px(g, 3, 4, '#1a1a1a', 10, 8)
    px(g, 5, 3, '#1a1a1a', 6, 10)
    px(g, 3, 5, '#f4f4f4', 10, 6)
    px(g, 4, 5, '#f4f4f4', 8, 6)
    px(g, 6, 5, '#2a8f3f', 4, 6)
    px(g, 7, 6, '#1a1a1a', 2, 4)
    px(g, 6, 5, '#7be08a', 1, 1)
  },
  // Note block: wooden cube with a note
  note(g) {
    px(g, 1, 1, '#1a1a1a', 14, 14)
    px(g, 2, 2, '#8a5a2b', 12, 12)
    px(g, 2, 2, '#a8723a', 12, 1)
    px(g, 2, 13, '#5a3a1a', 12, 1)
    px(g, 7, 4, '#1a1a1a', 1, 6)
    px(g, 8, 4, '#1a1a1a', 3, 1)
    px(g, 10, 5, '#1a1a1a', 1, 1)
    px(g, 5, 9, '#1a1a1a', 3, 3)
    px(g, 5, 9, '#e24a3b', 2, 2)
  },
  door(g) {
    px(g, 3, 1, '#1a1a1a', 10, 14)
    px(g, 4, 2, '#8a5a2b', 8, 12)
    px(g, 4, 2, '#a8723a', 1, 12)
    px(g, 4, 8, '#5a3a1a', 8, 1)
    px(g, 5, 3, '#b98a52', 2, 3)
    px(g, 9, 3, '#b98a52', 2, 3)
    px(g, 5, 10, '#b98a52', 2, 3)
    px(g, 9, 10, '#b98a52', 2, 3)
    px(g, 10, 8, '#e9d37a', 1, 2)
  },
}

export function iconImage(name: IconName): string {
  return memo(`icon:${name}`, () => make(16, 16, (g) => ICONS[name](g)))
}
