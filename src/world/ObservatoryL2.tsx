import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { createGLTFLoader, loadKTX2, MODELS_COMPRESSED } from './gltfLoader'
import type { PlayerPose } from './layout'
import { isL2Pos, L2, L2_X, L2_Y, l2Ui, scopeState } from './l2'
import type { RideState } from './ElevatorRide'
import { useAppStore } from '@/state'
import { whenLabReached } from './lazyGate'
import { cityShare } from './opening/cityShare'
import { LAB } from './opening/skyline'

/**
 * L2 observation deck + telescope.
 *  - Procedural by default: floor, glass wall, rails, bench, elevator lobby with call button, galaxy sky dome (starfield + Milky Way band + nebula glows),
 *    large research telescope that slews to the chosen target.
 *  - Auto-swaps to Astra's assets when they exist: /models/observatory.glb (deck, anchors Spawn_L2_Elevator, Btn_Call_L2, Station_telescope, Station_deck,
 *    optional COL_* colliders, optional node `Telescope`/`CamEyepiece`), /models/sky_galaxy.jpg (equirect sky), /models/telescope_view_*.jpg (eyepiece images).
 */

const O = new THREE.Vector3(L2_X, L2_Y, 0)
const DEG = Math.PI / 180
/**
 * The city below the terrace: SkylineCity's own merged meshes (cityShare) drawn a second time inside the deck group, placed so
 * the deck sits where the lab tower stands in the city (LAB, opening space) with its floor L2_CITY_ALT metres above the
 * streets. Same geometry and materials, so it costs 4 draws on L2 and no memory or upload; the deck group is drawn only on L2.
 * 200 m puts the eye above nearly every roof (towers near the lab reach ~165 m): at 74-120 m the nearest towers filled the
 * west view with close facades (and cost ~4 ms more GPU at 2880x1800); from 200 m the city reads as a skyline under the sky.
 */
const L2_CITY_ALT = 200

export type TargetKind = 'galaxy' | 'nebula' | 'planet'
export const SCOPE_TARGETS: Array<{ kind: TargetKind; az: number; alt: number; en: string; zh: string; enSub: string; zhSub: string; files: string[] }> = [
  { kind: 'galaxy', az: 35 * DEG, alt: 58 * DEG, en: 'Barred spiral galaxy', zh: '棒旋星系', enSub: 'A hundred billion suns, two arms, one quiet core.', zhSub: '千亿颗恒星，两条旋臂，一个安静的核心。', files: ['galaxy', 'spiral', '1'] },
  { kind: 'nebula', az: -65 * DEG, alt: 44 * DEG, en: 'Emission nebula', zh: '发射星云', enSub: 'Gas lit from inside by newborn stars.', zhSub: '被新生恒星从内部点亮的气体云。', files: ['nebula', '2'] },
  { kind: 'planet', az: 150 * DEG, alt: 38 * DEG, en: 'Ringed gas giant', zh: '带环气态巨行星', enSub: 'Banded storms under a thin ice ring.', zhSub: '薄冰环之下，层层风暴条带。', files: ['planet', 'ringed', 'saturn', '3'] },
]

// ---------------------------------------------------------------- procedural art
function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0
    return a / 4294967296
  }
}
const gauss = (r: () => number) => (r() + r() + r() + r() - 2) / 0.58

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')!]
}

function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r)
  gr.addColorStop(0, color.replace('A', String(alpha)))
  gr.addColorStop(1, color.replace('A', '0'))
  g.fillStyle = gr
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

export function createSkyCanvas(): HTMLCanvasElement {
  const W = 2048
  const H = 1024
  const [c, g] = makeCanvas(W, H)
  const r = rng(7)
  const bg = g.createLinearGradient(0, 0, 0, H)
  bg.addColorStop(0, '#02030a')
  bg.addColorStop(0.5, '#050818')
  bg.addColorStop(1, '#0a0c1c')
  g.fillStyle = bg
  g.fillRect(0, 0, W, H)
  g.globalCompositeOperation = 'lighter'
  const band = (x: number) => H * 0.5 + Math.sin((x / W) * Math.PI * 2 + 0.6) * H * 0.3
  // nebula glows (distant, soft)
  const neb: Array<[number, number, number, string]> = [
    [W * 0.18, band(W * 0.18) - 60, 190, 'rgba(120,60,200,A)'],
    [W * 0.52, band(W * 0.52) + 40, 230, 'rgba(40,120,210,A)'],
    [W * 0.78, band(W * 0.78) - 20, 170, 'rgba(210,70,110,A)'],
    [W * 0.35, H * 0.22, 150, 'rgba(60,170,170,A)'],
    [W * 0.9, H * 0.72, 140, 'rgba(230,140,60,A)'],
  ]
  for (const [x, y, rad, col] of neb) glow(g, x, y, rad, col, 0.22)
  // Milky Way band: dense faint dots around the great circle, brighter toward a core region
  for (let i = 0; i < 70000; i++) {
    const x = r() * W
    const core = Math.exp(-Math.pow((x - W * 0.45) / (W * 0.16), 2))
    const sigma = 40 + 38 * core
    const y = band(x) + gauss(r) * sigma
    if (y < 0 || y > H) continue
    const lat = ((y / H) - 0.5) * Math.PI
    const a = 0.05 + r() * 0.16 + core * 0.1
    g.fillStyle = `rgba(${200 + (r() * 55) | 0},${190 + (r() * 50) | 0},${210 + (r() * 45) | 0},${a})`
    const w = 1.2 * Math.max(0.2, Math.cos(lat))
    g.fillRect(x, y, w + 0.4, 1.3)
  }
  glow(g, W * 0.45, band(W * 0.45), 260, 'rgba(255,225,180,A)', 0.2)
  // dust lanes
  g.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 90; i++) {
    const x = r() * W
    const y = band(x) + gauss(r) * 20
    glow(g, x, y, 30 + r() * 70, 'rgba(2,3,10,A)', 0.2 + r() * 0.2)
  }
  // field stars (cos(lat) narrowing keeps them round on the dome)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 4200; i++) {
    const x = r() * W
    const y = r() * H
    const lat = (y / H - 0.5) * Math.PI
    const m = Math.pow(r(), 3.4)
    const rad = 0.5 + m * 1.9
    const tint = r()
    g.fillStyle = tint < 0.2 ? `rgba(255,205,160,${0.45 + m})` : tint > 0.8 ? `rgba(170,205,255,${0.45 + m})` : `rgba(255,255,255,${0.4 + m})`
    g.beginPath()
    g.ellipse(x, y, Math.max(0.35, rad * Math.cos(lat)), rad, 0, 0, Math.PI * 2)
    g.fill()
  }
  return c
}

