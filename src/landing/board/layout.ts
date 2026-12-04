/**
 * Geometry of "The Board" (landing v5): one source of truth shared by the WebGL renderer (./scene/pcbRenderer.ts, which
 * rasterises the copper, pads and drills into textures) and the DOM overlay (./BoardHero.tsx, which places the component
 * bodies, labels, buttons and the invisible trace hit paths at the same coordinates).
 *
 * Two layouts in board units: `wide` (2000 × 1000, desktops and laptops) and `tall` (1000 × 2000, phones and narrow
 * windows). Both aspect ratios are powers of two, so the board textures are POT and get mipmaps (used for the depth of
 * field toward the edges).
 *
 * Nets are drawn PCB style: orthogonal waypoints with 45° chamfers and round ends. A net can branch (a bus with drops):
 * each extra path starts on an earlier one and its flow coordinate continues from that point, so a pulse runs down the
 * bus and splits into the drops. Every net has a boot delay: power nets leave the regulator at t = 0, signal nets leave
 * the MCU when the current reaches it. Component ids double as the navigation targets.
 */

export type CompId = 'name' | 'pwr' | 'mcu' | 'mem' | 'hdr' | 'ics' | 'eeprom' | 'usb' | 'tp1' | 'tp2' | 'port' | 'console'
export type Wave = 'dc' | 'i2c-sda' | 'i2c-scl' | 'spi-sck' | 'spi-data' | 'uart' | 'pwm' | 'usb' | 'lvds'
export type Pt = [number, number]

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface NetDef {
  key: string
  /** the scope readout label */
  label: string
  wave: Wave
  /** trace width, board units */
  w: number
  /** first path starts at the source; later paths branch off earlier ones */
  paths: Pt[][]
  /** component it powers / talks to (lit when the boot current arrives) */
  to?: CompId
  /** the component the current comes from (its arrival time is this net's boot delay) */
  from: 'pwr' | 'mcu' | 'hdr'
}

export interface Layout {
  id: 'wide' | 'tall'
  W: number
  H: number
  comps: Record<CompId, Rect>
  nets: NetDef[]
  /** where the plug rests before it is dragged (board units, plug tip) */
  plugRest: Pt
  /** cable anchor (off the board, on the bench) */
  cableFrom: Pt
  /** silkscreen extras: board title block position */
  title: Pt
  /** mounting holes and fiducials */
  holes: Pt[]
  fids: Pt[]
}

/** corner chamfer (board units) */
const CH = 22

/** cut every inner corner of an orthogonal polyline at 45° */
export function chamfer(pts: Pt[], r = CH): Pt[] {
  if (pts.length < 3) return pts.slice()
  const out: Pt[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1]
    const [bx, by] = pts[i]
    const [cx, cy] = pts[i + 1]
    const l1 = Math.hypot(bx - ax, by - ay)
    const l2 = Math.hypot(cx - bx, cy - by)
    const k = Math.min(r, l1 / 2, l2 / 2)
    out.push([bx - ((bx - ax) / l1) * k, by - ((by - ay) / l1) * k], [bx + ((cx - bx) / l2) * k, by + ((cy - by) / l2) * k])
  }
  out.push(pts[pts.length - 1])
  return out
}

const len = (p: Pt[]) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0)

/** a net with its chamfered paths and the arc length where each path starts (branch points continue the flow) */
export interface Net extends NetDef {
  id: number
  segs: { pts: Pt[]; s0: number }[]
  /** longest arc (board units) */
  length: number
  /** seconds after power-on when the current leaves this net's source */
  delay: number
}

/** boot current speed, board units per second */
export const SPEED = 1500

function arcAt(paths: { pts: Pt[]; s0: number }[], p: Pt): number {
  let best = Infinity
  let arc = 0
  for (const s of paths) {
    let acc = s.s0
    for (let i = 1; i < s.pts.length; i++) {
      const [ax, ay] = s.pts[i - 1]
      const [bx, by] = s.pts[i]
      const dx = bx - ax
      const dy = by - ay
      const L = Math.hypot(dx, dy) || 1
      const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / (L * L)))
      const d = Math.hypot(ax + dx * t - p[0], ay + dy * t - p[1])
      if (d < best) {
        best = d
        arc = acc + L * t
      }
      acc += L
    }
  }
  return arc
}

export interface Built extends Omit<Layout, 'nets'> {
  nets: Net[]
  /** seconds after power-on when each component lights */
  lightAt: Record<CompId, number>
  /** total boot length (s) */
  bootS: number
}

