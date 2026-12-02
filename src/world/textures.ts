import * as THREE from 'three'
import { smoothTexture } from './texQuality'
import type { Locale, PortfolioContent, Project, Sign } from '@/types/portfolio'
import { t } from '@/state'

export const NEON_PALETTE = ['#ff2bd6', '#00e5ff', '#ffb000', '#8f6bff'] as const
export const WIN_PALETTE = ['#00e5ff', '#ff2bd6', '#ffb000', '#9a8cff', '#dff6ff'] as const

export type RGB = [number, number, number]

export function hexToUnitRgb(hex: string): RGB {
  const clean = hex.replace('#', '')
  const n = parseInt(clean.slice(0, 6), 16)
  if (Number.isNaN(n)) return [0, 0.9, 1]
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

export function scaleRgb(c: RGB, k: number): RGB {
  return [c[0] * k, c[1] * k, c[2] * k]
}

export function makePixelCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return smoothTexture(tex)
}

/** 1x64 vertical sky gradient (#03040a -> #0d0a28 -> #2c1048) matching neon-noir-mockup.html. */
export function createNeonSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 64)
    grad.addColorStop(0, '#03040a')
    grad.addColorStop(0.55, '#0d0a28')
    grad.addColorStop(1, '#2c1048')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1, 64)
  }
  return makePixelCanvasTexture(canvas)
}

/** 64x64 repeating illuminated tower window texture from neon-noir-mockup.html. */
export function createWindowGridTexture(
  baseHex: string,
  density: number,
  rnd: () => number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = baseHex
    ctx.fillRect(0, 0, 64, 64)
    for (let y = 2; y < 64; y += 4) {
      for (let x = 2; x < 64; x += 3) {
        const r = rnd()
        if (r < density) {
          ctx.fillStyle = WIN_PALETTE[Math.floor(rnd() * WIN_PALETTE.length)]
          ctx.fillRect(x, y, 2, 2)
        } else if (r < density + 0.35) {
          ctx.fillStyle = '#ffffff09'
          ctx.fillRect(x, y, 2, 2)
        }
      }
    }
  }
  const tex = makePixelCanvasTexture(canvas)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

/* ───────────── Merged Box Builder with sRGB -> pow(v, 2.2) Linear Vertex Colors ───────────── */

export interface MergedGeoBuffers {
  p: number[]
  u: number[]
  c: number[]
}

export function createGeoBuffers(): MergedGeoBuffers {
  return { p: [], u: [], c: [] }
}

export function pushQuad(
  g: MergedGeoBuffers,
  a: RGB,
  b: RGB,
  c2: RGB,
  d: RGB,
  uw: number,
  vh: number,
  col: RGB,
  uvOrigin: [number, number] | null,
): void {
  g.p.push(...a, ...b, ...c2, ...a, ...c2, ...d)
  const U: [[number, number], [number, number], [number, number], [number, number]] = uvOrigin
    ? [
        [uvOrigin[0], uvOrigin[1]],
        [uvOrigin[0] + uw, uvOrigin[1]],
        [uvOrigin[0] + uw, uvOrigin[1] + vh],
        [uvOrigin[0], uvOrigin[1] + vh],
      ]
    : [
        [0.004, 0.004],
        [0.004, 0.004],
        [0.004, 0.004],
        [0.004, 0.004],
      ]
  g.u.push(...U[0], ...U[1], ...U[2], ...U[0], ...U[2], ...U[3])
  const lin: RGB = [
    Math.pow(Math.max(0, col[0]), 2.2),
    Math.pow(Math.max(0, col[1]), 2.2),
    Math.pow(Math.max(0, col[2]), 2.2),
  ]
  for (let i = 0; i < 6; i++) g.c.push(...lin)
}

export function pushBox(
  g: MergedGeoBuffers,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  col: RGB,
  textured: boolean,
  rnd?: () => number,
): void {
  const x0 = x - w / 2
  const x1 = x + w / 2
  const y0 = y
  const y1 = y + h
  const z0 = z - d / 2
  const z1 = z + d / 2
  const o: [number, number] | null = textured && rnd ? [rnd() * 8, rnd() * 8] : null
  const s = 1 / 32

  pushQuad(g, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], d * s, h * s, col, o)
  pushQuad(g, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], d * s, h * s, col, o)
  pushQuad(g, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], w * s, h * s, col, o)
  pushQuad(g, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], w * s, h * s, col, o)
  pushQuad(
    g,
    [x0, y1, z1],
    [x1, y1, z1],
    [x1, y1, z0],
    [x0, y1, z0],
    0,
    0,
    textured ? [0.02, 0.022, 0.04] : scaleRgb(col, 0.55),
    null,
  )
}