function sprinkleStars(g: CanvasRenderingContext2D, W: number, H: number, n: number, seed: number) {
  const r = rng(seed)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < n; i++) {
    const m = Math.pow(r(), 3)
    g.fillStyle = `rgba(255,255,255,${0.35 + m * 0.65})`
    g.beginPath()
    g.arc(r() * W, r() * H, 0.5 + m * 1.7, 0, Math.PI * 2)
    g.fill()
  }
}

function spike(g: CanvasRenderingContext2D, x: number, y: number, len: number) {
  g.globalCompositeOperation = 'lighter'
  g.strokeStyle = 'rgba(210,225,255,0.55)'
  g.lineWidth = 1
  g.beginPath()
  g.moveTo(x - len, y)
  g.lineTo(x + len, y)
  g.moveTo(x, y - len)
  g.lineTo(x, y + len)
  g.stroke()
  glow(g, x, y, len * 0.5, 'rgba(255,255,255,A)', 0.9)
}

export function createTargetCanvas(kind: TargetKind): HTMLCanvasElement {
  const S = 640
  const [c, g] = makeCanvas(S, S)
  const r = rng(kind === 'galaxy' ? 11 : kind === 'nebula' ? 23 : 37)
  g.fillStyle = '#01020608'
  g.fillStyle = '#010208'
  g.fillRect(0, 0, S, S)
  if (kind === 'galaxy') {
    g.globalCompositeOperation = 'lighter'
    g.save()
    g.translate(S / 2, S / 2)
    g.rotate(-0.42)
    g.scale(1, 0.58)
    glow(g, 0, 0, 230, 'rgba(90,110,200,A)', 0.18)
    for (let i = 0; i < 26000; i++) {
      const arm = i % 2
      const rad = Math.pow(r(), 0.62) * 215
      const theta = arm * Math.PI + rad * 0.021 + gauss(r) * (0.18 + rad * 0.0012)
      const x = Math.cos(theta) * rad + gauss(r) * 5
      const y = Math.sin(theta) * rad + gauss(r) * 5
      const t = rad / 215
      const a = 0.1 + r() * 0.35 * (1 - t * 0.5)
      g.fillStyle = t < 0.3 ? `rgba(255,${210 + (r() * 30) | 0},${150 + (r() * 40) | 0},${a})` : `rgba(${150 + (r() * 50) | 0},${175 + (r() * 40) | 0},255,${a})`
      g.fillRect(x, y, 1.4, 1.4)
    }
    // central bar and bulge
    g.rotate(0.5)
    glow(g, 0, 0, 90, 'rgba(255,220,170,A)', 0.9)
    g.fillStyle = 'rgba(255,225,185,0.35)'
    g.beginPath()
    g.ellipse(0, 0, 70, 14, 0, 0, Math.PI * 2)
    g.fill()
    g.restore()
    // dust lanes along the arms
    g.globalCompositeOperation = 'source-over'
    g.save()
    g.translate(S / 2, S / 2)
    g.rotate(-0.42)
    g.scale(1, 0.58)
    for (let i = 0; i < 900; i++) {
      const arm = i % 2
      const rad = 40 + r() * 170
      const theta = arm * Math.PI + rad * 0.021 + 0.22
      g.fillStyle = 'rgba(2,3,10,0.1)'
      g.beginPath()
      g.arc(Math.cos(theta) * rad, Math.sin(theta) * rad, 3 + r() * 7, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
    sprinkleStars(g, S, S, 220, 5)
  } else if (kind === 'nebula') {
    const pal = ['rgba(230,60,120,A)', 'rgba(70,160,230,A)', 'rgba(255,150,60,A)', 'rgba(130,70,220,A)', 'rgba(60,220,190,A)']
    g.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 360; i++) {
      const t = r() * Math.PI * 2
      const rr = Math.pow(r(), 0.7) * 190
      const x = S / 2 + Math.cos(t) * rr * 1.2 + gauss(r) * 22
      const y = S / 2 + Math.sin(t) * rr * 0.8 + gauss(r) * 22
      glow(g, x, y, 30 + r() * 95, pal[(r() * pal.length) | 0], 0.06 + r() * 0.07)
    }
    glow(g, S / 2 - 20, S / 2 + 10, 90, 'rgba(255,240,255,A)', 0.45)
    g.globalCompositeOperation = 'source-over'
    for (let i = 0; i < 70; i++) {
      glow(g, S / 2 + gauss(r) * 110, S / 2 + gauss(r) * 70, 20 + r() * 60, 'rgba(3,4,12,A)', 0.2 + r() * 0.25)
    }
    sprinkleStars(g, S, S, 340, 6)
    for (let i = 0; i < 5; i++) spike(g, 60 + r() * 520, 60 + r() * 520, 14 + r() * 22)
    spike(g, S / 2 - 20, S / 2 + 10, 34)
  } else {
    sprinkleStars(g, S, S, 260, 8)
    g.save()
    g.translate(S / 2, S / 2)
    g.rotate(-0.32)
    const R = 118
    const ring = (back: boolean) => {
      g.save()
      g.beginPath()
      if (back) g.rect(-S, -S, S * 2, S)
      else g.rect(-S, 0, S * 2, S)
      g.clip()
      const bands: Array<[number, number, string]> = [
        [1.32, 1.42, 'rgba(210,190,150,0.35)'], [1.45, 1.62, 'rgba(235,220,185,0.75)'], [1.64, 1.7, 'rgba(120,105,85,0.25)'],
        [1.72, 1.98, 'rgba(225,208,170,0.6)'], [2.0, 2.06, 'rgba(180,160,125,0.4)'], [2.08, 2.2, 'rgba(210,195,160,0.3)'],
      ]
      for (const [a, b, col] of bands) {
        g.strokeStyle = col
        g.lineWidth = (b - a) * R
        g.beginPath()
        g.ellipse(0, 0, ((a + b) / 2) * R, ((a + b) / 2) * R * 0.24, 0, 0, Math.PI * 2)
        g.stroke()
      }
      g.restore()
    }
    ring(true)
    // planet disc: horizontal bands + limb shading
    g.save()
    g.beginPath()
    g.arc(0, 0, R, 0, Math.PI * 2)
    g.clip()
    const cols = ['#d8b98a', '#c79d6a', '#e5cfa6', '#b48556', '#d9bf93', '#a8774a', '#d2b283', '#c09060']
    for (let y = -R; y < R; y += 8) {
      g.fillStyle = cols[Math.abs(((y + R) / 8) | 0) % cols.length]
      g.globalAlpha = 0.85
      g.fillRect(-R, y, R * 2, 9)
      g.globalAlpha = 0.25
      g.fillStyle = '#6b4526'
      for (let k = 0; k < 6; k++) g.fillRect(-R + r() * R * 2, y + r() * 6, 20 + r() * 50, 1.5)
    }
    g.globalAlpha = 1
    const shade = g.createRadialGradient(-R * 0.4, -R * 0.45, R * 0.15, 0, 0, R * 1.08)
    shade.addColorStop(0, 'rgba(255,240,215,0.18)')
    shade.addColorStop(0.55, 'rgba(0,0,0,0.12)')
    shade.addColorStop(1, 'rgba(0,0,0,0.88)')
    g.fillStyle = shade
    g.fillRect(-R, -R, R * 2, R * 2)
    // ring shadow band across the globe
    g.fillStyle = 'rgba(0,0,0,0.22)'
    g.fillRect(-R, R * 0.12, R * 2, R * 0.1)
    g.restore()
    ring(false)
    g.restore()
    // two moons
    g.fillStyle = '#d9d5cf'
    g.beginPath(); g.arc(S * 0.84, S * 0.3, 5, 0, Math.PI * 2); g.fill()
    g.fillStyle = '#b8a48e'
    g.beginPath(); g.arc(S * 0.14, S * 0.72, 3.2, 0, Math.PI * 2); g.fill()
  }
  g.globalCompositeOperation = 'source-over'
  return c
}

async function imageExists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' })
    const ct = res.headers.get('content-type') || ''
    return res.ok && ct.startsWith('image/')
  } catch {
    return false
  }
}
function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = reject
    im.src = url
  })
}
const targetImageCache = new Map<number, Promise<CanvasImageSource>>()
/** eyepiece image for target i: Astra's telescope_view_*.jpg when present, else the procedural canvas */
export function getTargetImage(i: number): Promise<CanvasImageSource> {
  let p = targetImageCache.get(i)
  if (!p) {
    const t = SCOPE_TARGETS[i]
    p = (async () => {
      for (const f of t.files) {
        const url = `/models/telescope_view_${f}.jpg`
        if (await imageExists(url)) return loadImage(url)
      }
      return createTargetCanvas(t.kind)
    })()
    targetImageCache.set(i, p)
  }
  return p
}