export function build(l: Layout): Built {
  const nets: Net[] = []
  const lightAt = { pwr: 0 } as Record<CompId, number>
  // power nets first (their arrival times set the delays of the signal nets)
  const order = [...l.nets].sort((a, b) => (a.from === 'pwr' ? 0 : a.from === 'mcu' ? 1 : 2) - (b.from === 'pwr' ? 0 : b.from === 'mcu' ? 1 : 2))
  for (const d of order) {
    const segs: { pts: Pt[]; s0: number }[] = []
    for (const raw of d.paths) {
      const pts = chamfer(raw)
      segs.push({ pts, s0: segs.length ? arcAt(segs, raw[0]) : 0 })
    }
    const length = Math.max(...segs.map((s) => s.s0 + len(s.pts)))
    const delay = d.from === 'pwr' ? 0 : (lightAt[d.from] ?? 0.4)
    nets.push({ ...d, id: nets.length, segs, length, delay })
    if (d.to) {
      const at = delay + length / SPEED
      lightAt[d.to] = Math.min(lightAt[d.to] ?? Infinity, at)
    }
  }
  for (const k of Object.keys(l.comps) as CompId[]) lightAt[k] ??= 0.5
  const bootS = Math.max(...nets.map((n) => n.delay + n.length / SPEED))
  return { ...l, nets, lightAt, bootS }
}

/* ------------------------------------------------------------------ wide (desktop) ------------------------------------------------------------------ */

const WIDE: Layout = {
  id: 'wide',
  W: 2000,
  H: 1000,
  comps: {
    name: { x: 120, y: 120, w: 760, h: 380 },
    console: { x: 120, y: 600, w: 520, h: 300 },
    pwr: { x: 720, y: 600, w: 250, h: 170 },
    mcu: { x: 1100, y: 150, w: 240, h: 240 },
    mem: { x: 1520, y: 116, w: 200, h: 300 },
    hdr: { x: 1080, y: 500, w: 360, h: 72 },
    ics: { x: 1470, y: 600, w: 410, h: 84 },
    eeprom: { x: 1090, y: 690, w: 120, h: 76 },
    usb: { x: 1890, y: 372, w: 120, h: 130 },
    tp1: { x: 1250, y: 640, w: 46, h: 46 },
    tp2: { x: 1350, y: 640, w: 46, h: 46 },
    port: { x: 1730, y: 810, w: 170, h: 110 },
  },
  nets: [
    // ---- power, from the regulator ----
    { key: '3v3-mcu', label: '3V3 · 3.30 V DC', wave: 'dc', w: 13, from: 'pwr', to: 'mcu', paths: [[[970, 640], [1040, 640], [1040, 270], [1100, 270]]] },
    { key: '3v3-name', label: 'LED STRIP · PWM 1 kHz', wave: 'pwm', w: 9, from: 'pwr', to: 'name', paths: [[[860, 600], [860, 540], [130, 540]]] },
    { key: '3v3-con', label: 'UART0 TX · 115200 8N1', wave: 'uart', w: 9, from: 'pwr', to: 'console', paths: [[[720, 700], [680, 700], [680, 740], [640, 740]]] },
    { key: '3v3-port', label: 'LINK · LVDS 250 Mb/s', wave: 'lvds', w: 11, from: 'pwr', to: 'port', paths: [[[900, 770], [900, 800], [1640, 800], [1640, 865], [1730, 865]]] },
    // ---- signals, from the MCU ----
    { key: 'spi-sck', label: 'SPI SCK · 20 MHz', wave: 'spi-sck', w: 8, from: 'mcu', to: 'mem', paths: [[[1340, 180], [1470, 180], [1470, 148], [1520, 148]]] },
    { key: 'spi-mosi', label: 'SPI MOSI', wave: 'spi-data', w: 8, from: 'mcu', to: 'mem', paths: [[[1340, 266], [1520, 266]]] },
    { key: 'spi-miso', label: 'SPI MISO', wave: 'spi-data', w: 8, from: 'mcu', to: 'mem', paths: [[[1340, 356], [1470, 356], [1470, 384], [1520, 384]]] },
    { key: 'usb-dp', label: 'USB D+ · 12 Mb/s', wave: 'usb', w: 8, from: 'mcu', to: 'usb', paths: [[[1272, 150], [1272, 70], [1800, 70], [1800, 428], [1890, 428]]] },
    { key: 'usb-dm', label: 'USB D− · 12 Mb/s', wave: 'usb', w: 8, from: 'mcu', to: 'usb', paths: [[[1290, 150], [1290, 88], [1782, 88], [1782, 446], [1890, 446]]] },
    { key: 'gpio-1', label: 'GPIO 12 · PWM 1 kHz', wave: 'pwm', w: 8, from: 'mcu', to: 'hdr', paths: [[[1150, 390], [1150, 500]]] },
    { key: 'gpio-2', label: 'GPIO 13 · PWM 20 kHz', wave: 'pwm', w: 8, from: 'mcu', to: 'hdr', paths: [[[1190, 390], [1190, 500]]] },
    { key: 'gpio-3', label: 'GPIO 14 · SPI CS', wave: 'spi-data', w: 8, from: 'mcu', to: 'hdr', paths: [[[1230, 390], [1230, 500]]] },
    { key: 'gpio-4', label: 'GPIO 15 · ADC', wave: 'pwm', w: 8, from: 'mcu', to: 'hdr', paths: [[[1270, 390], [1270, 500]]] },
    {
      key: 'i2c-sda',
      label: 'I2C SDA · 400 kHz',
      wave: 'i2c-sda',
      w: 8,
      from: 'mcu',
      to: 'ics',
      paths: [
        [[1318, 390], [1318, 450], [1512, 450], [1512, 600]],
        [[1512, 560], [1838, 560], [1838, 600]],
        [[1621, 560], [1621, 600]],
        [[1729, 560], [1729, 600]],
      ],
    },
    { key: 'i2c-scl', label: 'I2C SCL · 400 kHz', wave: 'i2c-scl', w: 8, from: 'mcu', to: 'eeprom', paths: [[[1100, 340], [1070, 340], [1070, 728], [1090, 728]]] },
    { key: 'uart-tx', label: 'UART1 TX · 115200', wave: 'uart', w: 7, from: 'hdr', to: 'tp1', paths: [[[1273, 572], [1273, 640]]] },
    { key: 'uart-rx', label: 'UART1 RX · 115200', wave: 'uart', w: 7, from: 'hdr', to: 'tp2', paths: [[[1373, 572], [1373, 640]]] },
  ],
  plugRest: [1690, 962],
  cableFrom: [1520, 1120],
  title: [150, 960],
  holes: [[50, 50], [1950, 50], [50, 950], [1950, 950]],
  fids: [[110, 60], [1890, 940], [1000, 960]],
}