export function buildMergedBufferGeometry(g: MergedGeoBuffers): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

/* ───────────── Live 128x72 Project Showcase Screen Controller (v3.1) ───────────── */

export interface ProjectShowcaseController {
  texture: THREE.CanvasTexture
  material: THREE.MeshBasicMaterial
  update: (tick: number, pauseAutoCycle?: boolean) => void
  setIndex: (index: number) => void
  getIndex: () => number
  advance: (delta?: number) => void
  dispose: () => void
}

export function createProjectShowcaseController(
  content: PortfolioContent,
  onIndexChange?: (index: number) => void,
): ProjectShowcaseController {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 72
  const ctx = canvas.getContext('2d')
  const texture = makePixelCanvasTexture(canvas)
  const material = new THREE.MeshBasicMaterial({ map: texture })

  const allProjects = content.projects.length > 0 ? content.projects : []

  const items = allProjects.map((p) => {
    const cover = p.media[p.coverIndex] ?? p.media[0]
    const src =
      cover?.kind === 'image' || cover?.kind === 'gif' ? cover.src : cover?.poster ?? ''
    const img = new Image()
    img.crossOrigin = 'anonymous'
    if (src) img.src = src
    const topMetric = p.metrics[0]
    const metricText = topMetric
      ? `${topMetric.value.toUpperCase()} · ${topMetric.label.en.toUpperCase()}`
      : p.status.toUpperCase()
    return {
      img,
      titleEn: p.shortTitle.en.toUpperCase(),
      titleZh: p.shortTitle.zh,
      metricText,
      stackText: p.stack.slice(0, 4).join(' · ').toUpperCase(),
      accent: p.tabColor || '#00e5ff',
      chapter: p.chapter,
    }
  })

  let scrIdx = 0
  let scrT0 = 0
  let lastTick = 0

  const draw = (tick: number, pauseAutoCycle = false) => {
    lastTick = tick
    if (!ctx || items.length === 0) return
    const p = items[((scrIdx % items.length) + items.length) % items.length]
    const k = Math.min(1, Math.max(0, (tick - scrT0) / 20))

    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#05060d'
    ctx.fillRect(0, 0, 128, 72)

    if (p.img.complete && p.img.naturalWidth > 0) {
      const iw = 68
      const ih = 46
      ctx.drawImage(p.img, 0, 0, p.img.naturalWidth, p.img.naturalHeight, 4, 13, iw, ih)
      ctx.fillStyle = '#00000030'
      for (let y = 13; y < 59; y += 2) ctx.fillRect(4, y, iw, 1)
    } else {
      ctx.fillStyle = '#091826'
      ctx.fillRect(4, 13, 68, 46)
      ctx.fillStyle = '#12314a'
      for (let x = 10; x < 72; x += 10) ctx.fillRect(x, 13, 1, 46)
      for (let y = 19; y < 59; y += 8) ctx.fillRect(4, y, 68, 1)
    }

    ctx.strokeStyle = p.accent
    ctx.lineWidth = 1
    ctx.strokeRect(3.5, 12.5, 69, 47)

    ctx.fillStyle = p.accent
    ctx.fillRect(0, 0, 128, 9)
    ctx.fillStyle = '#05060d'
    ctx.font = '7px "Inter", sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`PROJECT ${p.chapter} // W.LI LAB`, 3, 1)

    ctx.fillStyle = '#ffffff'
    ctx.font = '8px "Inter", sans-serif'
    const words = p.titleEn.split(/\s+/).slice(0, 2)
    words.forEach((w, i) => ctx.fillText(w.slice(0, 11), 76, 14 + i * 9))

    ctx.fillStyle = p.accent
    ctx.font = '9px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
    ctx.fillText(p.titleZh.slice(0, 6), 76, 14 + words.length * 9 + 1)

    ctx.fillStyle = '#ffb000'
    ctx.font = '6px "Inter", sans-serif'
    const mw = p.metricText.split(' · ').slice(0, 2)
    mw.forEach((w, i) => ctx.fillText(w.slice(0, 13), 76, 43 + i * 7))

    ctx.fillStyle = '#8094aa'
    ctx.fillText(p.stackText.slice(0, 29), 4, 62)

    ctx.fillStyle = '#1b2a44'
    ctx.fillRect(0, 70, 128, 2)
    ctx.fillStyle = p.accent
    ctx.fillRect(0, 70, Math.floor((128 * ((tick - scrT0) % 240)) / 240), 2)

    if (k < 1) {
      ctx.fillStyle = '#05060d'
      ctx.fillRect(0, Math.floor(72 * k), 128, 72)
    }
    texture.needsUpdate = true

    if (!pauseAutoCycle && tick - scrT0 >= 240 && items.length > 0) {
      scrT0 = tick
      scrIdx = (scrIdx + 1) % items.length
      onIndexChange?.(scrIdx)
    }
  }

  draw(0)

  return {
    texture,
    material,
    update: draw,
    setIndex: (index: number) => {
      if (items.length === 0) return
      const normalized = ((index % items.length) + items.length) % items.length
      if (normalized === scrIdx) return
      scrIdx = normalized
      scrT0 = lastTick
      draw(lastTick, true)
    },
    getIndex: () => scrIdx,
    advance: (delta = 1) => {
      if (items.length === 0) return
      scrIdx = (((scrIdx + delta) % items.length) + items.length) % items.length
      scrT0 = lastTick
      draw(lastTick, true)
      onIndexChange?.(scrIdx)
    },
    dispose: () => {
      material.dispose()
      texture.dispose()
    },
  }
}