// ---------------------------------------------------------------- procedural deck
function textTexture(lines: string[], w = 512, h = 128, accent = '#e69b28'): THREE.CanvasTexture {
  const [c, g] = makeCanvas(w, h)
  g.fillStyle = '#05080e'
  g.fillRect(0, 0, w, h)
  g.strokeStyle = accent
  g.lineWidth = 4
  g.strokeRect(4, 4, w - 8, h - 8)
  g.fillStyle = accent
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = '700 40px "Inter", sans-serif'
  g.fillText(lines[0], w / 2, h * 0.38)
  g.fillStyle = '#d6f2ff'
  g.font = '700 26px "Noto Sans SC", "Inter", sans-serif'
  g.fillText(lines[1] ?? '', w / 2, h * 0.76)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Deck {
  root: THREE.Group
  decor: THREE.Group
  scope: THREE.Group
  az: THREE.Group
  alt: THREE.Group
  lights: THREE.Group
  sky: THREE.Mesh
  skyMat: THREE.MeshBasicMaterial
  disposables: Array<{ dispose(): void }>
}

const SCOPE_LOCAL = new THREE.Vector3(0, 0, -2) // pier position on the deck (local)
const PIVOT_Y = 1.75

function buildDeck(): Deck {
  const disposables: Array<{ dispose(): void }> = []
  const mat = (m: THREE.Material) => {
    disposables.push(m)
    return m
  }
  const steel = mat(new THREE.MeshStandardMaterial({ color: 0x8b95a3, metalness: 0.8, roughness: 0.35 }))
  const dark = mat(new THREE.MeshStandardMaterial({ color: 0x1b212b, metalness: 0.6, roughness: 0.5 }))
  const floorM = mat(new THREE.MeshStandardMaterial({ color: 0x151a22, metalness: 0.45, roughness: 0.42 }))
  const glassM = mat(new THREE.MeshStandardMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0, depthWrite: false, side: THREE.DoubleSide }))
  const amber = mat(new THREE.MeshBasicMaterial({ color: 0xffa45a }))
  const cyan = mat(new THREE.MeshBasicMaterial({ color: 0x24c8e8 }))
  const paint = mat(new THREE.MeshStandardMaterial({ color: 0xcfd5dd, metalness: 0.35, roughness: 0.38 }))
  const brass = mat(new THREE.MeshStandardMaterial({ color: 0xb08a4a, metalness: 0.8, roughness: 0.3 }))
  const wood = mat(new THREE.MeshStandardMaterial({ color: 0x5a4128, metalness: 0.05, roughness: 0.7 }))
  const black = mat(new THREE.MeshStandardMaterial({ color: 0x07090d, metalness: 0.4, roughness: 0.6 }))
  const leafM = mat(new THREE.MeshStandardMaterial({ color: 0x6d7c8f, metalness: 0.7, roughness: 0.38, emissive: 0x1a2a3a, emissiveIntensity: 0.6 }))

  const root = new THREE.Group()
  root.name = 'pw-l2-deck' // found by the shader prewarm (StationOpening)
  root.position.copy(O)
  const decor = new THREE.Group()
  root.add(decor)
  const geos = new Map<string, THREE.BufferGeometry>()
  const boxGeo = (w: number, h: number, d: number) => {
    const k = `${w}|${h}|${d}`
    let g = geos.get(k)
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d)
      geos.set(k, g)
      disposables.push(g)
    }
    return g
  }
  const box = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const me = new THREE.Mesh(boxGeo(w, h, d), m)
    me.position.set(x, y, z)
    parent.add(me)
    return me
  }
  const cyl = (parent: THREE.Object3D, r0: number, r1: number, h: number, x: number, y: number, z: number, m: THREE.Material, rotX = 0, seg = 28) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, seg)
    disposables.push(g)
    const me = new THREE.Mesh(g, m)
    me.position.set(x, y, z)
    me.rotation.x = rotX
    parent.add(me)
    return me
  }

  // deck slab (extends under the lobby)
  box(decor, 18.4, 0.3, 17, 0, -0.15, 0.2, floorM)
  // warm floor strips along the walls and a ring around the telescope
  for (const z of [-7.55, 4.55]) box(decor, 17.2, 0.02, 0.08, 0, 0.012, z, amber)
  for (const x of [-8.6, 8.6]) box(decor, 0.08, 0.02, 12, x, 0.012, -1.5, amber)
  const ringG = new THREE.RingGeometry(1.6, 1.68, 64)
  disposables.push(ringG)
  const ring = new THREE.Mesh(ringG, amber)
  ring.rotation.x = -Math.PI / 2
  ring.position.set(SCOPE_LOCAL.x, 0.014, SCOPE_LOCAL.z)
  decor.add(ring)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    box(decor, 0.05, 0.02, 0.24, SCOPE_LOCAL.x + Math.cos(a) * 1.9, 0.012, SCOPE_LOCAL.z + Math.sin(a) * 1.9, cyan).rotation.y = -a
  }
  // panoramic glass wall (north, west, east) with steel mullions and rails
  const H = 3.4
  box(decor, 18.2, H, 0.04, 0, H / 2, -8.0, glassM)
  box(decor, 0.04, H, 12.4, -9.0, H / 2, -1.8, glassM)
  box(decor, 0.04, H, 12.4, 9.0, H / 2, -1.8, glassM)
  for (let i = 0; i <= 6; i++) box(decor, 0.1, H, 0.1, -9 + i * 3, H / 2, -8.0, steel)
  for (let i = 0; i <= 4; i++) {
    box(decor, 0.1, H, 0.1, -9, H / 2, -8 + i * 3.1, steel)
    box(decor, 0.1, H, 0.1, 9, H / 2, -8 + i * 3.1, steel)
  }
  box(decor, 18.2, 0.12, 0.14, 0, H, -8.0, steel)
  box(decor, 0.14, 0.12, 12.4, -9, H, -1.8, steel)
  box(decor, 0.14, 0.12, 12.4, 9, H, -1.8, steel)
  box(decor, 18.2, 0.08, 0.1, 0, 1.05, -7.9, steel)
  box(decor, 0.1, 0.08, 12.4, -8.9, 1.05, -1.8, steel)
  box(decor, 0.1, 0.08, 12.4, 8.9, 1.05, -1.8, steel)
  // bench facing the sky
  box(decor, 2.3, 0.08, 0.52, -5.6, 0.46, 2.6, wood)
  box(decor, 2.3, 0.5, 0.07, -5.6, 0.72, 2.86, wood)
  for (const x of [-6.6, -4.6]) box(decor, 0.07, 0.46, 0.46, x, 0.23, 2.6, dark)
  // elevator lobby block (south) with the same door language as the other elevators
  box(decor, 7.2, 3.4, 2.8, 0, 1.7, 6.6, dark)
  box(decor, 7.4, 0.14, 3.0, 0, 3.45, 6.6, steel)
  const lobby = new THREE.Group()
  lobby.position.set(0, 0, 5.2)
  lobby.rotation.y = Math.PI
  decor.add(lobby)
  box(lobby, 2.9, 3.1, 0.3, 0, 1.5, 0.05, dark)
  box(lobby, 1.75, 2.4, 0.06, 0, 1.2, 0.22, black)
  for (const x of [-0.43, 0.43]) box(lobby, 0.84, 2.36, 0.06, x, 1.2, 0.29, leafM)
  box(lobby, 0.03, 2.36, 0.03, 0, 1.2, 0.33, black)
  for (const x of [-0.95, 0.95]) box(lobby, 0.07, 2.3, 0.05, x, 1.25, 0.3, amber)
  box(lobby, 1.0, 0.26, 0.05, 0, 2.6, 0.33, black)
  const hdr = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.16), cyan)
  hdr.position.set(0, 2.6, 0.365)
  lobby.add(hdr)
  const panel = new THREE.Group()
  panel.position.set(1.7, 1.25, 0.2)
  lobby.add(panel)
  box(panel, 0.24, 0.52, 0.09, 0, 0, 0, dark)
  box(panel, 0.1, 0.1, 0.03, 0, 0.1, 0.055, cyan)
  box(panel, 0.1, 0.1, 0.03, 0, -0.1, 0.055, amber)
  const signTex = textTexture(['L2 · OBSERVATORY', '观星台'], 512, 128)
  disposables.push(signTex)
  const signMat = mat(new THREE.MeshBasicMaterial({ map: signTex }))
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.48), signMat)
  sign.position.set(0, 3.0, 0.34)
  lobby.add(sign)

  // ---- the telescope (own group so GLB mode can keep or drop it) ----
  const scope = new THREE.Group()
  scope.position.copy(SCOPE_LOCAL)
  root.add(scope)
  cyl(scope, 0.78, 0.82, 0.18, 0, 0.09, 0, dark)
  cyl(scope, 0.36, 0.44, 1.12, 0, 0.7, 0, steel)
  cyl(scope, 0.5, 0.5, 0.1, 0, 1.31, 0, brass)
  const az = new THREE.Group()
  az.position.set(0, 1.36, 0)
  scope.add(az)
  cyl(az, 0.46, 0.46, 0.14, 0, 0.07, 0, dark)
  for (const x of [-0.5, 0.5]) box(az, 0.12, 0.95, 0.36, x, 0.55, 0, paint)
  box(az, 1.12, 0.12, 0.36, 0, 0.12, 0, paint)
  const alt = new THREE.Group()
  alt.position.set(0, PIVOT_Y - 1.36, 0)
  az.add(alt)
  for (const x of [-0.5, 0.5]) cyl(alt, 0.09, 0.09, 0.14, x * 1.04, 0, 0, brass, Math.PI / 2)
  cyl(alt, 0.31, 0.31, 2.5, 0, 0, -0.4, paint, Math.PI / 2, 40)
  cyl(alt, 0.35, 0.35, 0.58, 0, 0, -1.92, dark, Math.PI / 2, 40)
  cyl(alt, 0.33, 0.33, 0.04, 0, 0, -2.22, brass, Math.PI / 2, 40)
  cyl(alt, 0.34, 0.34, 0.1, 0, 0, 0.95, steel, Math.PI / 2, 24)
  box(alt, 0.2, 0.2, 0.3, 0, 0, 1.12, dark)
  cyl(alt, 0.05, 0.05, 0.32, 0, 0, 1.4, black, Math.PI / 2, 16)
  cyl(alt, 0.065, 0.065, 0.05, 0, 0, 1.28, brass, Math.PI / 2, 16)
  cyl(alt, 0.075, 0.075, 0.8, 0, 0.44, -0.2, dark, Math.PI / 2, 16)
  for (const z of [-0.45, 0.2]) box(alt, 0.05, 0.14, 0.05, 0, 0.36, z, steel)

  // ---- lights (toggled with the deck) ----
  const lights = new THREE.Group()
  root.add(lights)
  const hemi = new THREE.HemisphereLight(0x5a74b8, 0x2a1c10, 0.9)
  lights.add(hemi)
  disposables.push({ dispose: () => hemi.dispose() })
  for (const [x, y, z, c, i, d] of [
    [-6, 0.9, -5, 0xffa45a, 6, 11],
    [6, 0.9, -5, 0xffa45a, 6, 11],
    [0, 0.9, 3.8, 0xffb878, 7, 10],
    [0, 3.6, -2, 0x9fbfff, 5, 12],
  ] as const) {
    const pl = new THREE.PointLight(c, i, d, 1.8)
    pl.position.set(x, y, z)
    lights.add(pl)
  }

  // ---- sky dome ----
  const skyTex = new THREE.CanvasTexture(createSkyCanvas())
  skyTex.colorSpace = THREE.SRGBColorSpace
  skyTex.wrapS = THREE.RepeatWrapping
  disposables.push(skyTex)
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })
  disposables.push(skyMat)
  const skyGeo = new THREE.SphereGeometry(380, 56, 36)
  disposables.push(skyGeo)
  const sky = new THREE.Mesh(skyGeo, skyMat)
  sky.renderOrder = -20
  sky.frustumCulled = false
  root.add(sky)

  return { root, decor, scope, az, alt, lights, sky, skyMat, disposables }
}

