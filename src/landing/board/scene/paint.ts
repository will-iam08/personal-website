/**
 * Rasterises a board layout (../layout.ts) into the renderer's textures with Canvas 2D (OffscreenCanvas in the worker,
 * a plain canvas inline). Board units map to texels with one uniform scale (both layouts are 2:1 / 1:2, so the POT
 * textures are undistorted).
 *   A (RGB, mipmapped):  R copper · G solder-mask opening (exposed finish; without copper it is a passive's body) · B silkscreen
 *   B (RGB, no mipmaps): R flow along the net 0..1 · G net id ((id + 1) × 8) · B drill holes
 *   N (32 × 1):          per net: R boot delay / 3 s · G travel time / 3 s
 * B's traces are drawn wider than the copper so the glow can bloom a little past the trace edge.
 */
import type { Built, Net, Pt, Rect } from '../layout'
import { SPEED } from '../layout'

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D
type AnyCanvas = OffscreenCanvas | HTMLCanvasElement

export const BOOT_MAX = 3

function canvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

/** deterministic PRNG so the board is identical on every load */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Painted {
  a: AnyCanvas
  b: AnyCanvas
  n: Uint8Array
  w: number
  h: number
}

/** pads of a chip body: n per side on the given sides, pointing outward */
function chipPads(r: Rect, sides: string, n: number, len: number, fill: (x: number, y: number, w: number, h: number) => void) {
  const pitchX = r.w / (n + 1)
  const pitchY = r.h / (n + 1)
  for (let i = 1; i <= n; i++) {
    if (sides.includes('t')) fill(r.x + pitchX * i - pitchX * 0.28, r.y - len, pitchX * 0.56, len + 6)
    if (sides.includes('b')) fill(r.x + pitchX * i - pitchX * 0.28, r.y + r.h - 6, pitchX * 0.56, len + 6)
    if (sides.includes('l')) fill(r.x - len, r.y + pitchY * i - pitchY * 0.28, len + 6, pitchY * 0.56)
    if (sides.includes('r')) fill(r.x + r.w - 6, r.y + pitchY * i - pitchY * 0.28, len + 6, pitchY * 0.56)
  }
}

/** the three stacked memory chips (also used by the DOM overlay) */
export function memChips(r: Rect): Rect[] {
  const gap = r.h * 0.1
  const h = (r.h - gap * 2) / 3
  return [0, 1, 2].map((i) => ({ x: r.x + r.w * 0.12, y: r.y + i * (h + gap), w: r.w * 0.76, h }))
}

/** the IC row's chips (one per skill group; the DOM overlay uses the same rects) */
export function icChips(r: Rect, n = 4): Rect[] {
  const gap = r.w * 0.06
  const w = (r.w - gap * (n - 1)) / n
  const s = Math.min(w, r.h)
  return Array.from({ length: n }, (_, i) => ({ x: r.x + i * (w + gap) + (w - s) / 2, y: r.y, w: s, h: r.h }))
}