/* ───────────── Original 64x96 Pixel-Art Poster: Project Hail Mary (2026) ───────────── */

export function drawProjectHailMaryPixelPoster(canvas: HTMLCanvasElement): void {
  canvas.width = 64
  canvas.height = 96
  const g = canvas.getContext('2d')
  if (!g) return
  g.imageSmoothingEnabled = false

  const gr = g.createLinearGradient(0, 0, 0, 96)
  gr.addColorStop(0, '#020309')
  gr.addColorStop(1, '#0b1030')
  g.fillStyle = gr
  g.fillRect(0, 0, 64, 96)

  let s = 7
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 70; i++) {
    g.fillStyle = r() < 0.2 ? '#9fdcff' : '#ffffff'
    g.globalAlpha = 0.4 + r() * 0.6
    g.fillRect(Math.floor(r() * 64), Math.floor(r() * 96), 1, 1)
  }
  g.globalAlpha = 1

  // Dimming orange sun in lower-right
  for (let rr = 24; rr > 0; rr--) {
    g.fillStyle =
      rr > 21 ? '#5a1a08' : rr > 16 ? '#b8420e' : rr > 9 ? '#f08a1a' : '#ffd27a'
    g.beginPath()
    g.arc(52, 82, rr, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#ffd27a'
  for (let i = 0; i < 14; i++) {
    const a = r() * Math.PI * 2
    const d = 26 + r() * 6
    g.fillRect(Math.floor(52 + Math.cos(a) * d), Math.floor(82 + Math.sin(a) * d), 1, 1)
  }

  // Small spacecraft + ion drive plume
  g.fillStyle = '#c9ccd6'
  g.fillRect(8, 58, 22, 3)
  g.fillRect(12, 55, 6, 9)
  g.fillRect(26, 56, 3, 7)
  g.fillStyle = '#7a8090'
  g.fillRect(8, 61, 22, 1)
  g.fillStyle = '#7fe0ff'
  g.fillRect(5, 58, 3, 3)
  g.fillRect(2, 59, 3, 1)

  // Lone EVA astronaut + tether
  g.fillStyle = '#e8e8ee'
  g.fillRect(28, 34, 8, 10)
  g.fillRect(29, 30, 6, 5)
  g.fillRect(26, 36, 2, 6)
  g.fillRect(36, 35, 3, 2)
  g.fillRect(39, 33, 2, 2)
  g.fillRect(29, 44, 3, 6)
  g.fillRect(33, 44, 3, 5)
  g.fillStyle = '#e0a020'
  g.fillRect(30, 31, 4, 3)
  g.fillStyle = '#fff6c0'
  g.fillRect(31, 31, 1, 1)
  g.fillStyle = '#555b6a'
  g.fillRect(36, 42, 8, 1)
  g.fillRect(43, 43, 6, 1)

  // Title typography
  g.textBaseline = 'top'
  g.textAlign = 'left'
  g.fillStyle = '#ffd27a'
  g.font = '7px "Inter", sans-serif'
  g.fillText('PROJECT', 14, 6)
  g.fillStyle = '#ffffff'
  g.font = '10px "Inter", sans-serif'
  g.fillText('HAIL', 17, 14)
  g.fillText('MARY', 16, 24)
  g.fillStyle = '#8094aa'
  g.font = '5px "Inter", sans-serif'
  g.fillText('2026', 26, 88)
}

export function createProjectHailMaryPosterTexture(posterUrl?: string): {
  texture: THREE.CanvasTexture
  redraw: () => void
} {
  const canvas = document.createElement('canvas')
  drawProjectHailMaryPixelPoster(canvas)
  const texture = makePixelCanvasTexture(canvas)
  let loadedImg: HTMLImageElement | null = null

  const paintImg = (img: HTMLImageElement) => {
    canvas.width = img.naturalWidth || 64
    canvas.height = img.naturalHeight || 96
    const g = canvas.getContext('2d')
    if (!g) return
    g.imageSmoothingEnabled = false
    g.clearRect(0, 0, canvas.width, canvas.height)
    g.drawImage(img, 0, 0, canvas.width, canvas.height)
    texture.needsUpdate = true
  }

  if (posterUrl) {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (img.naturalWidth > 0) {
        loadedImg = img
        paintImg(img)
      }
    }
    img.src = posterUrl
  }

  return {
    texture,
    redraw: () => {
      if (loadedImg) {
        paintImg(loadedImg)
      } else {
        drawProjectHailMaryPixelPoster(canvas)
        texture.needsUpdate = true
      }
    },
  }
}