function setL2Procedural() {
  const o = O
  L2.glb = false
  L2.bounds = { minX: o.x - 8.5, maxX: o.x + 8.5, minZ: -7.4, maxZ: 4.6 }
  L2.spawn = { x: o.x, y: o.y, z: 3.0, yaw: 0, pitch: 0.02 }
  L2.callAnchor = [o.x, o.y, 4.4]
  L2.callRadius = 3.4
  L2.scopeStand = [o.x, o.y, SCOPE_LOCAL.z + 1.9]
  L2.scopeRadius = 3.0
  const y0 = o.y - 0.1
  const y1 = o.y + 2.2
  L2.colliders = [
    { minX: o.x - 0.95, maxX: o.x + 0.95, minY: y0, maxY: y1, minZ: SCOPE_LOCAL.z - 0.95, maxZ: SCOPE_LOCAL.z + 0.95 },
    { minX: o.x - 6.75, maxX: o.x - 4.45, minY: y0, maxY: y1, minZ: 2.3, maxZ: 2.95 },
  ]
}

const yawOf = (n: THREE.Object3D) => {
  const q = new THREE.Quaternion()
  n.getWorldQuaternion(q)
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q)
  return Math.atan2(-f.x, -f.z)
}

// ---------------------------------------------------------------- scene component
export const ObservatoryL2: React.FC<{
  poseRef: React.MutableRefObject<PlayerPose>
  screen: string
  reducedMotion: boolean
  /** active elevator ride (pose stays at the origin floor while riding, so prompts must be suppressed) */
  rideRef?: React.MutableRefObject<RideState | null>
}> = ({ poseRef, screen, reducedMotion, rideRef }) => {
  const deck = useMemo(() => {
    setL2Procedural()
    return buildDeck()
  }, [])
  const { camera, gl } = useThree()
  const st = useRef({ az: 0, alt: 62 * DEG, idx: 0, panel: false, screen, reduced: reducedMotion, hasTelescope: true, eyeNode: null as THREE.Object3D | null, stand: null as THREE.Object3D | null, focusEye: null as THREE.Object3D | null, focusLook: null as THREE.Object3D | null, mixer: null as THREE.AnimationMixer | null, slew: null as THREE.AnimationAction | null, uiKey: -1, enterT: 0, startEye: new THREE.Vector3(), startLook: new THREE.Vector3(), entering: false })
  st.current.screen = screen
  st.current.reduced = reducedMotion
  const tmpA = useMemo(() => new THREE.Vector3(), [])
  const tmpB = useMemo(() => new THREE.Vector3(), [])
  const tgtLook = useMemo(() => new THREE.Vector3(), [])
  const quat = useMemo(() => new THREE.Quaternion(), [])
  const tmpDir = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => () => deck.disposables.forEach((d) => d.dispose()), [deck])

  // the city skyline to the west of the terrace (and through the glass): shared meshes, see L2_CITY_ALT
  useEffect(() => {
    const city = new THREE.Group()
    city.name = 'l2-city'
    city.position.set(-LAB.x, -L2_CITY_ALT, -LAB.z)
    deck.root.add(city)
    const apply = (meshes: readonly THREE.Mesh[] | null) => {
      city.clear()
      for (const m of meshes ?? []) {
        const c = new THREE.Mesh(m.geometry, m.material)
        c.position.copy(m.position)
        c.quaternion.copy(m.quaternion)
        c.scale.copy(m.scale)
        c.renderOrder = m.renderOrder
        city.add(c)
      }
    }
    apply(cityShare.get())
    const off = cityShare.subscribe(apply)
    return () => {
      off()
      deck.root.remove(city)
    }
  }, [deck])

  // optional authored assets
  useEffect(() => {
    let alive = true
    ;(async () => {
      await whenLabReached() // deferred: not needed on the title screen or during the flight
      if (!alive) return
      // compressed build: the KTX2 copy (scripts/compress-models.mjs, ETC1S, Y-flipped at encode time like an Image texture's
      // flipY) is ~4x lighter on the GPU than the 4096x2048 RGBA jpg; the jpg stays the fallback and the dev-server path
      let skyDone = false
      if (MODELS_COMPRESSED)
        try {
          const t = await loadKTX2('/models/sky_galaxy.ktx2')
          if (!alive) return void t.dispose()
          t.minFilter = THREE.LinearMipmapLinearFilter
          t.magFilter = THREE.LinearFilter
          gl.initTexture(t) // upload now (8 MB of BC7/ETC, no mip generation), not on the first look at the L2 sky
          deck.skyMat.map = t
          deck.skyMat.needsUpdate = true
          skyDone = true
        } catch { /* fall back to the jpg */ }
      try {
        if (!skyDone && (await imageExists('/models/sky_galaxy.jpg'))) {
          const im = await loadImage('/models/sky_galaxy.jpg')
          if (!alive) return
          const t = new THREE.Texture(im)
          t.colorSpace = THREE.SRGBColorSpace
          t.needsUpdate = true
          deck.skyMat.map = t
          deck.skyMat.needsUpdate = true
        }
      } catch { /* keep procedural sky */ }
      try {
        const head = await fetch('/models/observatory.glb', { method: 'HEAD' })
        const ct = head.headers.get('content-type') || ''
        if (!head.ok || ct.includes('text/html')) return
        const gltf = await createGLTFLoader().loadAsync('/models/observatory.glb')
        if (!alive) return
        const root = gltf.scene
        // the deck group is already translated to (L2_X, L2_Y, 0): the asset is authored deck-local, so no extra offset here
        deck.root.add(root)
        deck.decor.visible = false
        deck.lights.clear()
        // open the roof to the sky: drop the ceiling raft and its warm ceiling strips (the glass walls and the sky dome stay)
        root.traverse((o) => {
          // (names as exported: "PressureShell light_inset_sand" before the terrace re-export, "PressureShell__light_inset_sand" after)
          if (/^Ceiling[ _]+raft/i.test(o.name) || /^PressureShell[ _]+light_inset_sand/i.test(o.name)) o.visible = false
        })
        root.traverse((o) => {
          const m = o as THREE.Mesh
          if (!m.isMesh) return
          const tune = (mt: THREE.Material) => {
            const sm = mt as THREE.MeshStandardMaterial
            if (!sm.isMeshStandardMaterial) return
            sm.envMapIntensity = 0.45
            if (sm.emissiveIntensity > 0.9) sm.emissiveIntensity *= 0.45
          }
          if (Array.isArray(m.material)) m.material.forEach(tune)
          else if (m.material) tune(m.material)
        })
        root.updateMatrixWorld(true)
        const byName = new Map<string, THREE.Object3D>()
        root.traverse((o) => { if (o.name) byName.set(o.name.replace(/\./g, '_'), o) })
        const wp = (n: THREE.Object3D) => n.getWorldPosition(new THREE.Vector3())
        deck.root.updateMatrixWorld(true)
        const sp = byName.get('Spawn_L2_Elevator')
        if (sp) {
          const p = wp(sp)
          L2.spawn = { x: p.x, y: p.y, z: p.z, yaw: yawOf(sp), pitch: 0.02 }
        }
        // outdoor terrace (TERRACE_HANDOFF.md): floor point, eye added by the player; faces local -X (west, the city)
        const terr = byName.get('Spawn_ObservatoryTerrace')
        if (terr) {
          const p = wp(terr)
          L2.terrace = { x: p.x, y: p.y, z: p.z, yaw: yawOf(terr), pitch: 0 }
        }
        const call = byName.get('Btn_Call_L2')
        if (call) {
          const p = wp(call)
          L2.callAnchor = [p.x, p.y, p.z]
          L2.callRadius = 3.6
        }
        const stand = byName.get('Station_telescope') ?? byName.get('Station_deck')
        const stn = byName.get('Station_telescope')
        if (stn) {
          const p = wp(stn)
          L2.scopeStand = [p.x, p.y, p.z]
          st.current.stand = stn
        } else if (stand) {
          st.current.stand = stand
        }
        if (byName.get('Telescope')) {
          deck.scope.visible = false
          st.current.hasTelescope = false
        }
        st.current.eyeNode = byName.get('CamEyepiece') ?? null
        st.current.focusEye = byName.get('Focus_telescope') ?? null
        st.current.focusLook = byName.get('FocusLook_telescope') ?? null
        // authored warm lighting: Light_<n> nodes carry color / intensity / distance extras
        root.traverse((o) => {
          if (!/^Light_/.test(o.name) || o.name === 'Light_Status') return
          const u = o.userData as { color?: string | number; intensity?: number; distance?: number }
          const col = typeof u.color === 'string' ? parseInt(u.color.replace('#', ''), 16) : typeof u.color === 'number' ? u.color : 0xffb878
          const pl = new THREE.PointLight(col, (Number(u.intensity) || 6) * 0.22, Number(u.distance) || 12, 2)
          deck.lights.add(pl)
          pl.position.copy(deck.root.worldToLocal(o.getWorldPosition(new THREE.Vector3())))
        })
        // authored slew clip (rotates Telescope_Azimuth / Telescope_Altitude): replayed on every target change
        const slew = gltf.animations.find((a) => a.name === 'TelescopeSlew')
        if (slew) {
          const mixer = new THREE.AnimationMixer(root)
          const action = mixer.clipAction(slew)
          action.setLoop(THREE.LoopOnce, 1)
          action.clampWhenFinished = true
          st.current.mixer = mixer
          st.current.slew = action
        }
        // colliders (boxes named COL_*, COL_Bounds = walkable rectangle), same convention as lab.glb
        const cols: typeof L2.colliders = []
        let bounds: typeof L2.bounds | null = null
        const bx = new THREE.Box3()
        root.traverse((o) => {
          if (!/^COL_/.test(o.name)) return
          bx.setFromObject(o)
          if (o.name === 'COL_Bounds') bounds = { minX: bx.min.x, maxX: bx.max.x, minZ: bx.min.z, maxZ: bx.max.z }
          else cols.push({ minX: bx.min.x, maxX: bx.max.x, minY: bx.min.y, maxY: bx.max.y, minZ: bx.min.z, maxZ: bx.max.z })
          o.visible = false
        })
        if (bounds) L2.bounds = bounds
        if (cols.length) L2.colliders = cols
        L2.glb = true
      } catch {
        /* procedural deck stays */
      }
    })()
    return () => { alive = false }
  }, [deck])

  // keyboard: call button, telescope enter / cycle / leave
  useEffect(() => {
    const enter = () => {
      if (document.pointerLockElement) document.exitPointerLock()
      const s = st.current
      s.idx = 0
      s.enterT = 0
      s.entering = !s.reduced
      s.startEye.copy(camera.position)
      s.slew?.reset().play()
      s.startLook.copy(camera.position).add(camera.getWorldDirection(tmpDir).multiplyScalar(10))
      scopeState.eye.copy(camera.position)
      scopeState.look.copy(s.startLook)
      scopeState.active = true
      l2Ui.scope = s.reduced
      l2Ui.targetIndex = 0
      l2Ui.slewing = true
      l2Ui.prompt = null
      l2Ui.emit()
      window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'ramp-open' }))
    }
    const leave = () => {
      st.current.entering = false
      scopeState.active = false
      l2Ui.scope = false
      l2Ui.slewing = false
      l2Ui.emit()
      const p = camera as THREE.PerspectiveCamera
      if (p.isPerspectiveCamera) {
        p.fov = 64
        p.updateProjectionMatrix()
      }
    }
    const cycle = (d: number) => {
      const s = st.current
      s.idx = (s.idx + d + SCOPE_TARGETS.length) % SCOPE_TARGETS.length
      s.slew?.reset().play()
      l2Ui.targetIndex = s.idx
      l2Ui.slewing = true
      l2Ui.emit()
      window.dispatchEvent(new CustomEvent('pw:sfx', { detail: 'dialog-blip' }))
    }
    const onKey = (e: KeyboardEvent) => {
      const eat = () => {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()
      }
      if (scopeState.active) {
        if (e.code === 'KeyQ') { eat(); leave() } // never Esc: Esc only releases the mouse
        else if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'ArrowRight' || e.code === 'KeyD') { eat(); if (!e.repeat) cycle(1) }
        else if (e.code === 'ArrowLeft' || e.code === 'KeyA') { eat(); if (!e.repeat) cycle(-1) }
        else if (/^(Arrow|Key[WSA-Z]|Space)/.test(e.code)) eat()
        return
      }
      if (e.code !== 'KeyE' || e.repeat) return
      if (interact()) eat()
    }
    /** E on desktop, or a tap on the prompt (pw:l2-interact) on phones: use whatever the prompt offers */
    const interact = (): boolean => {
      if (scopeState.active || st.current.panel || st.current.screen !== 'play') return false
      if (l2Ui.prompt === 'scope') { enter(); return true }
      if (l2Ui.prompt === 'call') { window.dispatchEvent(new CustomEvent('pw:world-elevator-ride')); return true }
      return false
    }
    const onInteractEvent = () => { interact() }
    const onPanel = (ev: Event) => { st.current.panel = !!(ev as CustomEvent<{ open: boolean }>).detail?.open }
    const onLeaveEvent = () => { if (scopeState.active) leave() }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pw:elevator-panel', onPanel)
    window.addEventListener('pw:l2-scope-leave', onLeaveEvent)
    window.addEventListener('pw:l2-interact', onInteractEvent)
    window.addEventListener('pw:l2-scope-cycle', ((ev: CustomEvent<number>) => { if (scopeState.active) cycle(ev.detail) }) as EventListener)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('pw:elevator-panel', onPanel)
      window.removeEventListener('pw:l2-scope-leave', onLeaveEvent)
      window.removeEventListener('pw:l2-interact', onInteractEvent)
    }
  }, [camera])

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const p = poseRef.current
    const here = isL2Pos(p.x)
    // not while the camera rides in the elevator cab: the cab has its own light set (see the shader prewarm in StationOpening)
    const show = (here && camera.position.y > -300) || scopeState.active
    const uiKey = (here ? 1 : 0) + (scopeState.active ? 2 : 0)
    if (st.current.uiKey !== uiKey) {
      st.current.uiKey = uiKey
      window.dispatchEvent(new CustomEvent('pw:l2-state', { detail: { l2: here, scope: scopeState.active } }))
    }
    if (deck.root.visible !== show) deck.root.visible = show
    if (!show) {
      if (l2Ui.prompt !== null) { l2Ui.prompt = null; l2Ui.emit() }
      return
    }
    const s = st.current
    // telescope slews toward the chosen target
    const tgt = SCOPE_TARGETS[s.idx]
    const k = s.reduced ? 1 : 1 - Math.exp(-dt * 2.4)
    const dAz = Math.atan2(Math.sin(tgt.az - s.az), Math.cos(tgt.az - s.az))
    s.az += dAz * k
    s.alt += (tgt.alt - s.alt) * k
    const moving = Math.abs(dAz) > 0.012 || Math.abs(tgt.alt - s.alt) > 0.012
    deck.az.rotation.y = -s.az
    deck.alt.rotation.x = s.alt
    s.mixer?.update(s.reduced ? 1 : dt)
    if (scopeState.active) {
      if (!s.entering && l2Ui.slewing !== moving) { l2Ui.slewing = moving; l2Ui.emit() }
      const d = tmpA.set(Math.sin(s.az) * Math.cos(s.alt), Math.sin(s.alt), -Math.cos(s.az) * Math.cos(s.alt))
      const eye = tmpB
      if (s.hasTelescope) {
        eye.set(O.x + SCOPE_LOCAL.x, O.y + PIVOT_Y, O.z + SCOPE_LOCAL.z).addScaledVector(d, -1.15)
      } else if (s.eyeNode) {
        s.eyeNode.getWorldPosition(eye)
      } else if (s.focusEye) {
        s.focusEye.getWorldPosition(eye)
      } else {
        eye.set(L2.scopeStand[0], L2.scopeStand[1] + 1.55, L2.scopeStand[2])
      }
      if (!s.hasTelescope) {
        // authored telescope: look along the eyepiece node's -Z (falls back to Focus/FocusLook, then straight up the sky)
        if (s.eyeNode) {
          s.eyeNode.getWorldQuaternion(quat)
          d.set(0, 0, -1).applyQuaternion(quat)
        } else if (s.focusLook && s.focusEye) {
          s.focusLook.getWorldPosition(d).sub(eye).normalize()
        }
      }
      let kk = 1
      if (s.entering) {
        s.enterT += dt
        kk = Math.min(1, s.enterT / 1.1)
        kk = kk < 0.5 ? 4 * kk * kk * kk : 1 - Math.pow(-2 * kk + 2, 3) / 2
        if (s.enterT >= 1.1) {
          s.entering = false
          l2Ui.scope = true
          l2Ui.emit()
        }
      }
      scopeState.eye.lerpVectors(s.startEye, eye, kk)
      tgtLook.copy(scopeState.eye).addScaledVector(d, 10)
      scopeState.look.lerpVectors(s.startLook, tgtLook, kk)
      if (l2Ui.prompt !== null) { l2Ui.prompt = null; l2Ui.emit() }
      return
    }
    // prompts
    let next: 'scope' | 'call' | null = null
    if (here && s.screen === 'play' && !s.panel && !rideRef?.current) {
      const dxs = p.x - L2.scopeStand[0]
      const dzs = p.z - L2.scopeStand[2]
      const dxc = p.x - L2.callAnchor[0]
      const dzc = p.z - L2.callAnchor[2]
      if (dxs * dxs + dzs * dzs < L2.scopeRadius * L2.scopeRadius) next = 'scope'
      else if (dxc * dxc + dzc * dzc < L2.callRadius * L2.callRadius) next = 'call'
    }
    if (next !== l2Ui.prompt) { l2Ui.prompt = next; l2Ui.emit() }
  })

  return <primitive object={deck.root} visible={false} />
}

