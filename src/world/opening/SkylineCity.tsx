import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { PortfolioContent } from '@/types/portfolio'
import type { ProjectShowcaseController } from '../textures'
import { box, geoMesh, hex, NEON, newGeo, pixTex, sc, seeded, WIN } from './geo'
import { LAB, laneAltitudeOver, laneInfo, SKY_LANES, ST } from './skyline'
import { D03, d03Enabled, exposeD03Debug, isD03Cell } from './district03'
import { District03Building } from './District03Building'
import { cityShare } from './cityShare'
import { QA_HOOKS } from '@/state/qa'

interface Props {
  content: PortfolioContent
  projectShowcase: ProjectShowcaseController
  reducedMotion: boolean
}

const WORDS = ['工程', '固件', '电路', '实验室', '芯片', '信号', '数据', '开放']
const FONT_ZH = '12px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif'

/**
 * Static Skyline Station 7 city (fixed layout, no recycling) plus instanced sky traffic and ground cars.
 * Buildings whose footprint comes within LANE_CLEARANCE of the data-driven flight lane are capped 16 below it (or dropped),
 * towers just beyond that stay tall so low sections of the path read as a canyon, the station corridor is low,
 * and sky-traffic lanes keep to altitudes/axes that never intersect the lane band.
 */
export const SkylineCity: React.FC<Props> = ({ content, projectShowcase, reducedMotion }) => {
  const d03 = useMemo(d03Enabled, [])
  const res = useMemo(() => {
    const { rnd, pick } = seeded(5)
    const nr = seeded(97).rnd
    const disposables: Array<{ dispose: () => void }> = []

    // the first random numbers used to feed the old pixel window texture; draw them anyway so the city layout stays identical
    for (let y = 2; y < 64; y += 4)
      for (let x = 2; x < 64; x += 3) if (rnd() < 0.24) pick(WIN)

    // window emissive texture (realistic: one tile = 32 m of facade, ~1.1 m bays and 3.6 m floors, sparse dim lights)
    const winCanvas = document.createElement('canvas')
    winCanvas.width = winCanvas.height = 256
    {
      const wr = seeded(31).rnd
      const g = winCanvas.getContext('2d')!
      g.fillStyle = '#000'
      g.fillRect(0, 0, 256, 256)
      const LIT = ['#ffd9a0', '#ffc58a', '#e9eef5', '#cfe2ff', '#a9c8ff', '#ffb36b']
      for (let y = 0; y < 256; y += 29)
        for (let x = 0; x < 256; x += 9) {
          const r = wr()
          // most offices are dark; lit ones vary in brightness, some are only a lamp glow at the bottom
          if (r < 0.13) {
            g.globalAlpha = 0.35 + wr() * 0.65
            g.fillStyle = LIT[Math.floor(wr() * LIT.length)]
            if (wr() < 0.3) g.fillRect(x + 1, y + 13, 7, 9)
            else g.fillRect(x + 1, y + 4, 7, 18)
          } else if (r < 0.55) {
            g.globalAlpha = 1
            g.fillStyle = '#06080c'
            g.fillRect(x + 1, y + 4, 7, 18)
          }
        }
      g.globalAlpha = 1
    }
    const winTex = pixTex(winCanvas)
    winTex.wrapS = winTex.wrapT = THREE.RepeatWrapping
    const bMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.6,
      metalness: 0.2,
      emissive: 0xffffff,
      emissiveMap: winTex,
      emissiveIntensity: 0.85,
      envMapIntensity: 0.3,
    })
    // StationOpening finds this material by name to lift the windows while the visitor watches from the co-pilot seat
    bMat.name = 'city_windows'
    const nMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
    disposables.push(winTex, bMat, nMat)

    // ---- city ----
    const cityB = newGeo()
    const cityN = newGeo()
    // District 03 trial: the replaced block is still generated (every rnd()/nr() draw happens in the same order, so all
    // neighbours stay identical), but into throwaway buffers, which drops its body, shoulder, antenna and neon.
    const sinkB = newGeo()
    const sinkN = newGeo()
    const d03Cell = { x: NaN, z: NaN, b: [0, 0], n: [0, 0] }
    for (let gx = -300; gx <= 360; gx += 28)
      for (let gz = 120; gz >= -560; gz -= 28) {
        const x = gx + (rnd() - 0.5) * 8
        const z = gz + (rnd() - 0.5) * 8
        const cell = isD03Cell(gx, gz)
        const B = cell && d03 ? sinkB : cityB
        const N = cell && d03 ? sinkN : cityN
        if (cell) Object.assign(d03Cell, { x, z, b: [B.p.length, B.p.length], n: [N.p.length, N.p.length] })
        if (Math.hypot(x - ST.x, z - ST.z) < 40 && z > -36) continue
        if (Math.hypot(x - LAB.x, z - LAB.z) < 38) continue
        const w = 10 + rnd() * 12
        const d = 10 + rnd() * 12
        const far = Math.min(1, Math.hypot(x, z + 150) / 400)
        let h = 26 + rnd() * 90 + far * 120
        const lay = laneAltitudeOver(x - w / 2, x + w / 2, z - d / 2, z + d / 2)
        if (lay !== null) h = Math.min(h, lay - 16)
        if (Math.abs(x) < 34 && z > -70 && z < -20) h = Math.min(h, 32)
        if (h < 10) continue
        const tn = 0.55 + rnd() * 0.35
        box(B, x, 0, z, w, h, d, [tn * 0.32, tn * 0.34, tn * 0.37], rnd)
        let top = h
        if (h > 50 && rnd() < 0.6) {
          const h2 = 8 + rnd() * h * 0.3
          box(B, x, top, z, w * 0.7, h2, d * 0.7, [tn * 0.3, tn * 0.32, tn * 0.35], rnd)
          top += h2
        }
        if (!(lay !== null && top > lay - 20) && rnd() < 0.5) {
          box(N, x, top, z, 0.5, 6 + rnd() * 10, 0.5, [0.15, 0.16, 0.22])
          box(N, x, top + 10, z, 0.9, 0.9, 0.9, [1, 0.15, 0.15])
        }
        // neon is sparse (a few corner strips and signs), not on every tower; the rnd() calls stay in the same order
        const c = hex(pick(NEON))
        const keep = nr()
        if (rnd() < 0.6 && keep < 0.16) box(N, x - w / 2, 0, z + d / 2, 0.3, h, 0.3, sc(c, 0.85))
        if (rnd() < 0.5 && keep > 0.8) box(N, x, top - 0.6, z + d / 2, w, 0.3, 0.25, sc(c, 0.7))
        for (let y = 8; y < h - 6; y += 7 + rnd() * 8)
          if (rnd() < 0.35) {
            const bc = sc(hex(pick(NEON)), 0.5)
            if (nr() < 0.12) box(N, x, y, z + d / 2 + 0.02, w * 0.96, 0.22, 0.1, bc)
          }
        if (cell) {
          d03Cell.b[1] = B.p.length
          d03Cell.n[1] = N.p.length
        }
      }
    if (QA_HOOKS) exposeD03Debug(d03, d03Cell, cityB, cityN) // dev, or a build opened with ?qa (tests/d03-trial.mjs)
    const cityMeshes = [geoMesh(cityB, bMat), geoMesh(cityN, nMat)]
    cityMeshes.forEach((m) => disposables.push(m.geometry))

    // ---- ground + tron streets ----
    const gndMat = new THREE.MeshStandardMaterial({ color: 0x07080e, roughness: 0.18, metalness: 0.7, envMapIntensity: 0.4 })
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), gndMat)
    gnd.rotation.x = -Math.PI / 2
    gnd.position.set(0, 0, -150)
    const SL = newGeo()
    for (let gx = -286; gx <= 374; gx += 28) box(SL, gx, 0.02, -220, 0.4, 0.02, 720, sc(hex('#ffb36b'), 0.22))
    for (let gz = 134; gz >= -574; gz -= 28) box(SL, 40, 0.02, gz, 700, 0.02, 0.4, sc(hex('#ffb36b'), 0.16))
    const streets = geoMesh(SL, nMat)
    disposables.push(gndMat, gnd.geometry, streets.geometry)

    // ---- neon hanzi signs (flicker) ----
    const signCanvases: Array<{ c: HTMLCanvasElement; w: string; col: string; t: THREE.CanvasTexture }> = []
    const drawSign = (s: { c: HTMLCanvasElement; w: string; col: string; t: THREE.CanvasTexture }) => {
      const g = s.c.getContext('2d')!
      g.fillStyle = '#000'
      g.fillRect(0, 0, s.c.width, s.c.height)
      g.strokeStyle = s.col
      g.strokeRect(0.5, 0.5, s.c.width - 1, s.c.height - 1)
      g.fillStyle = s.col
      g.font = FONT_ZH
      g.textBaseline = 'top'
      ;[...s.w].forEach((ch, i) => g.fillText(ch, 2, 3 + i * 14))
      s.t.needsUpdate = true
    }
    const signs: Array<{ m: THREE.Mesh; f: number }> = []
    for (let i = 0; i < 26; i++) {
      const w = pick(WORDS)
      const col = pick(NEON)
      const c = document.createElement('canvas')
      c.width = 16
      c.height = 14 * w.length + 6
      const t = pixTex(c)
      const entry = { c, w, col, t }
      const x = (rnd() - 0.5) * 240
      const z = -60 - rnd() * 420
      const li = laneInfo(x, z)
      if (li.d < 26) {
        i--
        continue
      }
      signCanvases.push(entry)
      drawSign(entry)
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(3, 3 * w.length * 0.9),
        new THREE.MeshBasicMaterial({ map: t, toneMapped: false }),
      )
      m.position.set(x, 14 + rnd() * 30, z + 12)
      signs.push({ m, f: rnd() * 9 })
      disposables.push(m.geometry, m.material as THREE.Material, t)
    }

    // ---- project billboards on frames ----
    const frameGeo = new THREE.BoxGeometry(22, 13, 0.6)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0b0d16, roughness: 0.5, metalness: 0.6 })
    const planeGeo = new THREE.PlaneGeometry(21, 11.8)
    disposables.push(frameGeo, frameMat, planeGeo)
    const boards = [
      [-46, 58, -110, 0.35],
      [70, 64, -150, -0.5],
      [-28, 48, -230, 0.2],
    ].map(([x, y, z, ry]) => ({ x, y, z, ry }))

    // ---- HIRE ME billboard on a pylon ----
    const hireC = document.createElement('canvas')
    hireC.width = 128
    hireC.height = 64
    const hireT = pixTex(hireC)
    disposables.push(hireT)
    const email = content.profile.email
    const drawHire = (tick: number) => {
      const g = hireC.getContext('2d')!
      const on = Math.floor(tick / 40) % 2 === 0
      g.fillStyle = on ? '#ff2bd6' : '#05060d'
      g.fillRect(0, 0, 128, 64)
      g.strokeStyle = '#ff2bd6'
      g.strokeRect(1.5, 1.5, 125, 61)
      g.fillStyle = on ? '#05060d' : '#ff2bd6'
      g.textBaseline = 'top'
      g.font = '700 22px Inter, sans-serif'
      g.fillText('HIRE ME', 12, 8)
      g.font = '400 10px Inter, sans-serif'
      g.fillText('WINTER 2027 CO-OP', 8, 36, 112)
      g.font = '400 8px Inter, sans-serif'
      g.fillText((email || '').toUpperCase(), 8, 51, 112)
      hireT.needsUpdate = true
    }
    drawHire(0)

    // ---- sky traffic (instanced) ----
    const NS = SKY_LANES.length * 7
    const sBody = new THREE.InstancedMesh(
      new THREE.BoxGeometry(2.4, 0.9, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x9aa0ad, roughness: 0.35, metalness: 0.7, envMapIntensity: 0.5 }),
      NS,
    )
    const sCab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.5, 1.8), new THREE.MeshBasicMaterial({ color: 0x7fe8ff, toneMapped: false }), NS)
    const sEng = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 0.5, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), NS)
    const sTail = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.25, 0.25, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, toneMapped: false, depthWrite: false }),
      NS,
    )
    const ships: Array<{ ln: (typeof SKY_LANES)[number]; s: number; sp: number }> = []
    SKY_LANES.forEach((ln, li) => {
      for (let k = 0; k < 7; k++) {
        const i = li * 7 + k
        ships.push({ ln, s: -300 + rnd() * 700, sp: (0.45 + rnd() * 0.5) * ln.v })
        const c = new THREE.Color(pick(NEON))
        sEng.setColorAt(i, c)
        sTail.setColorAt(i, c)
      }
    })
    const shipMeshes = [sBody, sCab, sEng, sTail]
    shipMeshes.forEach((m) => {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      m.frustumCulled = false
      disposables.push(m.geometry, m.material as THREE.Material)
    })

    // ---- ground car light streaks ----
    const NC = 220
    const cars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.4, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), NC)
    const cd: Array<{ along: number; p: number; v: number; o: number }> = []
    for (let i = 0; i < NC; i++) {
      const along = i % 2
      const lane = Math.floor(rnd() * 24)
      cd.push({ along, p: rnd() * 700, v: (rnd() < 0.5 ? -1 : 1) * (0.6 + rnd() * 0.6), o: along ? -286 + lane * 28 + 1.5 : 134 - lane * 28 + 1.5 })
      cars.setColorAt(i, new THREE.Color(i % 3 ? '#fff1d0' : '#ff3040'))
    }
    cars.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    cars.frustumCulled = false
    disposables.push(cars.geometry, cars.material as THREE.Material)

    return { cityMeshes, gnd, streets, signs, signCanvases, drawSign, boards, frameGeo, frameMat, planeGeo, hireT, drawHire, ships, shipMeshes, cars, cd, disposables }
  }, [content.profile.email, d03])

  // redraw canvas fonts once web fonts have loaded
  useEffect(() => {
    let alive = true
    const redraw = () => {
      if (!alive) return
      res.signCanvases.forEach(res.drawSign)
      res.drawHire(0)
    }
    void document.fonts?.load('12px "Noto Sans SC"').then(redraw)
    void document.fonts?.load('700 22px Inter').then(redraw)
    return () => {
      alive = false
    }
  }, [res])
  useEffect(() => () => res.disposables.forEach((d) => d.dispose()), [res])
  // the L2 observatory draws this same city (shared geometry/materials) below its terrace (ObservatoryL2)
  useEffect(() => {
    cityShare.set([...res.cityMeshes, res.gnd, res.streets])
    return () => cityShare.set(null)
  }, [res])

  const dm = useMemo(() => new THREE.Object3D(), [])
  const tick = useRef(0)
  useFrame(() => {
    const t = ++tick.current
    if (!reducedMotion) {
      if (t % 3 === 0) {
        res.drawHire(t)
      }
      // flicker neon signs
      for (const s of res.signs) {
        const f = Math.sin(t * 0.07 + s.f) + Math.sin(t * 0.31 + s.f * 2)
        ;(s.m.material as THREE.MeshBasicMaterial).opacity = 1
        s.m.visible = f > -1.7
      }
    }
    // sky ships
    const [sBody, sCab, sEng, sTail] = res.shipMeshes
    res.ships.forEach((s, i) => {
      if (!reducedMotion) s.s += s.sp
      if (s.s > 400) s.s -= 700
      if (s.s < -300) s.s += 700
      const ln = s.ln
      const x = ln.a === 'z' ? ln.x : s.s + 40
      const z = ln.a === 'z' ? -150 + s.s : ln.z
      const ry = ln.a === 'z' ? (s.sp > 0 ? Math.PI : 0) : s.sp > 0 ? -Math.PI / 2 : Math.PI / 2
      const put = (m: THREE.InstancedMesh, ox: number, oy: number, oz: number) => {
        dm.position.set(x, ln.y, z)
        dm.rotation.set(0, ry, 0)
        dm.translateX(ox)
        dm.translateY(oy)
        dm.translateZ(oz)
        dm.updateMatrix()
        m.setMatrixAt(i, dm.matrix)
      }
      put(sBody, 0, 0, 0)
      put(sCab, 0, 0.6, -1)
      put(sEng, 0, 0, 2.7)
      put(sTail, 0, 0, 5.8)
    })
    res.shipMeshes.forEach((m) => (m.instanceMatrix.needsUpdate = true))
    // ground cars
    res.cd.forEach((c, i) => {
      if (!reducedMotion) c.p = (c.p + c.v + 700) % 700
      if (c.along) {
        dm.position.set(c.o, 0.3, 134 - c.p)
        dm.rotation.set(0, 0, 0)
      } else {
        dm.position.set(-286 + c.p, 0.3, c.o)
        dm.rotation.set(0, Math.PI / 2, 0)
      }
      dm.scale.set(1, 1, 1)
      dm.updateMatrix()
      res.cars.setMatrixAt(i, dm.matrix)
    })
    res.cars.instanceMatrix.needsUpdate = true
  })

  return (
    <group name="skyline-city">
      {res.cityMeshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
      <primitive object={res.gnd} />
      <primitive object={res.streets} />
      {res.signs.map((s, i) => (
        <primitive key={i} object={s.m} />
      ))}
      {res.boards.map((b, i) => (
        <group key={i} position={[b.x, b.y, b.z]} rotation={[0, b.ry, 0]}>
          <mesh geometry={res.frameGeo} material={res.frameMat} position={[0, 0, -0.4]} />
          <mesh geometry={res.planeGeo}>
            <primitive object={projectShowcase.material} attach="material" />
          </mesh>
        </group>
      ))}
      {/* HIRE ME pylon billboard facing the station */}
      <group position={[-62, 0, -76]} rotation={[0, Math.atan2(62, 76), 0]}>
        <mesh position={[0, 24, -0.6]}>
          <boxGeometry args={[2, 48, 1.4]} />
          <meshStandardMaterial color={0x0b0d16} roughness={0.5} metalness={0.6} />
        </mesh>
        <mesh position={[0, 46, 0]}>
          <boxGeometry args={[19, 10.4, 0.5]} />
          <meshStandardMaterial color={0x0b0d16} roughness={0.5} metalness={0.6} />
        </mesh>
        <mesh position={[0, 46, 0.3]}>
          <planeGeometry args={[18, 9.4]} />
          <meshBasicMaterial map={res.hireT} toneMapped={false} />
        </mesh>
      </group>
      {res.shipMeshes.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
      <primitive object={res.cars} />
      {d03 && <District03Building position={D03.base} />}
    </group>
  )
}