/** 64x52 Starship Bridge City Viewport Skyline Texture (v3.1). */
export function createCityViewportTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 52
  const g = canvas.getContext('2d')
  if (g) {
    g.imageSmoothingEnabled = false
    const gr = g.createLinearGradient(0, 0, 0, 52)
    gr.addColorStop(0, '#03040a')
    gr.addColorStop(1, '#2c1048')
    g.fillStyle = gr
    g.fillRect(0, 0, 64, 52)
    let seed = 29
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    let x = 0
    while (x < 64) {
      const w = 4 + Math.floor(rnd() * 7)
      const h = 14 + Math.floor(rnd() * 32)
      g.fillStyle = rnd() < 0.5 ? '#0b0d1c' : '#10132a'
      g.fillRect(x, 52 - h, w, h)
      for (let y = 52 - h + 2; y < 52; y += 3) {
        for (let xx = x + 1; xx < x + w - 1; xx += 2) {
          if (rnd() < 0.32) {
            g.fillStyle = WIN_PALETTE[Math.floor(rnd() * WIN_PALETTE.length)]
            g.fillRect(xx, y, 1, 1)
          }
        }
      }
      x += w
    }
  }
  return makePixelCanvasTexture(canvas)
}

/* ───────────── Crisp Neon Terminal Plaque & Signal Shard Textures ───────────── */

export function createHoloLabelTexture(
  lines: readonly string[],
  accentHex = '#00e5ff',
): THREE.CanvasTexture {
  const width = 160
  const height = 72
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#05060d'
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = accentHex
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, width - 2, height - 2)
    ctx.fillStyle = accentHex
    ctx.fillRect(0, 0, width, 4)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const clean = lines.slice(0, 3)
    clean.forEach((line, idx) => {
      ctx.fillStyle = idx === 0 ? accentHex : idx === 1 ? '#d8f6ff' : '#8094aa'
      ctx.font =
        idx === 0
          ? '700 12px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
          : '400 13px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
      ctx.fillText(line.slice(0, 22), width / 2, 18 + idx * 20)
    })
  }
  return makePixelCanvasTexture(canvas)
}

