import type { OutlineId } from '@/types/portfolio'

/**
 * Line-art outlines for the About page project showcase, drawn in with an animated stroke (see Outline.tsx).
 * Original drawings on a 400 × 260 grid; no logos or third-party artwork. Lazy-loaded (its own small chunk) when the
 * projects section comes near the viewport. `nodes` are the glowing junction dots that light up once the lines are in.
 */
export interface OutlineArt {
  paths: string[]
  nodes: Array<[number, number]>
}

const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0`

export const OUTLINES: Record<OutlineId, OutlineArt> = {
  // MotionTrack: forearm wearable with the OLED rep counter, BLE link and a pulse check
  wearable: {
    paths: [
      'M18 168C90 150 200 140 300 122L380 106',
      'M20 222C100 214 210 206 300 192L382 180',
      'M380 106C396 114 398 170 382 180',
      'M168 146C162 172 164 196 170 212',
      'M226 134C220 160 222 184 228 202',
      'M158 94H240Q248 94 248 102V134Q248 142 240 142H158Q150 142 150 134V102Q150 94 158 94Z',
      'M164 102H234V128H164Z',
      'M186 108V122M196 108H206V115H196V122H206',
      'M258 90Q268 102 258 114',
      'M268 80Q286 102 268 124',
      'M30 58H84L94 36L108 82L120 46L130 58H186',
    ],
    nodes: [[150, 94], [248, 142], [258, 102], [94, 36], [108, 82], [186, 58]],
  },
  // My Internship Notebook: spiral notebook page and the application board
  notebook: {
    paths: [
      'M44 36H188Q196 36 196 44V220Q196 228 188 228H44Z',
      ...[60, 86, 112, 138, 164, 190, 214].map((y) => circle(44, y, 6)),
      'M64 76H176',
      'M64 100H176',
      'M64 124H150',
      'M64 158h12v12h-12Z',
      'M67 164l3 3l6-7',
      'M86 164H166',
      'M222 44H282V88H222Z',
      'M222 100H282V144H222Z',
      'M222 156H282V200H222Z',
      'M298 44H358V102H298Z',
      'M298 114H358V160H298Z',
      'M230 56H270M230 66H258M306 58H346M306 70H330',
      'M284 64C292 52 294 52 298 58',
    ],
    nodes: [[222, 44], [358, 44], [282, 200], [298, 160], [196, 36]],
  },
  // Pebble: a browser with the study side panel, a quiz card and the companion pebble
  sidepanel: {
    paths: [
      'M20 28H380V232H20Z',
      'M20 54H380',
      circle(36, 41, 4),
      circle(50, 41, 4),
      circle(64, 41, 4),
      'M250 54V232',
      'M40 80H230M40 98H218M40 116H228M40 134H176',
      'M40 166H84M94 158L104 174L114 158L124 174',
      'M266 70H364V114H266Z',
      'M276 82h8v8h-8ZM292 86H350M276 98h8v8h-8ZM292 102H340',
      'M290 160C290 128 350 128 350 160C350 186 290 186 290 160Z',
      circle(308, 154, 3),
      circle(332, 154, 3),
      'M312 166Q320 172 328 166',
      'M320 198v14M313 205h14',
    ],
    nodes: [[250, 54], [266, 70], [364, 114], [320, 205], [20, 28]],
  },
  // Electrium Stealth Bike: e-bike frame with the handlebar OLED board called out
  ebike: {
    paths: [
      circle(100, 184, 52),
      circle(310, 184, 52),
      circle(100, 184, 6),
      circle(310, 184, 6),
      'M100 184L170 106L262 100L202 186Z',
      'M170 106L202 186',
      'M262 100L310 184',
      'M262 100L256 80M244 78H272',
      'M160 92H190M170 106L174 92',
      'M216 130L240 114L252 128L228 144Z',
      circle(202, 186, 12),
      'M202 186L216 200',
      'M272 78L320 46',
      'M320 18H386V62H320Z',
      'M328 26H378V52H328Z',
      'M334 34H362M334 42H352',
    ],
    nodes: [[170, 106], [262, 100], [202, 186], [320, 46], [100, 184], [310, 184]],
  },
  // Hardware bench: a small schematic (microcontroller, IMU, resistor + LED, OLED)
  circuit: {
    paths: [
      'M140 80H260V180H140Z',
      'M120 96H140M120 116H140M120 136H140M120 156H140',
      'M260 96H280M260 116H280M260 136H280M260 156H280',
      'M160 100H240M160 160H210',
      'M28 106H92V160H28Z',
      'M44 150V122M44 150H72M44 150L62 134',
      'M92 116H120M92 136H120',
      'M280 96H298L304 86L316 106L328 86L340 106L346 96H370',
      'M370 96V120',
      'M360 120H380L370 136Z',
      'M360 140H380',
      'M370 140V164M358 164H382M362 170H378M366 176H374',
      'M290 192H372V236H290Z',
      'M280 156H286V200H290',
      'M298 204H352M298 214H340M298 224H326',
    ],
    nodes: [[120, 96], [120, 156], [280, 96], [370, 96], [370, 164], [92, 136], [290, 200]],
  },
  // Raider Nationals: a competition robot (drive base, lift and claw)
  robot: {
    paths: [
      'M90 150H300V188H90Z',
      circle(122, 200, 22),
      circle(268, 200, 22),
      circle(195, 200, 14),
      'M150 150V78H180V150',
      'M150 102H180M150 126H180',
      'M165 84L260 58L300 90',
      'M300 90L322 78M300 90L320 106',
      'M206 150V118H262V150',
      'M216 128H252',
    ],
    nodes: [[165, 84], [260, 58], [300, 90], [122, 200], [268, 200]],
  },
}

/**
 * Depth for the pseudo-3D view (./Model3D.tsx): each outline's paths are split into planes (z, roughly -1 back .. 1.5 front)
 * that separate in the exploded view, and hotspots label real components. Labels use only facts already in src/content
 * (stack, highlights, media captions); Electrium's come only from the Stealth-Bike-F26 repo (William's part: examples/OLEDHello).
 */
export interface Hotspot {
  x: number
  y: number
  z: number
  label: { en: string; zh: string }
}
export interface Depth {
  /** z per path index (same order as OUTLINES[id].paths); nodes take the z of the nearest path's plane (0 if absent) */
  z: number[]
  hotspots: Hotspot[]
}

export const DEPTH: Partial<Record<OutlineId, Depth>> = {
  wearable: {
    z: [-1, -1, -1, -0.4, -0.4, 0, 0.8, 1.3, 0.6, 0.6, -0.6],
    hotspots: [
      { x: 199, y: 115, z: 1.3, label: { en: 'SSD1306 OLED · on-device rep counter', zh: 'SSD1306 OLED · 设备端计数' } },
      { x: 158, y: 136, z: 0, label: { en: 'ESP32 firmware', zh: 'ESP32 固件' } },
      { x: 120, y: 190, z: -1, label: { en: 'MPU6050 IMU on the forearm', zh: '前臂 MPU6050 IMU' } },
      { x: 266, y: 102, z: 0.6, label: { en: 'BLE · keeps counting if it drops', zh: 'BLE · 断连仍可计数' } },
    ],
  },
  notebook: {
    z: [-0.6, -0.4, -0.4, -0.4, -0.4, -0.4, -0.4, -0.4, 0, 0, 0, 0.3, 0.3, 0.3, 1, 1, 1, 1.3, 1.3, 1.15, 1.15],
    hotspots: [
      { x: 120, y: 88, z: 0, label: { en: 'Offline-capable PWA', zh: '离线优先 PWA' } },
      { x: 252, y: 66, z: 1, label: { en: '5-stage Kanban board', zh: '五阶段看板' } },
      { x: 328, y: 108, z: 1.3, label: { en: 'Daily feed · up to 150 listings', zh: '每日最多 150 条岗位' } },
      { x: 120, y: 164, z: 0.3, label: { en: 'Supabase sync · PostgreSQL RLS', zh: 'Supabase 同步 · PostgreSQL 行级安全' } },
    ],
  },
  sidepanel: {
    z: [-1, -1, -1, -1, -1, 0.4, -0.3, -0.3, 1, 1.2, 1.4, 1.4, 1.4, 1.4, 1.4],
    hotspots: [
      { x: 316, y: 80, z: 1.2, label: { en: 'Chrome MV3 side panel', zh: 'Chrome MV3 侧边栏' } },
      { x: 134, y: 98, z: -0.3, label: { en: 'Highlight-to-Ask on any page', zh: '划词即问' } },
      { x: 320, y: 160, z: 1.4, label: { en: 'Companion pet · 4 stages', zh: '四阶段宠物养成' } },
      { x: 296, y: 104, z: 1.2, label: { en: 'FSRS-4.5 spaced repetition', zh: 'FSRS-4.5 间隔重复' } },
    ],
  },
  ebike: {
    z: [-1, -1, -1, -1, 0, 0, 0, 0.2, 0.2, 0.5, 0.3, 0.3, 0.8, 1.3, 1.5, 1.5],
    hotspots: [
      { x: 353, y: 40, z: 1.5, label: { en: 'SSD1309 OLED · examples/OLEDHello (my part)', zh: 'SSD1309 OLED · examples/OLEDHello（我的部分）' } },
      { x: 234, y: 129, z: 0.5, label: { en: 'Flipsky VESC (team plan)', zh: 'Flipsky VESC（团队方案）' } },
      { x: 202, y: 186, z: 0.3, label: { en: 'Pedal-assist sensor (team plan)', zh: '踏频助力传感器（团队方案）' } },
    ],
  },
}