// ---------------------------------------------------------------- DOM overlay
export const ObservatoryOverlay: React.FC<{ locale: 'en' | 'zh'; reducedMotion: boolean }> = ({ locale, reducedMotion }) => {
  const [, force] = useState(0)
  const isTouch = useAppStore((s) => s.isTouch)
  const cvs = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const f = () => force((n) => n + 1)
    l2Ui.listeners.add(f)
    return () => { l2Ui.listeners.delete(f) }
  }, [])
  const idx = l2Ui.targetIndex
  useEffect(() => {
    if (!l2Ui.scope) return
    let alive = true
    void getTargetImage(idx).then((img) => {
      const c = cvs.current
      if (!alive || !c) return
      const g = c.getContext('2d')!
      g.clearRect(0, 0, c.width, c.height)
      g.drawImage(img, 0, 0, c.width, c.height)
    })
    return () => { alive = false }
  }, [idx, l2Ui.scope])
  const zh = locale === 'zh'
  const t = SCOPE_TARGETS[idx]
  if (l2Ui.scope) {
    const dia = 'min(66vh, 92vw)'
    return (
      <div data-testid="telescope-view" style={{ position: 'absolute', inset: 0, zIndex: 40, background: '#000', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, paddingBottom: 150, color: '#d6f2ff', fontFamily: 'var(--font-pixel, monospace)' }}>
        <div style={{ position: 'relative', width: dia, height: dia, borderRadius: '50%', overflow: 'hidden', boxShadow: '0 0 0 3px #1a232f, 0 0 0 7px #05080e, 0 0 60px rgba(60,120,200,0.25)' }}>
          <canvas ref={cvs} width={640} height={640} style={{ width: '100%', height: '100%', opacity: l2Ui.slewing ? 0.04 : 1, transition: 'opacity 0.9s ease', transform: reducedMotion ? undefined : 'scale(1.04)', animation: reducedMotion || l2Ui.slewing ? undefined : 'pw-scope-drift 40s linear infinite alternate' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(circle at center, transparent 58%, rgba(0,0,0,0.55) 82%, #000 100%)', pointerEvents: 'none' }} />
          <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'rgba(120,200,255,0.12)' }} />
          <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: 1, background: 'rgba(120,200,255,0.12)' }} />
          {l2Ui.slewing && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 12, letterSpacing: 3, color: '#e69b28' }}>{zh ? '望远镜转向中…' : 'SLEWING…'}</div>}
        </div>
        <div style={{ textAlign: 'center', fontSize: 12, lineHeight: 1.6, padding: '0 16px' }}>
          <div style={{ color: '#e69b28', letterSpacing: 2 }}>{`${idx + 1}/${SCOPE_TARGETS.length} · ${zh ? t.zh : t.en}`}</div>
          <div style={{ opacity: 0.8, fontSize: 11 }}>{zh ? t.zhSub : t.enSub}</div>
          <div style={{ marginTop: 6, display: 'flex', gap: 8, justifyContent: 'center', pointerEvents: 'auto' }}>
            <button className="nn-chip" onClick={() => window.dispatchEvent(new CustomEvent('pw:l2-scope-cycle', { detail: -1 }))}>◀</button>
            <button className="nn-chip" onClick={() => window.dispatchEvent(new CustomEvent('pw:l2-scope-cycle', { detail: 1 }))}>{zh ? '下一个 · E' : 'NEXT · E'}</button>
            <button className="nn-chip" onClick={() => window.dispatchEvent(new CustomEvent('pw:l2-scope-leave'))}>{zh ? '离开 · Q' : 'LEAVE · Q'}</button>
          </div>
        </div>
        <style>{'@keyframes pw-scope-drift{from{transform:scale(1.04) rotate(0deg)}to{transform:scale(1.1) rotate(2.5deg)}}'}</style>
      </div>
    )
  }
  if (!l2Ui.prompt) return null
  const text = l2Ui.prompt === 'scope' ? (zh ? '用望远镜观星' : 'Look through the telescope') : (zh ? '呼叫电梯' : 'Call the elevator')
  // a button so phones can tap it (there is no E key on touch); on touch it sits above the walk hint pill (bottom 190px), which sits above the joystick / jump buttons
  return (
    <button
      type="button"
      data-testid="l2-prompt"
      onClick={(e) => { e.stopPropagation(); window.dispatchEvent(new CustomEvent('pw:l2-interact')) }}
      onPointerDown={(e) => e.stopPropagation()}
      style={{ position: 'absolute', left: '50%', bottom: isTouch ? 'calc(252px + env(safe-area-inset-bottom, 0px))' : 170, transform: 'translateX(-50%)', zIndex: 20, minHeight: 40, maxWidth: 'calc(100vw - 32px)', padding: '8px 14px', background: 'rgba(8,13,22,0.88)', border: '2px solid #ff2bd6', color: '#fff', fontFamily: 'var(--font-pixel, monospace)', fontSize: 12, pointerEvents: 'auto', cursor: 'pointer', touchAction: 'manipulation' }}
    >
      <span style={{ background: '#ff2bd6', padding: '2px 6px', marginRight: 8 }}>{isTouch ? (zh ? '点击' : 'TAP') : 'E'}</span>{text}
    </button>
  )
}