export function createSignalShardTexture(sign: Sign, index: number): THREE.CanvasTexture {
  const width = 160
  const height = 84
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const accent = NEON_PALETTE[index % NEON_PALETTE.length]

  if (ctx) {
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#070b18'
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, width - 2, height - 2)

    const raw = sign.message.replace(/\s+/g, ' ').trim()
    const chunkLen = /[\u3400-\u9fff]/.test(raw) ? 10 : 20
    const lines: string[] = []
    for (let i = 0; i < raw.length && lines.length < 3; i += chunkLen) {
      lines.push(raw.slice(i, i + chunkLen))
    }

    ctx.fillStyle = '#d8f6ff'
    ctx.font = '14px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    lines.forEach((ln, idx) => {
      ctx.fillText(ln, 8, 8 + idx * 17)
    })

    ctx.fillStyle = accent
    ctx.font = '10px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(`// ${sign.author.slice(0, 14)}`, 8, height - 16)
  }
  return makePixelCanvasTexture(canvas)
}

/** Crisp pixelated screen texture for Server-Room Project Bays (`bay:<projectId>`). */
export function createBayMonitorTexture(
  project: Project,
  locale: Locale,
  coverImg?: HTMLImageElement | null,
): THREE.CanvasTexture {
  const width = 128
  const height = 80
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const accent = project.tabColor || '#00e5ff'

  if (ctx) {
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#05060d'
    ctx.fillRect(0, 0, width, height)

    if (coverImg && coverImg.complete && coverImg.naturalWidth > 0) {
      const scale = Math.max(width / coverImg.naturalWidth, (height - 16) / coverImg.naturalHeight)
      const dw = Math.round(coverImg.naturalWidth * scale)
      const dh = Math.round(coverImg.naturalHeight * scale)
      ctx.drawImage(
        coverImg,
        Math.round((width - dw) / 2),
        16 + Math.round((height - 16 - dh) / 2),
        dw,
        dh,
      )
    } else {
      ctx.fillStyle = '#091824'
      ctx.fillRect(2, 16, width - 4, height - 18)
      ctx.fillStyle = '#123047'
      for (let x = 8; x < width; x += 12) ctx.fillRect(x, 16, 1, height - 18)
      for (let y = 24; y < height; y += 10) ctx.fillRect(2, y, width - 4, 1)
      ctx.fillStyle = accent
      ctx.font = '700 11px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
      ctx.textBaseline = 'top'
      ctx.fillText(t(project.shortTitle, locale).slice(0, 14), 8, 28)
      const metric = project.metrics[0]?.value ?? project.status.toUpperCase()
      ctx.fillStyle = '#ffb000'
      ctx.fillText(metric.slice(0, 14), 8, 46)
    }

    ctx.fillStyle = '#05060de6'
    ctx.fillRect(0, 0, width, 15)
    ctx.fillStyle = accent
    ctx.fillRect(0, 14, width, 2)
    ctx.font = '700 9px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
    ctx.textBaseline = 'top'
    ctx.fillText(`${project.chapter} // ${t(project.shortTitle, locale).slice(0, 12)}`, 4, 3)

    ctx.strokeStyle = accent
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, width - 2, height - 2)
  }
  return makePixelCanvasTexture(canvas)
}

export function createHazardBannerTexture(lines: readonly string[]): THREE.CanvasTexture {
  const width = 192
  const height = 64
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#05060d'
    ctx.fillRect(0, 0, width, height)
    for (let x = -16; x < width + 16; x += 12) {
      ctx.fillStyle = '#ffb000'
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x + 6, 0)
      ctx.lineTo(x + 2, 8)
      ctx.lineTo(x - 4, 8)
      ctx.closePath()
      ctx.fill()

      ctx.beginPath()
      ctx.moveTo(x, height - 8)
      ctx.lineTo(x + 6, height - 8)
      ctx.lineTo(x + 2, height)
      ctx.lineTo(x - 4, height)
      ctx.closePath()
      ctx.fill()
    }
    ctx.strokeStyle = '#ffb000'
    ctx.lineWidth = 2
    ctx.strokeRect(1, 1, width - 2, height - 2)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffb000'
    ctx.font = '700 12px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(lines[0] ?? 'SECTOR 05', width / 2, 23)
    ctx.fillStyle = '#d8f6ff'
    ctx.font = '400 13px "Inter", "Noto Sans SC", "Microsoft YaHei", sans-serif'
    ctx.fillText(lines[1] ?? 'UNDER CONSTRUCTION', width / 2, 41)
  }
  return makePixelCanvasTexture(canvas)
}