/* ------------------------------------------------------------------ tall (phones) ------------------------------------------------------------------ */

const TALL: Layout = {
  id: 'tall',
  W: 1000,
  H: 2000,
  comps: {
    name: { x: 70, y: 90, w: 860, h: 520 },
    mcu: { x: 90, y: 760, w: 260, h: 260 },
    mem: { x: 640, y: 700, w: 270, h: 330 },
    hdr: { x: 90, y: 1150, w: 380, h: 80 },
    ics: { x: 520, y: 1150, w: 400, h: 90 },
    eeprom: { x: 90, y: 1320, w: 140, h: 90 },
    tp1: { x: 330, y: 1330, w: 64, h: 64 },
    tp2: { x: 480, y: 1330, w: 64, h: 64 },
    usb: { x: 868, y: 1310, w: 150, h: 170 },
    console: { x: 70, y: 1500, w: 560, h: 300 },
    pwr: { x: 680, y: 1560, w: 250, h: 180 },
    port: { x: 640, y: 1800, w: 300, h: 140 },
  },
  nets: [
    { key: '3v3-mcu', label: '3V3 · 3.30 V DC', wave: 'dc', w: 13, from: 'pwr', to: 'mcu', paths: [[[700, 1560], [700, 1470], [30, 1470], [30, 900], [90, 900]]] },
    { key: '3v3-name', label: 'LED STRIP · PWM 1 kHz', wave: 'pwm', w: 9, from: 'mcu', to: 'name', paths: [[[220, 760], [220, 650], [80, 650]], [[220, 650], [930, 650]]] },
    { key: '3v3-con', label: 'UART0 TX · 115200 8N1', wave: 'uart', w: 9, from: 'pwr', to: 'console', paths: [[[680, 1650], [630, 1650]]] },
    { key: '3v3-port', label: 'LINK · LVDS 250 Mb/s', wave: 'lvds', w: 11, from: 'pwr', to: 'port', paths: [[[800, 1740], [800, 1800]]] },
    { key: 'spi-sck', label: 'SPI SCK · 20 MHz', wave: 'spi-sck', w: 8, from: 'mcu', to: 'mem', paths: [[[350, 800], [560, 800], [560, 732], [640, 732]]] },
    { key: 'spi-mosi', label: 'SPI MOSI', wave: 'spi-data', w: 8, from: 'mcu', to: 'mem', paths: [[[350, 860], [640, 860]]] },
    { key: 'spi-miso', label: 'SPI MISO', wave: 'spi-data', w: 8, from: 'mcu', to: 'mem', paths: [[[350, 960], [560, 960], [560, 988], [640, 988]]] },
    { key: 'usb-dp', label: 'USB D+ · 12 Mb/s', wave: 'usb', w: 8, from: 'mcu', to: 'usb', paths: [[[300, 1020], [300, 1090], [820, 1090], [820, 1385], [868, 1385]]] },
    { key: 'usb-dm', label: 'USB D− · 12 Mb/s', wave: 'usb', w: 8, from: 'mcu', to: 'usb', paths: [[[318, 1020], [318, 1072], [838, 1072], [838, 1403], [868, 1403]]] },
    { key: 'gpio-1', label: 'GPIO 12 · PWM 1 kHz', wave: 'pwm', w: 8, from: 'mcu', to: 'hdr', paths: [[[140, 1020], [140, 1150]]] },
    { key: 'gpio-2', label: 'GPIO 13 · PWM 20 kHz', wave: 'pwm', w: 8, from: 'mcu', to: 'hdr', paths: [[[180, 1020], [180, 1150]]] },
    { key: 'gpio-3', label: 'GPIO 14 · SPI CS', wave: 'spi-data', w: 8, from: 'mcu', to: 'hdr', paths: [[[220, 1020], [220, 1150]]] },
    { key: 'gpio-4', label: 'GPIO 15 · ADC', wave: 'pwm', w: 8, from: 'mcu', to: 'hdr', paths: [[[260, 1020], [260, 1150]]] },
    {
      key: 'i2c-sda',
      label: 'I2C SDA · 400 kHz',
      wave: 'i2c-sda',
      w: 8,
      from: 'mcu',
      to: 'ics',
      paths: [
        [[350, 1000], [420, 1000], [420, 1120], [571, 1120], [571, 1150]],
        [[571, 1120], [871, 1120], [871, 1150]],
        [[671, 1120], [671, 1150]],
        [[771, 1120], [771, 1150]],
      ],
    },
    { key: 'i2c-scl', label: 'I2C SCL · 400 kHz', wave: 'i2c-scl', w: 8, from: 'mcu', to: 'eeprom', paths: [[[90, 960], [60, 960], [60, 1365], [90, 1365]]] },
    { key: 'uart-tx', label: 'UART1 TX · 115200', wave: 'uart', w: 7, from: 'hdr', to: 'tp1', paths: [[[362, 1230], [362, 1330]]] },
    { key: 'uart-rx', label: 'UART1 RX · 115200', wave: 'uart', w: 7, from: 'hdr', to: 'tp2', paths: [[[440, 1230], [440, 1300], [512, 1300], [512, 1330]]] },
  ],
  plugRest: [560, 1900],
  cableFrom: [500, 2100],
  title: [80, 1960],
  holes: [[50, 50], [950, 50], [50, 1950], [950, 1950]],
  fids: [[110, 40], [890, 1960], [60, 1450]],
}