export function paintBoard(L: Built, texW: number): Painted {
  const sc = texW / L.W
  const texH = Math.round(L.H * sc)
  const A = canvas(texW, texH)
  const B = canvas(texW, texH)
  const a = A.getContext('2d') as Ctx
  const b = B.getContext('2d') as Ctx
  for (const c of [a, b]) {
    c.fillStyle = '#000'
    c.fillRect(0, 0, texW, texH)
    c.setTransform(sc, 0, 0, sc, 0, 0)
    c.globalCompositeOperation = 'lighter'
    c.lineCap = 'round'
    c.lineJoin = 'round'
  }
  const R = '#ff0000'
  const G = '#00ff00'
  const Bl = '#0000ff'
  const pad = (x: number, y: number, w: number, h: number) => {
    a.fillStyle = '#ffff00' // copper + opening
    a.fillRect(x, y, w, h)
  }
  const round = (x: number, y: number, r: number, color: string, ctx: Ctx = a) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const drill = (x: number, y: number, r: number) => round(x, y, r, Bl, b)
  const silkRect = (r: Rect, m = 12, wd = 2.2) => {
    a.strokeStyle = Bl
    a.lineWidth = wd
    a.strokeRect(r.x - m, r.y - m, r.w + m * 2, r.h + m * 2)
  }
  const silkDot = (x: number, y: number) => round(x, y, 5, Bl)
  const C = L.comps
  const rand = rng(L.id === 'wide' ? 7 : 11)

  // ---- nets: copper on A, flow + id (wider) on B ----
  const nets = L.nets
  const occupied: { pts: Pt[]; w: number }[] = []
  for (const n of nets) drawNet(n)
  function drawNet(n: Net) {
    a.strokeStyle = R
    a.lineWidth = n.w
    for (const s of n.segs) {
      a.beginPath()
      s.pts.forEach((p, i) => (i ? a.lineTo(p[0], p[1]) : a.moveTo(p[0], p[1])))
      a.stroke()
      occupied.push({ pts: s.pts, w: n.w })
    }
    // B: each segment gets a gradient that encodes the flow coordinate; the id is constant
    b.globalCompositeOperation = 'source-over'
    b.lineWidth = n.w + 18
    const id = Math.min(255, (n.id + 1) * 8)
    for (const s of n.segs) {
      let acc = s.s0
      for (let i = 1; i < s.pts.length; i++) {
        const [ax, ay] = s.pts[i - 1]
        const [bx, by] = s.pts[i]
        const L2 = Math.hypot(bx - ax, by - ay)
        const f0 = Math.round((acc / n.length) * 255)
        const f1 = Math.round(((acc + L2) / n.length) * 255)
        const g = b.createLinearGradient(ax, ay, bx, by)
        g.addColorStop(0, `rgb(${f0},${id},0)`)
        g.addColorStop(1, `rgb(${f1},${id},0)`)
        b.strokeStyle = g
        b.beginPath()
        b.moveTo(ax, ay)
        b.lineTo(bx, by)
        b.stroke()
        acc += L2
      }
    }
    b.globalCompositeOperation = 'lighter'
    // via at the far end of longer power nets, like a layer change near the load
    if (n.from === 'pwr' && n.length > 300) {
      const last = n.segs[0].pts[n.segs[0].pts.length - 1]
      const prev = n.segs[0].pts[n.segs[0].pts.length - 2]
      const k = 44 / Math.hypot(last[0] - prev[0], last[1] - prev[1])
      const vx = last[0] + (prev[0] - last[0]) * k
      const vy = last[1] + (prev[1] - last[1]) * k
      round(vx, vy, n.w * 0.95, R)
      drill(vx, vy, n.w * 0.42)
    }
  }

  // ---- footprints ----
  // MCU: QFN, 14 pads a side, exposed pad under the body
  chipPads(C.mcu, 'tlbr', 14, 22, pad)
  silkRect(C.mcu, 34)
  silkDot(C.mcu.x - 26, C.mcu.y - 26)
  // memory stack: three SOIC-8s
  for (const m of memChips(C.mem)) {
    chipPads(m, 'lr', 4, 22, pad)
    silkRect(m, 24, 2)
    silkDot(m.x - 22, m.y - 8)
  }
  // IC row: four small QFNs in sockets
  for (const c of icChips(C.ics)) {
    chipPads(c, 'tlbr', 5, 14, pad)
    silkRect(c, 20, 2)
  }
  // EEPROM: SOIC-8
  chipPads(C.eeprom, 'lr', 4, 22, pad)
  silkRect(C.eeprom, 30)
  silkDot(C.eeprom.x - 24, C.eeprom.y - 10)
  // expansion header: 2 × 10 through-hole, first pad square
  {
    const r = C.hdr
    const n = 10
    const px = r.w / n
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 2; j++) {
        const x = r.x + px * (i + 0.5)
        const y = r.y + r.h * (j ? 0.72 : 0.28)
        if (i === 0 && j === 0) pad(x - 13, y - 13, 26, 26)
        else round(x, y, 13, '#ffff00')
        drill(x, y, 6)
      }
    silkRect(r, 10)
  }
  // USB-C receptacle: signal pads + four shell tabs
  {
    const r = C.usb
    for (let i = 0; i < 12; i++) pad(r.x - 34, r.y + r.h * 0.18 + i * (r.h * 0.64) / 11 - 3, 30, 6)
    for (const [x, y] of [[r.x + 18, r.y + 6], [r.x + 18, r.y + r.h - 6], [r.x + 70, r.y + 6], [r.x + 70, r.y + r.h - 6]]) {
      round(x, y, 14, '#ffff00')
      drill(x, y, 7)
    }
  }
  // test points: ring pads
  for (const t of [C.tp1, C.tp2]) {
    const cx = t.x + t.w / 2
    const cy = t.y + t.h / 2
    round(cx, cy, t.w / 2, '#ffff00')
    drill(cx, cy, t.w * 0.14)
    a.strokeStyle = Bl
    a.lineWidth = 3
    a.beginPath()
    a.arc(cx, cy, t.w / 2 + 12, 0, Math.PI * 2)
    a.stroke()
  }
  // lab link connector: a 2 × 6 pad field and two mounting pegs
  {
    const r = C.port
    for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) pad(r.x + 24 + i * ((r.w - 48) / 5) - 6, r.y + (j ? r.h - 4 : -10), 12, 14)
    for (const x of [r.x - 10, r.x + r.w + 10]) {
      round(x, r.y + r.h / 2, 13, '#ffff00')
      drill(x, r.y + r.h / 2, 7)
    }
    silkRect(r, 22)
  }
  // power block: switch (4 pads), LED (2 pads), regulator (SOT-223), input/output caps
  {
    const r = C.pwr
    const sx = r.x + 20
    for (const [x, y] of [[sx, r.y + 40], [sx + 56, r.y + 40], [sx, r.y + 128], [sx + 56, r.y + 128]]) pad(x - 9, y - 9, 18, 18)
    pad(r.x + 108, r.y + 22, 16, 14)
    pad(r.x + 108, r.y + 46, 16, 14)
    const rx = r.x + 150
    pad(rx, r.y + 30, 70, 34) // tab
    for (let i = 0; i < 3; i++) pad(rx + 4 + i * 24, r.y + 120, 14, 30)
    // electrolytic-free design: two 0805 ceramics
    for (const [x, y] of [[r.x + 110, r.y + 120], [r.x + 110, r.y + 150]]) {
      pad(x - 14, y - 7, 10, 14)
      pad(x + 4, y - 7, 10, 14)
      a.fillStyle = G
      a.fillRect(x - 4, y - 7, 8, 14)
    }
    silkRect(r, 8)
  }
  // console: a display module on a 4-pin header at its top
  {
    const r = C.console
    for (let i = 0; i < 4; i++) {
      const x = r.x + r.w * 0.36 + i * 26
      round(x, r.y - 22, 9, '#ffff00')
      drill(x, r.y - 22, 4)
    }
    silkRect(r, 10)
  }
  // name block: silkscreen corner brackets
  {
    const r = C.name
    a.strokeStyle = Bl
    a.lineWidth = 3
    const k = 34
    const m = 6
    for (const [x, y, dx, dy] of [[r.x - m, r.y - m, 1, 1], [r.x + r.w + m, r.y - m, -1, 1], [r.x - m, r.y + r.h + m, 1, -1], [r.x + r.w + m, r.y + r.h + m, -1, -1]]) {
      a.beginPath()
      a.moveTo(x + dx * k, y)
      a.lineTo(x, y)
      a.lineTo(x, y + dy * k)
      a.stroke()
    }
  }
  // decoupling caps (0402) next to the chips
  const caps: Pt[] = []
  const nearChip = (r: Rect, k: number) => {
    for (let i = 0; i < k; i++) caps.push([r.x + r.w + 46 + (i % 2) * 26, r.y + 20 + i * 30])
  }
  nearChip(C.mcu, 3)
  nearChip(C.eeprom, 2)
  for (const [x, y] of caps) {
    if (x > L.W - 40 || y > L.H - 40) continue
    pad(x - 9, y - 5, 6, 10)
    pad(x + 3, y - 5, 6, 10)
    a.fillStyle = G
    a.fillRect(x - 3, y - 5, 6, 10)
  }
  // mounting holes and fiducials
  for (const [x, y] of L.holes) {
    round(x, y, 30, '#ffff00')
    drill(x, y, 17)
  }
  for (const [x, y] of L.fids) {
    round(x, y, 7, '#ffff00')
    a.strokeStyle = Bl
    a.lineWidth = 2
    a.beginPath()
    a.arc(x, y, 18, 0, Math.PI * 2)
    a.stroke()
  }

  // ---- stitching vias in the empty areas (tented: copper ring + drill under the mask) ----
  const keepOut: Rect[] = Object.values(C).map((r) => ({ x: r.x - 60, y: r.y - 60, w: r.w + 120, h: r.h + 120 }))
  const clear = (x: number, y: number) => {
    if (x < 70 || y < 70 || x > L.W - 70 || y > L.H - 70) return false
    if (keepOut.some((r) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h)) return false
    for (const o of occupied) {
      for (let i = 1; i < o.pts.length; i++) {
        const [ax, ay] = o.pts[i - 1]
        const [bx, by] = o.pts[i]
        const dx = bx - ax
        const dy = by - ay
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < 34 + o.w) return false
      }
    }
    return true
  }
  const step = 56
  for (let y = 80; y < L.H - 60; y += step)
    for (let x = 80 + ((y / step) % 2) * (step / 2); x < L.W - 60; x += step) {
      if (rand() < 0.55) continue
      if (!clear(x, y)) continue
      round(x, y, 8, R)
      drill(x, y, 3.6)
    }

  // ---- net table ----
  const N = new Uint8Array(32 * 4)
  for (const n of nets) {
    if (n.id >= 31) break
    const i = (n.id + 1) * 4
    N[i] = Math.round(Math.min(1, n.delay / BOOT_MAX) * 255)
    N[i + 1] = Math.round(Math.min(1, n.length / SPEED / BOOT_MAX) * 255)
    N[i + 3] = 255
  }
  return { a: A, b: B, n: N, w: texW, h: texH }
}
