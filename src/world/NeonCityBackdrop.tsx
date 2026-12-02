import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import type { PortfolioContent, Screen } from '@/types/portfolio'
import {
  buildMergedBufferGeometry,
  createGeoBuffers,
  createNeonSkyTexture,
  createWindowGridTexture,
  hexToUnitRgb,
  makePixelCanvasTexture,
  NEON_PALETTE,
  pushBox,
  scaleRgb,
  type ProjectShowcaseController,
  type RGB,
} from './textures'

export const CITY_SEG_LEN = 64
export const CITY_SEG_COUNT = 6
export const CITY_LOOP_LEN = CITY_SEG_LEN * CITY_SEG_COUNT // 384m seamless loop

const HANZI_WORDS = ['工程', '固件', '电路', '开放', '实验室', '数据', '芯片', '信号', '夜市'] as const

interface NeonCityBackdropProps {
  content: PortfolioContent
  projectShowcase: ProjectShowcaseController
  screen: Screen
  reducedMotion: boolean
  camZRef: React.MutableRefObject<number>
  rainStretchRef: React.MutableRefObject<number>
}

export const NeonCityBackdrop: React.FC<NeonCityBackdropProps> = ({
  content,
  projectShowcase,
  screen,
  reducedMotion,
  camZRef,
  rainStretchRef,
}) => {
  const { scene } = useThree()
  const rootRef = useRef<THREE.Group | null>(null)
  const tickRef = useRef<number>(0)

  const cityResources = useMemo(() => {
    let seed = 11
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length) % arr.length]
    const neon = (k: number): RGB => scaleRgb(hexToUnitRgb(pick(NEON_PALETTE)), k)

    const skyTex = createNeonSkyTexture()
    const winNearTex = createWindowGridTexture('#0b0e1f', 0.2, rnd)
    const winFarTex = createWindowGridTexture('#0a0c1a', 0.08, rnd)

    const bMat = new THREE.MeshBasicMaterial({
      map: winNearTex,
      vertexColors: true,
      side: THREE.DoubleSide,
    })
    const dMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    })
    const fMat = new THREE.MeshBasicMaterial({
      map: winFarTex,
      vertexColors: true,
      fog: false,
    })

    const disposables: Array<{ dispose: () => void }> = [
      skyTex,
      winNearTex,
      winFarTex,
      bMat,
      dMat,
      fMat,
    ]

    // Vertical Hanzi Neon Signs
    const signTexCache = new Map<string, THREE.CanvasTexture>()
    const fontRedraws: Array<() => void> = []

    const getHanziSignTex = (word: string): THREE.CanvasTexture => {
      const existing = signTexCache.get(word)
      if (existing) return existing
      const c = document.createElement('canvas')
      c.width = 14
      c.height = 12 * word.length + 6
      const g = c.getContext('2d')
      const draw = () => {
        if (!g) return
        g.imageSmoothingEnabled = false
        g.fillStyle = '#05060d'
        g.fillRect(0, 0, c.width, c.height)
        g.strokeStyle = '#ffffff'
        g.strokeRect(0.5, 0.5, c.width - 1, c.height - 1)
        g.fillStyle = '#ffffff'
        g.font = '10px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'
        g.textBaseline = 'top'
        Array.from(word).forEach((ch, i) => g.fillText(ch, 2, 3 + i * 12))
      }
      draw()
      const t = makePixelCanvasTexture(c)
      disposables.push(t)
      fontRedraws.push(() => {
        draw()
        t.needsUpdate = true
      })
      signTexCache.set(word, t)
      return t
    }

    // 4 Animated Street Billboards (Projects Marquee, Cycling Metrics, ESP32 Scope, HIRE ME + Email) + Project Screen
    const ads = [0, 1, 2, 3].map(() => {
      const c = document.createElement('canvas')
      c.width = 64
      c.height = 36
      const g = c.getContext('2d')
      const t = makePixelCanvasTexture(c)
      disposables.push(t)
      return { c, g, t }
    })
    const adMats = [
      ...ads.map((a) => {
        const m = new THREE.MeshBasicMaterial({ map: a.t })
        disposables.push(m)
        return m
      }),
      projectShowcase.material,
    ]

    const activeProjects = content.projects.filter(
      (p) => p.chapter !== '00' && p.status !== 'under-excavation',
    )
    const marqueeMsg =
      (activeProjects.map((p) => p.shortTitle.en.toUpperCase()).join(' // ') ||
        'MOTIONTRACK // INTERNSHIP NOTEBOOK // PEBBLE // HARDWARE LAB') + ' // '
    const emailShort = content.profile.email
      .replace(/^mailto:/i, '')
      .replace(/\.ca$|\.com$/i, '')
      .toUpperCase()
      .slice(0, 16)
    const metricCards: Array<[string, string]> = [
      ['320+', 'UNIT TESTS'],
      ['90%+', 'REP DETECT'],
      ['10', 'FW ENGINEERS'],
      ['v2.3', 'PEBBLE'],
    ]

    const drawAds = (tick: number) => {
      const [a, b, o, h] = ads
      if (a.g) {
        a.g.imageSmoothingEnabled = false
        a.g.fillStyle = '#05060d'
        a.g.fillRect(0, 0, 64, 36)
        a.g.fillStyle = '#ff2bd6'
        a.g.fillRect(0, 0, 64, 2)
        a.g.fillRect(0, 34, 64, 2)
        a.g.font = '8px "Inter", sans-serif'
        a.g.textBaseline = 'top'
        a.g.fillStyle = '#00e5ff'
        const off = -((tick * 0.6) % 330)
        a.g.fillText(marqueeMsg + marqueeMsg, off, 7)
        a.g.fillStyle = '#ffb000'
        a.g.fillText('W.LI PROJECTS', 3, 22)
        a.t.needsUpdate = true
      }
      if (b.g) {
        const met = metricCards[Math.floor(tick / 90) % metricCards.length]
        b.g.imageSmoothingEnabled = false
        b.g.fillStyle = '#05060d'
        b.g.fillRect(0, 0, 64, 36)
        b.g.strokeStyle = '#ffb000'
        b.g.strokeRect(0.5, 0.5, 63, 35)
        b.g.fillStyle = '#ffb000'
        b.g.font = '14px "Inter", sans-serif'
        b.g.textBaseline = 'top'
        b.g.fillText(met[0], 4, 4)
        b.g.fillStyle = '#d8f6ff'
        b.g.font = '7px "Inter", sans-serif'
        b.g.fillText(met[1], 4, 24)
        b.t.needsUpdate = true
      }
      if (o.g) {
        o.g.imageSmoothingEnabled = false
        o.g.fillStyle = '#02140f'
        o.g.fillRect(0, 0, 64, 36)
        o.g.fillStyle = '#0a3a2c'
        for (let x = 0; x < 64; x += 8) o.g.fillRect(x, 0, 1, 36)
        for (let y = 0; y < 36; y += 6) o.g.fillRect(0, y, 64, 1)
        o.g.fillStyle = '#38ff9c'
        for (let x = 0; x < 64; x++) {
          const y =
            20 + Math.round(Math.sin(x * 0.25 + tick * 0.08) * 8 * Math.sin(tick * 0.01 + x * 0.02))
          o.g.fillRect(x, y, 1, 1)
        }
        o.g.font = '6px "Inter", sans-serif'
        o.g.textBaseline = 'top'
        o.g.fillText('ESP32 // MPU6050 LIVE', 2, 2)
        o.t.needsUpdate = true
      }
      if (h.g) {
        const on = Math.floor(tick / 30) % 2 === 0
        h.g.imageSmoothingEnabled = false
        h.g.fillStyle = on ? '#ff2bd6' : '#05060d'
        h.g.fillRect(0, 0, 64, 36)
        h.g.fillStyle = on ? '#05060d' : '#ff2bd6'
        h.g.font = '11px "Inter", sans-serif'
        h.g.textBaseline = 'top'
        h.g.fillText('HIRE ME', 6, 4)
        h.g.font = '6px "Inter", sans-serif'
        h.g.fillText('WINTER 2027 CO-OP', 2, 20, 60)
        h.g.fillText(emailShort || 'W624LI@UWATERLOO', 3, 28)
        h.t.needsUpdate = true
      }
      projectShowcase.update(tick)
    }
    drawAds(0)

    const container = new THREE.Group()
    const segs: Array<{ grp: THREE.Group; z: number }> = []
    const flickerSigns: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number }> = []
    const cableLineMat = new THREE.LineBasicMaterial({ color: 0x2a3150 })
    const bbPlaneGeo = new THREE.PlaneGeometry(11, 6.2)
    disposables.push(cableLineMat, bbPlaneGeo)

    const makeSeg = (): THREE.Group => {
      const grp = new THREE.Group()
      const B = createGeoBuffers()
      const D = createGeoBuffers()

      for (const side of [-1, 1] as const) {
        let z = 0
        const fx = side * 12
        while (z > -CITY_SEG_LEN) {
          const d = 6 + rnd() * 9
          const w = 7 + rnd() * 7
          const h = 14 + rnd() * 52
          const x = side * (12 + w / 2)
          const zc = z - d / 2
          const tn = 0.78 + rnd() * 0.3
          pushBox(B, x, 0, zc, w, h, d, [tn * 0.85, tn * 0.9, tn], true, rnd)
          let top = h
          if (h > 22 && rnd() < 0.7) {
            const tw = w * (0.5 + rnd() * 0.3)
            const td = d * (0.55 + rnd() * 0.3)
            const h2 = 6 + rnd() * h * 0.45
            const ox = x + (side * (w - tw)) / 2
            pushBox(B, ox, top, zc, tw, h2, td, [tn * 0.8, tn * 0.85, tn], true, rnd)
            top += h2
            if (rnd() < 0.5) pushBox(D, ox - (side * tw) / 2, top - 0.3, zc, 0.3, 0.3, td, neon(1), false)
          }
          if (rnd() < 0.5) {
            const ah = 4 + rnd() * 10
            pushBox(D, x, top, zc, 0.3, ah, 0.3, [0.12, 0.13, 0.2], false)
            pushBox(D, x, top + ah, zc, 0.6, 0.5, 0.6, [1, 0.12, 0.12], false)
          }
          if (rnd() < 0.35) {
            pushBox(D, x - side * w * 0.2, top, zc + d * 0.2, 2, 1.2, 1.6, [0.1, 0.11, 0.16], false)
          }
          for (let y = 7 + rnd() * 4; y < h - 3; y += 5 + rnd() * 6) {
            if (rnd() < 0.55) {
              pushBox(D, fx - side * 0.2, y, zc, 0.4, 0.22, d * 0.92, rnd() < 0.25 ? neon(1) : neon(0.32), false)
            }
          }
          if (rnd() < 0.55) pushBox(D, fx - side * 0.12, 0, zc + d / 2 - 0.2, 0.25, h, 0.25, neon(1), false)
          if (rnd() < 0.6) pushBox(D, fx - side * 0.12, h - 0.1, zc, 0.22, 0.22, d, neon(0.95), false)
          if (rnd() < 0.85) {
            const c = neon(0.7)
            pushBox(D, fx - side * 0.5, 2.5, zc, 1, 0.12, d * 0.82, c, false)
            pushBox(D, fx - side * 0.06, 0.3, zc, 0.12, 2.2, d * 0.72, scaleRgb(c, 0.32), false)
            pushBox(D, fx - side * 2.4, 0.015, zc, 2.8, 0.01, d * 0.55, scaleRgb(c, 0.16), false)
          }
          if (rnd() < 0.4) {
            const wd = pick(HANZI_WORDS)
            const sm = new THREE.MeshBasicMaterial({
              map: getHanziSignTex(wd),
              color: pick(NEON_PALETTE),
              transparent: true,
              blending: THREE.AdditiveBlending,
            })
            const sh = 1.5 * wd.length + 0.6
            const sGeo = new THREE.PlaneGeometry(1.7, sh)
            const sMesh = new THREE.Mesh(sGeo, sm)
            sMesh.position.set(fx - side * 0.9, 4 + rnd() * Math.max(2, h - sh - 6) + sh / 2, zc)
            sMesh.rotation.y = (-side * Math.PI) / 2
            grp.add(sMesh)
            flickerSigns.push({ mesh: sMesh, mat: sm, phase: rnd() * 9 })
            disposables.push(sm, sGeo)
            pushBox(D, fx - side * 0.45, sMesh.position.y, zc, 0.9, 0.15, 0.15, [0.1, 0.1, 0.14], false)
          }
          if (h > 26 && rnd() < 0.38) {
            const bb = new THREE.Mesh(bbPlaneGeo, pick(adMats))
            const by = 14 + rnd() * (h - 24)
            bb.position.set(fx - side * 0.25, by + 3.1, zc)
            bb.rotation.y = (-side * Math.PI) / 2
            grp.add(bb)
            pushBox(D, fx - side * 0.15, by - 0.3, zc, 0.3, 6.8, 11.6, [0.06, 0.06, 0.09], false)
          }
          z -= d + rnd() * 1.4
        }

        // Second outer row of tall megatowers (with big project screens on back-row towers)
        let z2 = 0
        while (z2 > -CITY_SEG_LEN) {
          const d = 10 + rnd() * 14
          const w = 10 + rnd() * 10
          const h = 50 + rnd() * 110
          const xf = side * (30 + rnd() * 14)
          const x = xf + (side * w) / 2
          const zc = z2 - d / 2
          const tn = 0.6 + rnd() * 0.25
          if (d > 15 && rnd() < 0.45) {
            const sw = Math.min(d - 2, 18)
            const sh = sw * 0.5625
            const sGeo = new THREE.PlaneGeometry(sw, sh)
            disposables.push(sGeo)
            const mat = rnd() < 0.5 ? projectShowcase.material : pick(adMats)
            const bb = new THREE.Mesh(sGeo, mat)
            const by = 24 + rnd() * 30
            bb.position.set(xf - side * 0.3, by, zc)
            bb.rotation.y = (-side * Math.PI) / 2
            grp.add(bb)
            pushBox(D, xf - side * 0.15, by - sw * 0.3, zc, 0.3, sw * 0.6, sw + 0.6, [0.06, 0.06, 0.09], false)
          }
          pushBox(B, x, 0, zc, w, h, d, [tn * 0.85, tn * 0.9, tn], true, rnd)
          let top = h
          if (rnd() < 0.7) {
            const h2 = 10 + rnd() * 30
            pushBox(B, x, top, zc, w * 0.65, h2, d * 0.65, [tn * 0.8, tn * 0.85, tn], true, rnd)
            top += h2
          }
          if (rnd() < 0.55) {
            const c = neon(0.9)
            const ww = w * 0.65 + 0.2
            const dd = d * 0.65 + 0.2
            pushBox(D, x, top - 1, zc + dd / 2, ww, 0.35, 0.2, c, false)
            pushBox(D, x, top - 1, zc - dd / 2, ww, 0.35, 0.2, c, false)
            pushBox(D, x + ww / 2, top - 1, zc, 0.2, 0.35, dd, c, false)
            pushBox(D, x - ww / 2, top - 1, zc, 0.2, 0.35, dd, c, false)
          }
          pushBox(D, x, top, zc, 0.4, 6 + rnd() * 8, 0.4, [0.12, 0.13, 0.2], false)
          z2 -= d + rnd() * 3
        }

        // Street Lamps + Sidewalks
        for (let lz = -4; lz > -CITY_SEG_LEN; lz -= 14) {
          const lx = side * 10.4
          pushBox(D, lx, 0, lz, 0.22, 6.2, 0.22, [0.07, 0.08, 0.11], false)
          pushBox(D, lx - side * 0.7, 6, lz, 1.5, 0.16, 0.16, [0.07, 0.08, 0.11], false)
          pushBox(D, lx - side * 1.3, 5.75, lz, 0.7, 0.22, 0.45, [1, 0.82, 0.55], false)
          pushBox(D, lx - side * 1.3, 0.02, lz, 3, 0.01, 3, [0.16, 0.13, 0.09], false)
        }
        pushBox(D, side * 11, 0, -CITY_SEG_LEN / 2, 2, 0.22, CITY_SEG_LEN, [0.045, 0.05, 0.075], false)
        pushBox(D, side * 10, 0.22, -CITY_SEG_LEN / 2, 0.08, 0.04, CITY_SEG_LEN, neon(0.5), false)
      }

      // Tron Street Grid
      const cy = hexToUnitRgb('#00e5ff')
      pushBox(D, 0, -0.2, -CITY_SEG_LEN / 2, 90, 0.2, CITY_SEG_LEN, [0.02, 0.022, 0.04], false)
      for (let z = 0; z > -CITY_SEG_LEN; z -= 4) {
        pushBox(D, 0, 0.012, z, 19.6, 0.01, 0.07, scaleRgb(cy, 0.28), false)
      }
      for (let x = -8; x <= 8; x += 4) {
        pushBox(D, x, 0.012, -CITY_SEG_LEN / 2, 0.07, 0.01, CITY_SEG_LEN, scaleRgb(cy, x === 0 ? 0.1 : 0.28), false)
      }
      for (const sd of [-1, 1] as const) {
        pushBox(D, sd * 9.8, 0.013, -CITY_SEG_LEN / 2, 0.14, 0.01, CITY_SEG_LEN, cy, false)
      }
      for (let z = -2; z > -CITY_SEG_LEN; z -= 6) {
        pushBox(D, 0, 0.01, z, 0.22, 0.01, 2.6, [0, 0.55, 0.65], false)
      }

      // Overhead Sky Bridge
      if (rnd() < 0.7) {
        const by = 16 + rnd() * 16
        const bz = -10 - rnd() * (CITY_SEG_LEN - 20)
        pushBox(B, 0, by, bz, 24, 1.8, 3.4, [0.8, 0.85, 0.95], true, rnd)
        pushBox(D, 0, by - 0.06, bz, 24, 0.12, 3.6, neon(1), false)
        pushBox(D, 0, by + 1.8, bz + 1.6, 24, 0.1, 0.1, neon(0.6), false)
        pushBox(D, 0, by + 1.8, bz - 1.6, 24, 0.1, 0.1, neon(0.6), false)
      }

      // Sagging Overhead Cables
      const cp: number[] = []
      for (let k = 0; k < 4; k++) {
        const y = 13 + rnd() * 20
        const zc = -rnd() * CITY_SEG_LEN
        const sag = 1 + rnd() * 2
        for (let i = 0; i < 8; i++) {
          const a = -12 + i * 3
          const b = a + 3
          const fy = (v: number) => y - sag * (1 - (v / 12) ** 2)
          cp.push(a, fy(a), zc, b, fy(b), zc)
        }
      }
      const cg = new THREE.BufferGeometry()
      cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3))
      disposables.push(cg)
      grp.add(new THREE.LineSegments(cg, cableLineMat))

      const bGeo = buildMergedBufferGeometry(B)
      const dGeo = buildMergedBufferGeometry(D)
      disposables.push(bGeo, dGeo)
      grp.add(new THREE.Mesh(bGeo, bMat), new THREE.Mesh(dGeo, dMat))
      container.add(grp)
      return grp
    }

    for (let i = 0; i < CITY_SEG_COUNT; i++) {
      const grp = makeSeg()
      const z = -i * CITY_SEG_LEN
      grp.position.z = z
      segs.push({ grp, z })
    }

    // Distant Megatowers + Blinking Aviation Lights
    const FG = createGeoBuffers()
    const farGroup = new THREE.Group()
    for (let i = 0; i < 14; i++) {
      const side = i % 2 ? 1 : -1
      const w = 18 + rnd() * 26
      const h = 180 + rnd() * 200
      const x = side * (110 + rnd() * 160)
      const z = -180 - rnd() * 260
      pushBox(FG, x, 0, z, w, h, w, [0.42, 0.42, 0.55], true, rnd)
      pushBox(FG, x, h, z, 1, 14, 1, [0.3, 0.3, 0.4], false)
    }
    const fgGeo = buildMergedBufferGeometry(FG)
    const aviGeo = new THREE.BoxGeometry(1.6, 1.6, 1.6)
    const aviMat = new THREE.MeshBasicMaterial({ color: 0xff2020, fog: false })
    disposables.push(fgGeo, aviGeo, aviMat)
    farGroup.add(new THREE.Mesh(fgGeo, fMat))
    const aviLights: THREE.Mesh[] = []
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(aviGeo, aviMat)
      m.position.set((i % 2 ? 1 : -1) * (110 + rnd() * 160), 180 + rnd() * 200, -180 - rnd() * 260)
      farGroup.add(m)
      aviLights.push(m)
    }
    container.add(farGroup)

    // Instanced Ground Cars (40), Tron Light Cycles (10), Pedestrians (170), and Flying Cars (34)
    const makeInst = (w: number, h: number, d: number, count: number, opts: THREE.MeshBasicMaterialParameters) => {
      const geo = new THREE.BoxGeometry(w, h, d)
      const mat = new THREE.MeshBasicMaterial(opts)
      const im = new THREE.InstancedMesh(geo, mat, count)
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      im.frustumCulled = false
      container.add(im)
      disposables.push(geo, mat, im)
      return im
    }

    const colTmp = new THREE.Color()
    const GC = 40
    const gBody = makeInst(1.9, 0.9, 4.2, GC, { color: 0x0c0e1b })
    const gTop = makeInst(1.6, 0.55, 2.2, GC, { color: 0x131829 })
    const gHead = makeInst(1.7, 0.22, 0.1, GC, { color: 0xfff2cf })
    const gTail = makeInst(1.7, 0.2, 0.1, GC, { color: 0xff2030 })
    const gGlow = makeInst(2.1, 0.04, 4.4, GC, { color: 0xffffff })
    const gBeam = makeInst(1.5, 0.02, 7, GC, { color: 0x3a3626 })
    const gcData = Array.from({ length: GC }, (_, i) => {
      const dir = i % 2 ? 1 : -1
      const x = -dir * (2.2 + (i % 4 < 2 ? 0 : 3.3))
      gGlow.setColorAt(i, colTmp.set(pick(NEON_PALETTE)))
      return { x, z: -rnd() * CITY_LOOP_LEN, v: dir * (0.3 + rnd() * 0.35) }
    })

    const LC = 10
    const lBody = makeInst(0.55, 0.75, 2.3, LC, { color: 0x05060d })
    const lStripe = makeInst(0.6, 0.14, 2.4, LC, { color: 0xffffff })
    const lTrail = makeInst(0.22, 1.5, 1, LC, {
      color: 0xffffff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const lcData = Array.from({ length: LC }, (_, i) => {
      const c = NEON_PALETTE[i % 3]
      lStripe.setColorAt(i, colTmp.set(c))
      lTrail.setColorAt(i, colTmp.set(c))
      return {
        x: (rnd() - 0.5) * 14,
        z: -rnd() * CITY_LOOP_LEN,
        v: (i % 2 ? 1 : -1) * (0.9 + rnd() * 0.6),
        ph: rnd() * 9,
      }
    })

    const PN = 170
    const pBody = makeInst(0.55, 1.25, 0.38, PN, { color: 0xffffff })
    const pHead = makeInst(0.36, 0.36, 0.36, PN, { color: 0xffffff })
    const pUmb = makeInst(1.5, 0.08, 1.5, PN, { color: 0xffffff, transparent: true, opacity: 0.85 })
    const pStick = makeInst(0.06, 1, 0.06, PN, { color: 0xffffff })
    const pVis = makeInst(0.3, 0.08, 0.05, PN, { color: 0x00e5ff })
    const coats = ['#3a4266', '#4a3352', '#2e3650', '#5a4a6e', '#2f4a52']
    const skins = ['#c99a7a', '#8a5f45', '#e0b899', '#5c3d2e']
    const ppData = Array.from({ length: PN }, (_, i) => {
      const side = i % 2 ? 1 : -1
      pBody.setColorAt(i, colTmp.set(pick(coats)))
      pHead.setColorAt(i, colTmp.set(pick(skins)))
      const nc = pick(NEON_PALETTE)
      pUmb.setColorAt(i, colTmp.set(nc).multiplyScalar(0.55))
      pStick.setColorAt(i, colTmp.set(nc))
      return {
        x: side * (10.5 + rnd() * 1.2),
        z: -rnd() * CITY_LOOP_LEN,
        v: (rnd() < 0.5 ? -1 : 1) * (0.02 + rnd() * 0.035),
        u: rnd() < 0.42,
        vis: rnd() < 0.25,
        ph: rnd() * 9,
        h: 0.9 + rnd() * 0.2,
      }
    })

    // 34 Flying Cars (instanced!)
    const FC = 34
    const fBody = makeInst(2.4, 0.7, 1.2, FC, { color: 0x10121e })
    const fTop = makeInst(1.2, 0.4, 1.0, FC, { color: 0x161a2c })
    const fGlow = makeInst(2.0, 0.06, 1.0, FC, { color: 0xffffff })
    const fcData = Array.from({ length: FC }, (_, i) => {
      const along = i % 3 === 0
      fGlow.setColorAt(i, colTmp.set(NEON_PALETTE[(i + 1) % 4]))
      return {
        along,
        x: along ? (rnd() < 0.5 ? -5 : 5) : (rnd() - 0.5) * 60,
        y: 14 + rnd() * 34,
        z: -rnd() * CITY_LOOP_LEN,
        v: (rnd() < 0.5 ? -1 : 1) * (0.18 + rnd() * 0.3),
      }
    })

    for (const m of [gGlow, lStripe, lTrail, pBody, pHead, pUmb, pStick, fGlow]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    }

    // Floating Wireframe Cyan Holo Chip over Title Avenue
    const chipGroup = new THREE.Group()
    const chipMat = new THREE.LineBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
    })
    const chipOuterGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(10, 1.4, 10))
    const chipInnerGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(5, 1.8, 5))
    const chipPinGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.5, 0.3, 2))
    disposables.push(chipMat, chipOuterGeo, chipInnerGeo, chipPinGeo)
    chipGroup.add(new THREE.LineSegments(chipOuterGeo, chipMat))
    const chipInner = new THREE.LineSegments(chipInnerGeo, chipMat)
    chipGroup.add(chipInner)
    for (let i = 0; i < 8; i++) {
      for (const s of [-1, 1] as const) {
        const p = new THREE.LineSegments(chipPinGeo, chipMat)
        p.position.set(-4.4 + i * 1.25, 0, s * 6)
        chipGroup.add(p)
        const q = new THREE.LineSegments(chipPinGeo, chipMat)
        q.rotation.y = Math.PI / 2
        q.position.set(s * 6, 0, -4.4 + i * 1.25)
        chipGroup.add(q)
      }
    }
    chipGroup.rotation.x = 0.5
    container.add(chipGroup)

    // 1,800 Neon Rain Streaks
    const rainCount = 1800
    const rainPos = new Float32Array(rainCount * 6)
    for (let i = 0; i < rainCount; i++) {
      const rx = (rnd() - 0.5) * 48
      const ry = rnd() * 44
      const rz = (rnd() - 0.5) * 90
      rainPos.set([rx, ry, rz, rx - 0.05, ry - 0.9, rz], i * 6)
    }
    const rainGeo = new THREE.BufferGeometry()
    rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3))
    const rainMat = new THREE.LineBasicMaterial({
      color: 0x7f9aff,
      transparent: true,
      opacity: 0.42,
    })
    const rainLines = new THREE.LineSegments(rainGeo, rainMat)
    rainLines.frustumCulled = false
    container.add(rainLines)
    disposables.push(rainGeo, rainMat)

    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => fontRedraws.forEach((fn) => fn()))
    }

    return {
      skyTex,
      container,
      segs,
      farGroup,
      aviLights,
      flickerSigns,
      drawAds,
      instanced: {
        gBody,
        gTop,
        gHead,
        gTail,
        gGlow,
        gBeam,
        gcData,
        lBody,
        lStripe,
        lTrail,
        lcData,
        pBody,
        pHead,
        pUmb,
        pStick,
        pVis,
        ppData,
        fBody,
        fTop,
        fGlow,
        fcData,
      },
      chipGroup,
      chipInner,
      rainLines,
      rainGeo,
      rainCount,
      dummy: new THREE.Object3D(),
      dispose: () => disposables.forEach((d) => d.dispose()),
    }
  }, [content, projectShowcase])

  // Mount background + fog + city container
  const outdoorFog = useMemo(() => new THREE.FogExp2(0x150d2e, 0.0078), [])
  const indoorFog = useMemo(() => new THREE.FogExp2(0x070818, 0.011), [])
  const indoorBg = useMemo(() => new THREE.Color(0x04050b), [])

  useEffect(() => {
    scene.background = cityResources.skyTex
    scene.fog = outdoorFog
    const holder = rootRef.current
    if (holder) holder.add(cityResources.container)
    return () => {
      if (holder) holder.remove(cityResources.container)
      cityResources.dispose()
    }
  }, [cityResources, outdoorFog, scene])

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.05)
    const stepScale = dt * 60
    tickRef.current += reducedMotion ? 0 : stepScale
    const t = tickRef.current

    const indoors = screen === 'play' && camera.position.y < 0
    if (indoors) {
      if (scene.background !== indoorBg) scene.background = indoorBg
      if (scene.fog !== indoorFog) scene.fog = indoorFog
      cityResources.container.visible = false
      if (!reducedMotion && Math.floor(t) % 3 === 0) {
        projectShowcase.update(t, true)
      }
      return
    }

    if (scene.background !== cityResources.skyTex) scene.background = cityResources.skyTex
    if (scene.fog !== outdoorFog) scene.fog = outdoorFog
    cityResources.container.visible = true

    const cz = camZRef.current

    const wrapZ = (z: number, len: number) => {
      let d = (z - cz) % len
      if (d > 48) d -= len
      if (d < -len + 48) d += len
      return cz + d
    }

    // Recycle street segments around camZ
    for (const s of cityResources.segs) {
      let d = s.z - cz
      while (d > CITY_SEG_LEN + 24) {
        s.z -= CITY_LOOP_LEN
        d -= CITY_LOOP_LEN
      }
      while (d < -(CITY_SEG_COUNT - 1) * CITY_SEG_LEN + 24) {
        s.z += CITY_LOOP_LEN
        d += CITY_LOOP_LEN
      }
      s.grp.position.z = s.z
    }

    cityResources.farGroup.position.z = cz
    cityResources.aviLights.forEach((m, i) => {
      m.visible = reducedMotion || (Math.floor(t) + i * 13) % 70 < 35
    })
    for (const fs of cityResources.flickerSigns) {
      fs.mat.opacity = reducedMotion || Math.sin(t * 0.18 + fs.phase) > -0.88 ? 1 : 0.12
    }

    if (!reducedMotion && Math.floor(t) % 3 === 0) {
      cityResources.drawAds(t)
    }

    // Update instanced traffic & sidewalk crowd
    const {
      gBody,
      gTop,
      gHead,
      gTail,
      gGlow,
      gBeam,
      gcData,
      lBody,
      lStripe,
      lTrail,
      lcData,
      pBody,
      pHead,
      pUmb,
      pStick,
      pVis,
      ppData,
      fBody,
      fTop,
      fGlow,
      fcData,
    } = cityResources.instanced
    const dmy = cityResources.dummy
    const put = (
      m: THREE.InstancedMesh,
      i: number,
      x: number,
      y: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1,
      ry = 0,
    ) => {
      dmy.position.set(x, y, z)
      dmy.scale.set(sx, sy, sz)
      dmy.rotation.set(0, ry, 0)
      dmy.updateMatrix()
      m.setMatrixAt(i, dmy.matrix)
    }

    for (let i = 0; i < gcData.length; i++) {
      const c = gcData[i]
      if (!reducedMotion) c.z += c.v * stepScale
      const z = wrapZ(c.z, CITY_LOOP_LEN)
      const f = Math.sign(c.v)
      put(gBody, i, c.x, 0.65, z)
      put(gTop, i, c.x, 1.37, z - f * 0.3)
      put(gHead, i, c.x, 0.75, z + f * 2.12)
      put(gTail, i, c.x, 0.8, z - f * 2.12)
      put(gGlow, i, c.x, 0.06, z)
      put(gBeam, i, c.x, 0.02, z + f * 5.6)
    }

    for (let i = 0; i < lcData.length; i++) {
      const c = lcData[i]
      if (!reducedMotion) c.z += c.v * stepScale
      const z = wrapZ(c.z, CITY_LOOP_LEN)
      const f = Math.sign(c.v)
      const x = c.x + Math.sin(t * 0.02 + c.ph) * 1.2
      const L = 16
      put(lBody, i, x, 0.5, z)
      put(lStripe, i, x, 0.82, z)
      put(lTrail, i, x, 0.75, z - f * (1.2 + L / 2), 1, 1, L)
    }

    for (let i = 0; i < ppData.length; i++) {
      const p = ppData[i]
      if (!reducedMotion) p.z += p.v * stepScale
      const z = wrapZ(p.z, CITY_LOOP_LEN)
      const b = reducedMotion ? 0 : Math.abs(Math.sin(t * 0.15 + p.ph)) * 0.06
      const y0 = 0.22 + b
      put(pBody, i, p.x, y0 + 0.62 * p.h, z, 1, p.h, 1)
      put(pHead, i, p.x, y0 + 1.25 * p.h + 0.2, z)
      const vs = p.vis ? 1 : 0
      put(pVis, i, p.x, y0 + 1.25 * p.h + 0.24, z + Math.sign(p.v) * 0.19, vs, vs, vs)
      const us = p.u ? 1 : 0
      put(pUmb, i, p.x, y0 + 2.35, z, us, us, us)
      put(pStick, i, p.x + 0.2, y0 + 1.85, z, us, us, us)
    }

    for (let i = 0; i < fcData.length; i++) {
      const fc = fcData[i]
      if (!reducedMotion) {
        if (fc.along) fc.z += fc.v * stepScale
        else {
          fc.x += fc.v * stepScale
          if (Math.abs(fc.x) > 40) fc.x *= -0.98
        }
      }
      const z = wrapZ(fc.z, CITY_LOOP_LEN)
      const ry = fc.along ? Math.PI / 2 : 0
      put(fBody, i, fc.x, fc.y, z, 1, 1, 1, ry)
      put(fTop, i, fc.x, fc.y + 0.5, z, 1, 1, 1, ry)
      put(fGlow, i, fc.x, fc.y - 0.4, z, 1, 1, 1, ry)
    }

    for (const m of [
      gBody,
      gTop,
      gHead,
      gTail,
      gGlow,
      gBeam,
      lBody,
      lStripe,
      lTrail,
      pBody,
      pHead,
      pUmb,
      pStick,
      pVis,
      fBody,
      fTop,
      fGlow,
    ]) {
      m.instanceMatrix.needsUpdate = true
    }

    // Floating Holo Chip over avenue during Title Screen
    cityResources.chipGroup.visible = screen === 'title'
    if (screen === 'title') {
      cityResources.chipGroup.position.set(0, 34, cz - 115)
      if (!reducedMotion) {
        cityResources.chipGroup.rotation.y += 0.006 * stepScale
        cityResources.chipInner.position.y = Math.sin(t * 0.05) * 0.4
      }
    }

    // Falling Neon Rain (active outdoors on street & rooftop; hidden indoors, in basement, or under prefers-reduced-motion)
    const showRain =
      !reducedMotion && (screen !== 'play' || (camera.position.y > 41.5 && camera.position.z > 2.4))
    cityResources.rainLines.visible = showRain
    if (showRain) {
      cityResources.rainLines.position.set(camera.position.x, camera.position.y - 22, camera.position.z)
      cityResources.rainLines.scale.y = rainStretchRef.current
      const arr = cityResources.rainGeo.attributes.position.array as Float32Array
      const fall = 0.9 * stepScale
      for (let i = 0; i < cityResources.rainCount; i++) {
        let y = arr[i * 6 + 1] - fall
        if (y < 0) y += 44
        arr[i * 6 + 1] = y
        arr[i * 6 + 4] = y - 0.9
      }
      cityResources.rainGeo.attributes.position.needsUpdate = true
    }
  })

  return <group ref={rootRef} name="neon-city-backdrop" />
}