export const LAYOUTS = { wide: build(WIDE), tall: build(TALL) }
export type LayoutId = keyof typeof LAYOUTS

/** Phones and narrow or portrait windows get the vertical board. */
export const pickLayout = (w: number, h: number): LayoutId => (w < 760 || h < 520 || w / Math.max(1, h) < 0.9 ? 'tall' : 'wide')

/** the net (if any) a component's click pulses, and the section it scrolls to */
export const NAV: Partial<Record<CompId, { nets: string[]; target: string }>> = {
  mcu: { nets: ['3v3-mcu'], target: 'about' },
  mem: { nets: ['spi-sck', 'spi-mosi', 'spi-miso'], target: 'experience' },
  hdr: { nets: ['gpio-1', 'gpio-2', 'gpio-3', 'gpio-4'], target: 'projects' },
  ics: { nets: ['i2c-sda'], target: 'skills' },
  usb: { nets: ['usb-dp', 'usb-dm'], target: 'contact' },
  eeprom: { nets: ['i2c-scl'], target: 'resume' },
  tp1: { nets: ['uart-tx'], target: 'github' },
  tp2: { nets: ['uart-rx'], target: 'linkedin' },
  port: { nets: ['3v3-port'], target: 'lab' },
}

/** SVG path data (board units) of a net, for the hit paths and the no-WebGL fallback drawing */
export function netD(n: Net): string {
  return n.segs.map((s) => 'M' + s.pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')).join('')
}
