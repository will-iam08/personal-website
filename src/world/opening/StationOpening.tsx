import { QA_HOOKS } from '@/state/qa'
import { useAppStore } from '@/state'
import { boot } from '@/state/boot'
import React, { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { createGLTFLoader, extendGLTFLoader } from '../gltfLoader'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { BoardingChoice, Caption, PortfolioContent, Screen } from '@/types/portfolio'
import type { PlayerPose } from '../layout'
import { ROOFTOP_SPAWN, PLAYER_EYE_HEIGHT, LAB_SCALE, LAB_Y } from '../layout'
import type { ProjectShowcaseController } from '../textures'
import { SkylineCity } from './SkylineCity'
import type { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { PostFx, useNeonEnvironment } from './PostFx'
import { isL2Pos } from '../l2'

/** main lab floor and L2 share this camera height band (L2 is told apart by x) */
const inMainBand = (y: number) => y >= -110
import { pixTex } from './geo'
import { warnMissingClip } from '../clips'
import { refreshShuttleBoxes, shuttleTarget } from '../interact'
import { CineSampler, loadCinematic, newCineSample, type CineEvent, type CineName } from './cinematics'
import {
  ARRIVE,
  DEPART,
  LPAD,
  OPEN_OFFSET,
  SPEECH_POS,
  STCAM,
  STPAD,
} from './skyline'
import { D03_GLAZING_SEAT, d03Glazing } from './district03'

type Mode =
  | 'title' | 'arrive' | 'ramp' | 'walkout' | 'ask' | 'yes' | 'cine' | 'no' | 'landed'

interface Props {
  content: PortfolioContent
  projectShowcase: ProjectShowcaseController
  screen: Screen
  skipNonce: number
  boardingChoice: BoardingChoice
  reducedMotion: boolean
  poseRef: React.MutableRefObject<PlayerPose>
  /** authored lab loaded: its lighting is baked, so the procedural interior lights are dimmed and its Light_<n> empties are used */
  labBaked?: boolean
  labPresent?: boolean
  labLights?: Array<{ pos: [number, number, number]; color: number; intensity: number; distance: number }>
  onModelsReady: () => void
  onBoardingAsk?: () => void
  onCaption?: (c: Caption | null) => void
  onTransitionEnd?: (to: 'play' | 'title') => void
}

// shuttle: public/models/shuttle.glb (Astra's v5 model: hollow cabin + anchors, see design/cinematics/CONTRACT.md; the v4 model still works).
// researcher.glb (Astra) is exactly 1.78 m with its own clips (Idle Walk Talk Wave Shrug); the player's eye height is PLAYER_EYE_HEIGHT (1.65).
const MODELS = ['/models/station.glb', '/models/shuttle.glb', '/models/labpad.glb', '/models/researcher.glb'] as const
/** Anchor fallbacks (shuttle-local) for models without the v5 anchor empties (the v4 shuttle). */
const ANCHOR_FALLBACK: Record<string, [number, number, number]> = {
  CamSeat: [0, 2.0, -0.8], CamCockpit: [0, 2.2, -2.8], CamRampTop: [0, 2.5, 5.9], CamRampBottom: [0, 1.7, 9.5], PilotSeat: [-0.6, 1.2, -3.2],
  // ride redesign (CONTRACT §1, Codex): seated co-pilot eye and the rear-ramp walk, eye positions in shuttle-root metres.
  // values measured from the delivered shuttle.glb (Codex 6f9744f); the authored nodes always win.
  CamCopilot: [0.62, 1.92, -3.55],
  ExitSeatRise: [0.62, 2.37, -3.55],
  ExitStand: [0.62, 2.37, -2.65],
  ExitCockpitDoor: [0, 2.37, -2.3],
  ExitAisle: [0, 2.37, 1.0],
  ExitRearDoor: [0, 2.37, 5.7],
  ExitRampHinge: [0, 2.457, 6.03],
  ExitRampTip: [0, 1.833, 8.46],
  ExitRampFoot: [0, 1.68, 8.5],
}
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2)
const seg = (k: number, a: number, b: number) => Math.min(1, Math.max(0, (k - a) / (b - a)))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const smooth = (k: number) => k * k * (3 - 2 * k)
/** parked attitude on a pad: nose −Z, level */
const qIdent = new THREE.Quaternion()
// yes: the boarding walk from the platform up the ramp (~18 m); its ramp part runs at ~1.4 m/s like the authored walks
const DUR = { arrive: 5600, ramp: 1300, walkout: 3200, yes: 6500, no: 4800 } as const
const RSTART = new THREE.Vector3(0, 1.0, 3.9)
const RBOT = new THREE.Vector3(0, 0, 7.4)
const FOV = 56
const HOME_BLEND_MS = 1800
/** Where the camera ends in opening space: exactly the rooftop spawn eye (so the hand-off to PlayerController is seamless). */
const SPAWN_EYE = new THREE.Vector3(ROOFTOP_SPAWN.x, ROOFTOP_SPAWN.y + PLAYER_EYE_HEIGHT, ROOFTOP_SPAWN.z).sub(OPEN_OFFSET)
const SPAWN_LOOK = SPAWN_EYE.clone().add(new THREE.Vector3(0, Math.tan(ROOFTOP_SPAWN.pitch) * 20, -20))
const OUT_FOG = 0x161b23
/** PostFx's default tone-mapping exposure (the seated-view grade scales it) and the city's window emissive (SkylineCity) */
const BASE_EXPOSURE = 0.7
const CITY_WINDOW_EMISSIVE = 0.85
const sfx = (name: string) => window.dispatchEvent(new CustomEvent('pw:sfx', { detail: name }))

export const StationOpening: React.FC<Props> = ({
  content, projectShowcase, screen, skipNonce, boardingChoice, reducedMotion, poseRef,
  labBaked = false, labPresent = false, labLights, onModelsReady, onBoardingAsk, onCaption, onTransitionEnd,
}) => {
  const { scene, camera, gl } = useThree()
  const env = useNeonEnvironment()
  const station = useGLTF(MODELS[0], false, false, extendGLTFLoader)
  const shuttleG = useGLTF(MODELS[1], false, false, extendGLTFLoader)
  const labpadG = useGLTF(MODELS[2], false, false, extendGLTFLoader)
  const researcherG = useGLTF(MODELS[3], false, false, extendGLTFLoader)

  const props = useRef({ screen, boardingChoice, reducedMotion, onBoardingAsk, onCaption, onTransitionEnd })
  props.current = { screen, boardingChoice, reducedMotion, onBoardingAsk, onCaption, onTransitionEnd }

  // optional pilot model (Astra): only used when /models/pilot.glb exists
  const [pilotG, setPilotG] = useState<{ scene: THREE.Group; animations: THREE.AnimationClip[] } | null>(null)
  useEffect(() => {
    let alive = true
    fetch('/models/pilot.glb', { method: 'HEAD' })
      .then((r) => {
        const ct = r.headers.get('content-type') || ''
        if (!r.ok || ct.includes('text/html')) return
        return createGLTFLoader().loadAsync('/models/pilot.glb').then((g) => {
          if (alive) setPilotG(g)
        })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  // ---------- scene environment: sky, fog, env map ----------
  const sky = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 2
    c.height = 256
    const g = c.getContext('2d')!
    const gr = g.createLinearGradient(0, 0, 0, 256)
    gr.addColorStop(0, '#020305')
    gr.addColorStop(0.45, '#080b11')
    gr.addColorStop(0.75, '#161a22')
    gr.addColorStop(1, '#2b2a2e')
    g.fillStyle = gr
    g.fillRect(0, 0, 2, 256)
    return pixTex(c)
  }, [])
  const outFog = useMemo(() => new THREE.FogExp2(OUT_FOG, 0.0052), [])
  const inFog = useMemo(() => new THREE.FogExp2(labBaked ? 0x0b1220 : 0x070818, labBaked ? 0.0018 : 0.011 / LAB_SCALE), [labBaked])
  const inBg = useMemo(() => new THREE.Color(0x04050b), [])
  useEffect(() => {
    scene.background = sky
    scene.fog = outFog
    scene.environment = env
    return () => {
      scene.environment = null
    }
  }, [scene, sky, outFog, env])

  // ---------- models ----------
  const m = useMemo(() => {
    const tune = (root: THREE.Object3D) =>
      root.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh && mesh.material) {
          const mat = mesh.material as THREE.MeshStandardMaterial
          mat.envMapIntensity = 0.9
          if (mat.emissive && mat.emissive.getHex() > 0) mat.toneMapped = false
        }
      })
    const st = station.scene
    tune(st)
    st.position.set(0, 40, 0)
    st.traverse((o) => {
      if (o.name === 'BoardScreen' || o.name === 'BoardFrame' || o.name === 'BoardTrim') o.visible = false
    })
    // the shuttle's flight transform lives on an outer group so the Hover clip can animate the inner 'Shuttle' node
    // clone: useGLTF caches one scene, and (StrictMode) this memo can run twice; a shared scene would be re-parented away from the committed group
    const shInner = cloneSkinned(shuttleG.scene)
    tune(shInner)
    shInner.traverse((o) => {
      const mesh = o as THREE.Mesh
      const mat = mesh.material as THREE.MeshStandardMaterial | undefined
      if (mesh.isMesh && mat) {
        if (/amber/.test(mat.name)) mat.emissiveIntensity = 0.22
        if (/cyan|magenta/.test(mat.name)) mat.emissiveIntensity = 0.5
      }
    })
    const sh = new THREE.Group()
    sh.add(shInner)
    sh.visible = false
    // click / hover target for boarding the parked shuttle (src/world/interact.ts): hull box in sh-local space, taken here
    // while sh is still an identity root, and the opaque hull materials that get the faint hover sheen (emissive is a
    // uniform, so changing it never recompiles a shader)
    shInner.updateMatrixWorld(true)
    const shBox = new THREE.Box3().setFromObject(shInner)
    const hlMats: THREE.MeshStandardMaterial[] = []
    shInner.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh || !mesh.material) return
      for (const mm of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const sm = mm as THREE.MeshStandardMaterial
        if (sm.isMeshStandardMaterial && !sm.emissiveMap && !sm.transparent && sm.emissive.getHex() === 0 && !hlMats.includes(sm)) hlMats.push(sm)
      }
    })
    const lp = labpadG.scene
    tune(lp)
    lp.position.copy(LPAD)
    lp.rotation.y = Math.PI
    const rs = cloneSkinned(researcherG.scene)
    tune(rs)
    rs.visible = false
    // cabin + cockpit lights live on the shuttle (constant count, so no shader recompiles); intensities driven by `light` events
    const cabinLight = new THREE.PointLight(0xffe2b8, 0, 10, 2)
    cabinLight.position.set(0, 2.9, 0.5)
    const cockpitLight = new THREE.PointLight(0x58d8ff, 0, 7, 2)
    cockpitLight.position.set(0, 2.5, -3.4)
    sh.add(cabinLight, cockpitLight)

    const shMixer = new THREE.AnimationMixer(shInner)
    const clip = (list: THREE.AnimationClip[], n: string) => list.find((c) => c.name === n)
    const scrub = (c?: THREE.AnimationClip) => {
      if (!c) return null
      const a = shMixer.clipAction(c)
      a.play()
      a.paused = true
      a.time = 0
      return { a, dur: c.duration }
    }
    const rampClip = scrub(clip(shuttleG.animations, 'RampOpen'))
    const gearClip = scrub(clip(shuttleG.animations, 'GearDown'))
    const hoverC = clip(shuttleG.animations, 'Hover')
    const hover = hoverC ? shMixer.clipAction(hoverC) : null
    if (hover) {
      hover.setLoop(THREE.LoopRepeat, Infinity)
      hover.play()
      hover.setEffectiveWeight(0)
    }

    // folding wings (newer shuttle builds): WingsDeploy / WingsFold are one-shot clips played on `wings` events; absent clips are ignored
    const wingClip = (n: string) => {
      const c = clip(shuttleG.animations, n)
      if (!c) return null
      const a = shMixer.clipAction(c)
      a.setLoop(THREE.LoopOnce, 1)
      a.clampWhenFinished = true
      return a
    }
    const wings = { deploy: wingClip('WingsDeploy'), fold: wingClip('WingsFold') }
    // always-on loops: engine glow pulse + nav-light blinking (clips exist in Astra's shuttle; ignored otherwise)
    for (const n of ['EngineGlow', 'NavBlink']) {
      const c = clip(shuttleG.animations, n)
      if (c) shMixer.clipAction(c).setLoop(THREE.LoopRepeat, Infinity).play()
    }

    const rsMixer = new THREE.AnimationMixer(rs)
    const rsActs: Record<string, THREE.AnimationAction> = {}
    for (const c of researcherG.animations) rsActs[c.name] = rsMixer.clipAction(c)
    const anchorNode = (n: string) => shInner.getObjectByName(n)
    const thrust = [anchorNode('ThrustL'), anchorNode('ThrustR')].filter(Boolean) as THREE.Object3D[]
    return {
      st, sh, lp, rs, shMixer, rsMixer, rsActs, rampClip, gearClip, hover, cabinLight, cockpitLight, thrust, shInner, wings, shBox, hlMats,
      ramp: shInner.getObjectByName('Ramp'),
      gear: shInner.getObjectByName('Gear'),
    }
  }, [station, shuttleG, labpadG, researcherG])

  useEffect(() => {
    onModelsReady()
  }, [onModelsReady])

  // publish the parked shuttle as a click target (PlayerController raycasts it on the rooftop)
  const hlRef = useRef(0)
  useEffect(() => {
    shuttleTarget.obj = m.sh
    shuttleTarget.boxLocal = m.shBox
    return () => {
      if (shuttleTarget.obj === m.sh) {
        shuttleTarget.obj = null
        shuttleTarget.boxLocal = null
        shuttleTarget.boardable = false
      }
    }
  }, [m])

  /** shuttle-local position of an anchor empty (CamSeat, CamRampTop ...), with a fallback for models that lack it */
  const anchor = (name: string): THREE.Vector3 | null => {
    const node = m.shInner.getObjectByName(name)
    if (node) {
      m.sh.updateWorldMatrix(true, true)
      return m.sh.worldToLocal(new THREE.Vector3().setFromMatrixPosition(node.matrixWorld))
    }
    const f = ANCHOR_FALLBACK[name]
    return f ? new THREE.Vector3(f[0], f[1], f[2]) : null
  }

  // pilot (optional model): sits on the PilotSeat anchor, idles, turns on cue
  const pilot = useMemo(() => {
    if (!pilotG) return null
    const root = pilotG.scene
    const seat = m.shInner.getObjectByName('PilotSeat')
    if (seat) seat.add(root)
    else {
      root.position.set(...ANCHOR_FALLBACK.PilotSeat)
      m.sh.add(root)
    }
    const mixer = new THREE.AnimationMixer(root)
    const acts: Record<string, THREE.AnimationAction> = {}
    for (const c of pilotG.animations) acts[c.name] = mixer.clipAction(c)
    if (acts.Idle) acts.Idle.play()
    else warnMissingClip('pilot.glb', 'Idle')
    return { root, mixer, acts, cur: 'Idle' }
  }, [pilotG, m])

  // ---------- cloud layer + stars (the quiet beat above the clouds) ----------
  const skyFx = useMemo(() => {
    const N = 128
    const c = document.createElement('canvas')
    c.width = c.height = N
    const g = c.getContext('2d')!
    const img = g.createImageData(N, N)
    const rnd = (() => { let a = 1234567; return () => (a = (a * 16807) % 2147483647) / 2147483647 })()
    const grid = new Float32Array(16 * 16 * 4)
    for (let i = 0; i < grid.length; i++) grid[i] = rnd()
    const vn = (x: number, y: number, f: number) => {
      const gx = (x * f) % f, gy = (y * f) % f
      const x0 = Math.floor(gx), y0 = Math.floor(gy)
      const fx = gx - x0, fy = gy - y0
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
      const at = (ix: number, iy: number) => grid[((iy % f) * 16 + (ix % f)) % grid.length]
      const a = at(x0, y0), b = at(x0 + 1, y0), cc = at(x0, y0 + 1), d = at(x0 + 1, y0 + 1)
      return a + (b - a) * sx + (cc - a) * sy + (a - b - cc + d) * sx * sy
    }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N, v = y / N
        const n = vn(u, v, 4) * 0.5 + vn(u, v, 8) * 0.3 + vn(u, v, 16) * 0.2
        const a = Math.min(1, Math.max(0, (n - 0.42) * 3.2))
        const i = (y * N + x) * 4
        img.data[i] = 150 + a * 80
        img.data[i + 1] = 110 + a * 70
        img.data[i + 2] = 200 + a * 40
        img.data[i + 3] = a * 255
      }
    g.putImageData(img, 0, 0)
    const base = new THREE.CanvasTexture(c)
    base.colorSpace = THREE.SRGBColorSpace
    base.wrapS = base.wrapT = THREE.RepeatWrapping
    const layers = [
      { y: 100, op: 0.55, rep: 5, col: 0x2a313b },
      { y: 107, op: 0.45, rep: 7.5, col: 0x353c47 },
      { y: 115, op: 0.34, rep: 10, col: 0x434852 },
    ].map((l) => {
      const t = base.clone()
      t.needsUpdate = true
      t.repeat.set(l.rep, l.rep)
      const mat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: l.op, depthWrite: false, side: THREE.DoubleSide, color: l.col, toneMapped: false })
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2800, 2800), mat)
      mesh.rotation.x = -Math.PI / 2
      mesh.position.set(60, l.y, -170)
      mesh.renderOrder = 2
      return mesh
    })
    const NS = 900
    const sp = new Float32Array(NS * 3)
    for (let i = 0; i < NS; i++) {
      const az = rnd() * Math.PI * 2
      const el = 0.12 + Math.pow(rnd(), 0.7) * 1.4
      sp.set([Math.cos(az) * Math.cos(el) * 1300, Math.sin(el) * 1300, Math.sin(az) * Math.cos(el) * 1300], i * 3)
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
    const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xcfd8ff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false, depthWrite: false, toneMapped: false }))
    stars.frustumCulled = false
    return { layers, stars, base }
  }, [])
  useEffect(() => () => skyFx.layers.forEach((l) => { (l.material as THREE.Material).dispose(); l.geometry.dispose() }), [skyFx])

  // ---------- departure board ----------
  const board = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 160
    c.height = 60
    return { c, g: c.getContext('2d')!, t: pixTex(c) }
  }, [])
  const boardMode = useRef<'idle' | 'arriving' | 'boarding'>('idle')
  const drawBoard = (t: number) => {
    const { g } = board
    g.fillStyle = '#020409'
    g.fillRect(0, 0, 160, 60)
    g.fillStyle = '#ff2bd6'
    g.fillRect(0, 0, 160, 10)
    g.fillStyle = '#020409'
    g.font = '8px Silkscreen, Fusion, monospace'
    g.textBaseline = 'top'
    g.fillText('DEPARTURES // 出发', 4, 1)
    const bm = boardMode.current
    const rows = [
      ['W.LI LAB', 'PAD 01', bm === 'idle' ? 'ON CALL' : bm === 'arriving' ? 'ARRIVING' : 'BOARDING'],
      ['SECTOR 9', 'PAD 03', '22:41'],
      ['UPTOWN', 'PAD 02', '22:47'],
    ]
    rows.forEach((r, i) => {
      const y = 14 + i * 15
      const hl = i === 0
      g.fillStyle = hl ? '#ffb000' : '#8aa0b6'
      g.fillText(r[0], 4, y)
      g.fillText(r[1], 78, y)
      const blink = hl && bm !== 'idle' && Math.floor(t / 20) % 2
      g.fillStyle = hl ? (blink ? '#020409' : '#00e5ff') : '#8aa0b6'
      g.fillText(r[2], 116, y)
    })
    board.t.needsUpdate = true
  }

  // ---------- rain (world space, follows camera) ----------
  const RN = 2400
  const rain = useMemo(() => {
    const rp = new Float32Array(RN * 6)
    for (let i = 0; i < RN; i++) {
      const x = (Math.random() - 0.5) * 60
      const y = Math.random() * 50
      const z = -Math.random() * 70
      rp.set([x, y, z, x - 0.03, y - 0.8, z], i * 6)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(rp, 3))
    const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x8aa6ff, transparent: true, opacity: 0.35, toneMapped: false }))
    l.frustumCulled = false
    return l
  }, [])

  // ---------- steam puffs ----------
  const puffs = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const g = c.getContext('2d')!
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16)
    gr.addColorStop(0, 'rgba(220,235,255,.8)')
    gr.addColorStop(1, 'rgba(220,235,255,0)')
    g.fillStyle = gr
    g.fillRect(0, 0, 32, 32)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    const list: Array<{ s: THREE.Sprite; life: number; vx: number; vz: number }> = []
    for (let i = 0; i < 40; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false }))
      s.visible = false
      list.push({ s, life: 0, vx: 0, vz: 0 })
    }
    return list
  }, [])
  const puff = (at: THREE.Vector3, n: number) => {
    for (let k = 0; k < n; k++) {
      const p = puffs.find((q) => q.life <= 0)
      if (!p) return
      p.life = 1
      p.s.visible = true
      p.s.position.set(at.x + (Math.random() - 0.5) * 6, at.y + Math.random(), at.z + (Math.random() - 0.5) * 6)
      p.vx = (Math.random() - 0.5) * 0.08
      p.vz = (Math.random() - 0.5) * 0.08
    }
  }

  // ---------- state machine ----------
  const st = useRef({
    mode: 'title' as Mode,
    t0: 0,
    t: 0,
    fast: false,
    asked: false,
    fired: new Set<string>(),
    mx: 0, my: 0, tx: 0, ty: 0,
    skip: skipNonce,
    pendingSkip: false,
    rainStretch: 1,
    hold: null as number | null,
    inCabin: false,
    /** 0..1: the visitor sits in the co-pilot seat during a flight (eased); brightens the night view through the canopy */
    seatView: 0,
    seatTarget: 0,
    /** pointer position (tx, ty) when the visitor sat down: the seated look is relative to it (null = not seated) */
    seatNeutral: null as null | { x: number; y: number },
    /** after flight_out: ease the camera from the last cinematic pose (opening space) to the title view */
    home: null as null | { pos: THREE.Vector3; look: THREE.Vector3; fov: number; el: number; shipVel: THREE.Vector3 | null },
    cine: null as null | {
      name: CineName
      sampler: CineSampler
      events: CineEvent[]
      next: number
      t0: number
      offset: number
      frozen: number | null
      shakes: Array<{ t: number; amp: number; dur: number }>
      captionClearAt: number
      rampAnim: { from: number; to: number; t: number; dur: number } | null
      gearAnim: { from: number; to: number; t: number; dur: number } | null
      rampV: number
      gearV: number
      cabin: number
      cabinTarget: number
      prevPos: THREE.Vector3 | null
    },
  })
  const cineSample = useMemo(() => newCineSample(), [])
  const walkSample = useMemo(() => newCineSample(), [])
  const copilotEye = useRef<THREE.Vector3 | null>(null)
  const cityWindows = useRef<THREE.MeshStandardMaterial | null>(null)
  const fogBase = useMemo(() => new THREE.Color(OUT_FOG), [])
  const fogSeat = useMemo(() => new THREE.Color(0x2c3442), [])
  /** flight_in's first authored look point (shuttle-local), the target gaze at the end of the boarding walk */
  const boardLook = useRef<THREE.Vector3 | null>(null)
  const camUp = useMemo(() => new THREE.Vector3(), [])
  const shipQ = useMemo(() => new THREE.Quaternion(), [])
  const outdoor = useRef<THREE.Group>(null)
  const bloomRef = useRef<UnrealBloomPass | null>(null)
  const outLights = useRef<THREE.Group>(null)
  const mainLights = useRef<THREE.Group>(null)
  const labLightsGroup = useRef<THREE.Group>(null)
  const baseLights = useRef<THREE.Group>(null)
  const skyGroup = useRef<THREE.Group>(null)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const tmp2 = useMemo(() => new THREE.Vector3(), [])
  const tanV = useMemo(() => new THREE.Vector3(), [])
  const fwd = useMemo(() => new THREE.Vector3(0, 0, -1), [])
  const q = useMemo(() => new THREE.Quaternion(), [])
  const v1 = useMemo(() => new THREE.Vector3(), [])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      st.current.mx = e.clientX / window.innerWidth - 0.5
      st.current.my = e.clientY / window.innerHeight - 0.5
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  // baked clips are scrubbed (RampOpen / GearDown) so the existing timeline easing stays in charge; procedural fallback if absent
  const setRamp = (open: number) => {
    if (m.rampClip) m.rampClip.a.time = Math.min(1, Math.max(0, open)) * m.rampClip.dur
    else if (m.ramp) m.ramp.rotation.x = open * 1.95
  }
  const setGear = (down: number) => {
    if (m.gearClip) m.gearClip.a.time = Math.min(1, Math.max(0, down)) * m.gearClip.dur
    else if (m.gear) {
      m.gear.scale.y = Math.max(0.01, down)
      m.gear.position.y = (1 - down) * 0.9
    }
  }
  const curClip = useRef('')
  const rsClip = (name: string, once = false) => {
    if (curClip.current === name) return
    const next = m.rsActs[name]
    if (!next) {
      warnMissingClip('researcher.glb', name)
      return
    }
    const prev = m.rsActs[curClip.current]
    next.reset()
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity)
    next.clampWhenFinished = once
    next.play()
    if (prev) prev.crossFadeTo(next, 0.2, false)
    curClip.current = name
  }
  /** shuttle-local → opening space (localToWorld includes the scene root offset, so remove it) */
  const rampWorld = (local: THREE.Vector3) => m.sh.localToWorld(new THREE.Vector3().copy(local)).sub(OPEN_OFFSET)
  const shipOn = (curve: THREE.Curve<THREE.Vector3>, u: number, roll: number) => {
    const uu = Math.min(1, Math.max(0, u))
    const p = curve.getPointAt(uu)
    curve.getTangentAt(Math.min(0.995, Math.max(0.005, uu)), tanV)
    m.sh.position.copy(p)
    const flat = tmp2.set(tanV.x, tanV.y * 0.6, tanV.z).normalize()
    q.setFromUnitVectors(fwd, flat)
    m.sh.quaternion.copy(q)
    m.sh.rotateZ(roll)
    return p
  }
  /** opening-space camera → world */
  const cam = (pos: THREE.Vector3, look: THREE.Vector3) => {
    camera.position.copy(pos).add(OPEN_OFFSET)
    camera.lookAt(tmp2.copy(look).add(OPEN_OFFSET))
  }
  const setFov = (f: number) => {
    const c = camera as THREE.PerspectiveCamera
    if (c.isPerspectiveCamera && Math.abs(c.fov - f) > 0.02) {
      c.fov = f
      c.updateProjectionMatrix()
    }
  }
  const once = (key: string, fn: () => void) => {
    const s = st.current
    if (s.fired.has(key)) return
    s.fired.add(key)
    fn()
  }
  const go = (mode: Mode) => {
    const s = st.current
    s.mode = mode
    s.t0 = performance.now()
    s.fired.clear()
    if (mode === 'ask') s.fast = false
    // a skip that arrived just before this phase committed applies now (never to the question itself)
    if (s.pendingSkip && (mode === 'arrive' || mode === 'yes' || mode === 'no')) {
      s.fast = true
      s.pendingSkip = false
    }
  }

  const startArrive = () => {
    const s = st.current
    s.home = null
    s.fast = props.current.reducedMotion
    s.asked = false
    m.sh.visible = true
    m.sh.scale.setScalar(1)
    sfx('scene:station')
    if (props.current.reducedMotion) {
      m.sh.position.copy(STPAD)
      m.sh.rotation.set(0, 0, 0)
      setGear(1)
      setRamp(1)
      m.rs.visible = true
      boardMode.current = 'boarding'
      m.rs.position.copy(SPEECH_POS)
      m.rs.rotation.set(0, Math.PI, 0)
      rsClip('Talk')
      go('ask')
      fireAsk()
      return
    }
    boardMode.current = 'arriving'
    setRamp(0)
    setGear(0)
    m.rs.visible = false
    rsClip('Idle')
    go('arrive')
  }
  const clearCaption = () => {
    const s = st.current
    if (s.cine) s.cine.captionClearAt = 0
    props.current.onCaption?.(null)
  }
  /** begin a data-driven cinematic (design/cinematics/<name>.json). `silentTo` jumps in silently (skip / reduced motion / screenshots). */
  const startCine = (name: CineName, from = 0) => {
    const s = st.current
    const cine = loadCinematic(name)
    const sampler = new CineSampler(cine, anchor)
    const open = 1 // both flights start with the ramp open
    s.cine = {
      name, sampler, events: [...cine.events].sort((a, b) => a.t - b.t), next: 0, t0: performance.now(), offset: 0, frozen: null,
      shakes: [], captionClearAt: 0, rampAnim: null, gearAnim: null, rampV: open, gearV: 1, cabin: 1, cabinTarget: 1, prevPos: null,
    }
    m.sh.visible = true
    m.sh.scale.setScalar(1)
    m.rs.visible = false
    setRamp(open)
    setGear(1)
    boardMode.current = 'boarding'
    s.mode = 'cine'
    s.seatNeutral = null
    s.fired.clear()
    if (from > 0) applyCineSilently(from)
  }
  /** apply the persistent state (ramp / gear / light) of every event before `t`, without sfx / captions / shakes */
  const applyCineSilently = (t: number) => {
    const c = st.current.cine
    if (!c) return
    while (c.next < c.events.length && c.events[c.next].t <= t) {
      const e = c.events[c.next++]
      if (e.type === 'ramp') c.rampV = e.value === 'open' ? 1 : 0
      else if (e.type === 'gear') c.gearV = e.value === 'down' ? 1 : 0
      else if (e.type === 'light') c.cabin = c.cabinTarget = e.cabin
      else if (e.type === 'wings') {
        const next = e.value === 'deploy' ? m.wings.deploy : m.wings.fold
        ;(e.value === 'deploy' ? m.wings.fold : m.wings.deploy)?.stop()
        if (next) {
          next.reset().play()
          next.time = next.getClip().duration
        }
      }
    }
    c.rampAnim = c.gearAnim = null
    c.offset = t * 1000 - (performance.now() - c.t0)
    c.shakes = []
    clearCaption()
  }
  const startBack = () => {
    const s = st.current
    s.fast = false
    m.rs.visible = false
    m.sh.visible = true
    m.sh.position.copy(LPAD)
    m.sh.rotation.set(0, Math.PI, 0)
    startCine('flight_out')
    if (props.current.reducedMotion) applyCineSilently(st.current.cine!.sampler.cine.duration)
    else if (s.pendingSkip) {
      s.pendingSkip = false
      applyCineSilently(Math.max(0, st.current.cine!.sampler.cine.duration - 2.5))
    }
  }
  /**
   * current camera pose (opening space) as the start of the glide to the title view. When it ends a fly-out, the departing
   * shuttle keeps its last velocity (sampled from the data) and is hidden only once the glide is over, so it never pops out in view.
   */
  const homeFromCamera = () => {
    const c = st.current.cine
    let shipVel: THREE.Vector3 | null = null
    if (c && c.name === 'flight_out') {
      const ct = Math.min(c.sampler.cine.duration, (performance.now() - c.t0 + c.offset) / 1000)
      const a = c.sampler.sample(Math.max(0, ct - 0.25), newCineSample()).shipPos.clone()
      const b = c.sampler.sample(ct, newCineSample()).shipPos
      shipVel = b.sub(a).divideScalar(0.25)
    }
    return {
      pos: camera.position.clone().sub(OPEN_OFFSET),
      look: new THREE.Vector3(0, 0, -20).applyQuaternion(camera.quaternion).add(camera.position).sub(OPEN_OFFSET),
      fov: (camera as THREE.PerspectiveCamera).fov ?? FOV,
      el: 0,
      shipVel,
    }
  }
  const snapTitle = () => {
    // the app ends a skipped fly-out (SKIP / hold Space) ~0.4 s after the skip, while the tail is still playing: glide home from
    // the current pose like the natural end does, instead of cutting
    const midFlightOut = st.current.mode === 'cine' && st.current.cine?.name === 'flight_out'
    st.current.home = midFlightOut ? homeFromCamera() : null
    st.current.cine = null
    props.current.onCaption?.(null)
    st.current.pendingSkip = false
    boardMode.current = 'idle'
    m.sh.visible = !!st.current.home?.shipVel
    m.rs.visible = false
    st.current.mode = 'title'
    st.current.fast = false
    if (!st.current.home) setFov(FOV)
  }
  const snapLanded = () => {
    st.current.cine = null
    st.current.pendingSkip = false
    m.sh.visible = true
    m.sh.position.copy(LPAD)
    m.sh.rotation.set(0, Math.PI, 0)
    setGear(1)
    setRamp(0)
    m.rs.visible = false
    st.current.mode = 'landed'
    st.current.fast = false
  }

  // screen transitions from the app
  useEffect(() => {
    const s = st.current
    if (screen === 'entering') {
      startArrive()
    } else if (screen === 'leaving') {
      startBack()
    } else if (screen === 'title') {
      if (s.mode !== 'title') snapTitle()
    } else if (screen === 'play') {
      if (s.mode !== 'landed') snapLanded()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen])

  // skip (SKIP button / hold Space are handled by the UI, which bumps skipNonce)
  useEffect(() => {
    const s = st.current
    if (skipNonce === s.skip) return
    s.skip = skipNonce
    const P = props.current
    if (s.mode === 'ask') {
      // never skip the question itself; but if the answer was just given, remember the skip for yes/no
      if (P.screen === 'boarding' && P.boardingChoice) s.pendingSkip = true
      return
    }
    if (s.mode === 'title' || s.mode === 'landed') {
      // the app already moved to entering/leaving but the screen effect has not committed the new mode yet
      if (P.screen === 'entering' || P.screen === 'leaving' || (P.screen === 'boarding' && P.boardingChoice)) s.pendingSkip = true
      return
    }
    if (s.mode === 'cine' && s.cine) {
      // skip = jump to the last 2.5 s of the flight (silent: no stale sfx / captions); never reached for the boarding question
      const c = s.cine
      const now = (performance.now() - c.t0 + c.offset) / 1000
      applyCineSilently(Math.max(now, c.sampler.cine.duration - 2.5))
      return
    }
    s.fast = true
    // jump straight to the end of the arrival: researcher at the platform asking
    if (s.mode === 'arrive' || s.mode === 'ramp' || s.mode === 'walkout') {
      m.sh.position.copy(STPAD)
      m.sh.rotation.set(0, 0, 0)
      setGear(1)
      setRamp(1)
      m.rs.visible = true
      boardMode.current = 'boarding'
      m.rs.position.copy(SPEECH_POS)
      m.rs.rotation.set(0, Math.PI, 0)
      rsClip('Talk')
      go('ask')
      fireAsk()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skipNonce])

  // dev-only hook for headless screenshots: jump to a mode and freeze its progress
  useEffect(() => {
    if (!QA_HOOKS) return
    ;(window as unknown as Record<string, unknown>).__opening = {
      jump: (mode: Mode, frac: number | null) => {
        m.sh.visible = mode !== 'title'
        if (mode === 'landed') {
          m.sh.position.copy(LPAD)
          m.sh.rotation.set(0, Math.PI, 0)
          setGear(1)
        }
        m.rs.visible = mode === 'walkout' || mode === 'ask'
        st.current.hold = frac
        st.current.mode = mode
        st.current.t0 = performance.now()
      },
      state: () => {
        const c = st.current.cine
        return {
          mode: st.current.mode, ct: c ? (c.frozen ?? (performance.now() - c.t0 + c.offset) / 1000) : null, cine: c?.name ?? null,
          cam: camera.position.toArray(), dir: camera.getWorldDirection(new THREE.Vector3()).toArray(),
          ship: m.sh.position.toArray(), shipVisible: m.sh.visible, fov: (camera as THREE.PerspectiveCamera).fov,
        }
      },
      /** the R3F scene (tests/d03-trial.mjs walks it for texture memory and per-object triangles) */
      scene: () => scene,
      camera: () => camera,
      /** freeze a cinematic at time t (seconds): window.__opening.cine('flight_in', 22); play = true runs on from t instead */
      cine: (name: CineName, t: number, play = false) => {
        m.rs.visible = false
        startCine(name)
        applyCineSilently(t)
        if (!play) st.current.cine!.frozen = t
      },
      /** seated-view blend and the District 03 glazing intensity (null with ?d03=0) */
      seat: () => ({ seatView: st.current.seatView, glazing: d03Glazing.mat?.emissiveIntensity ?? null }),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ----- shader prewarm -----
  // Each floor turns a different set of lights on, and three.js builds a separate shader program per light count, so the first visit to a
  // floor used to compile dozens of programs in one frame (0.1–1.9 s freezes on the shuttle landing, elevator and L2). Instead, whenever new
  // objects appear in the scene (models finish loading, lab assets arrive), every material is compiled for every floor's light set with
  // KHR_parallel_shader_compile (non-blocking where supported), long before the visitor gets there.
  useEffect(() => {
    let alive = true
    let lastCount = -1
    const warmed: WeakSet<THREE.Object3D>[] = []
    let running = false
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }) // compile the variants the composer renders (linear, no tone map)
    const vis = (o: THREE.Object3D | null | undefined, v: boolean) => {
      if (o) o.visible = v
    }
    const run = async () => {
      running = true
      // the landing page's transition waits for the first full prewarm that starts once the world is ready (src/state/boot.ts)
      const report = useAppStore.getState().worldReady && !boot.get().prewarmDone
      let step = 0
      const l2 = scene.getObjectByName('pw-l2-deck')
      const elev = scene.getObjectByName('pw-elevator-lights')
      const tower = scene.getObjectByName('lab-tower-and-stations') // hidden on the title screen only; it holds one lamp
      const cab = scene.getObjectByName('elevator-cab')
      const npcs = scene.getObjectByName('lab-npcs')
      const groups = [outdoor.current, outLights.current, mainLights.current, labLightsGroup.current, baseLights.current, l2, m.sh, rain, skyGroup.current, elev, tower, cab, npcs] as const
      type Cfg = { out: boolean; main: boolean; base: boolean; l2: boolean; ship: boolean; elev: boolean; tower: boolean }
      const no = { out: false, main: false, base: false, l2: false, ship: false, elev: false, tower: true }
      // the same light sets the frame loop produces: outdoors (shuttle shown or not, title or not), main lab, L2, basement, elevator cab
      const cfgs: Cfg[] = [
        { ...no, out: true, tower: false },
        { ...no, out: true, ship: true },
        { ...no, out: true },
        { ...no, out: true, ship: true, tower: false },
        { ...no, main: true },
        { ...no, l2: true },
        { ...no, base: true },
        { ...no, elev: true },
      ]
      const pending: Promise<unknown>[] = []
      // pass 1 compiles (in parallel, off the main thread where the browser can); pass 2, once every program is ready, draws the whole
      // scene once per light set into a 1-pixel target with frustum culling off, so geometry and textures are uploaded and the driver's
      // draw-time shader variants (ANGLE/D3D, Metal pipeline states) exist before the visitor first looks at anything
      for (const pass of [0, 1] as const) {
      if (pass === 1) await Promise.all(pending).catch(() => {})
      for (const [ci, c] of cfgs.entries()) {
        if (!alive) break
        const saved = groups.map((g) => g?.visible ?? false)
        const savedFog = scene.fog
        const savedRt = gl.getRenderTarget()
        const culled: THREE.Object3D[] = []
        const shown: THREE.Object3D[] = []
        const layered: Array<[THREE.Object3D, number]> = []
        try {
          vis(outdoor.current, c.out)
          vis(rain, c.out)
          vis(outLights.current, c.out)
          vis(mainLights.current, c.main && !labBaked)
          vis(labLightsGroup.current, c.main)
          vis(baseLights.current, c.base)
          vis(l2, c.l2)
          vis(m.sh, c.ship)
          vis(skyGroup.current, c.out)
          vis(elev, c.elev)
          vis(tower, c.tower)
          vis(cab, c.elev)
          vis(npcs, c.main || c.l2 || c.base)
          scene.fog = c.out ? outFog : inFog
          gl.setRenderTarget(rt)
          if (QA_HOOKS) (window as unknown as Record<string, unknown>).__prewarming = true
          if (pass === 0) {
            // the synchronous part creates the programs for this light set; the driver finishes them in the background
            pending.push(gl.compileAsync(scene, camera))
          } else {
            // everything that can ever be drawn under this light set: objects that are hidden right now (thrust flames, wings, puffs,
            // ride-only props) get their first draw here too, not in the middle of the flight
            // (never a light, a light set's group or anything holding a light: that would change the light set being warmed)
            // only objects not warmed yet under this light set (a later run, e.g. after the lab assets arrive, draws just the new ones)
            const done = (warmed[ci] ??= new WeakSet())
            scene.traverse((o) => {
              const drawable = (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite
              if (drawable) {
                if (done.has(o)) {
                  layered.push([o, o.layers.mask])
                  o.layers.mask = 0
                } else done.add(o)
              }
              if (!o.visible && !/^COL_/.test(o.name) && !groups.includes(o as never) && !o.getObjectByProperty('isLight', true)) {
                o.visible = true
                shown.push(o)
              }
              if (o.frustumCulled && (o as THREE.Mesh).isMesh) {
                o.frustumCulled = false
                culled.push(o)
              }
            })
            gl.render(scene, camera)
          }
        } catch {
          /* a failed prewarm only means the old behaviour (compile on first use) */
        } finally {
          if (QA_HOOKS) (window as unknown as Record<string, unknown>).__prewarming = false
          for (const o of culled) o.frustumCulled = true
          for (const o of shown) o.visible = false
          for (const [o, mask] of layered) o.layers.mask = mask
          gl.setRenderTarget(savedRt)
          groups.forEach((g, i) => vis(g, saved[i]))
          scene.fog = savedFog
        }
        // one configuration per frame so the title screen keeps animating
        await new Promise((r) => requestAnimationFrame(r))
        if (report) boot.set({ prewarm: ++step / (cfgs.length * 2) })
      }
      }
      running = false
      if (report && alive) boot.set({ prewarm: 1, prewarmDone: true })
    }
    const tick = () => {
      if (!alive || running) return
      let n = 0
      scene.traverse(() => n++)
      if (n < lastCount) lastCount = n
      // only when models were added (a few sprites coming and going must not re-run it: the warm-up draw costs a frame)
      // (and once more right after the world reports ready, so the landing transition sees a complete warm-up of the loaded scene)
      const firstAfterReady = useAppStore.getState().worldReady && !boot.get().prewarmDone
      if (n > lastCount + 8 || firstAfterReady) {
        lastCount = n
        if (QA_HOOKS) {
          const w = window as unknown as { __prewarmLog?: unknown[]; __perf?: { phase: string } }
          ;(w.__prewarmLog ??= []).push({ t: Math.round(performance.now()), objects: n, phase: w.__perf?.phase })
        }
        void run()
      }
    }
    const id = window.setInterval(tick, 1500)
    const first = window.setTimeout(tick, 600)
    return () => {
      alive = false
      window.clearInterval(id)
      window.clearTimeout(first)
      rt.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, camera, gl, labBaked])

  const fireAsk = () => {
    const s = st.current
    if (s.asked) return
    s.asked = true
    sfx('dialog-blip')
    props.current.onBoardingAsk?.()
  }

  useFrame((_, dt) => {
    const s = st.current
    const P = props.current
    const reduce = P.reducedMotion
    s.t++
    const t = s.t
    s.tx += (s.mx - s.tx) * 0.05
    s.ty += (s.my - s.ty) * 0.05
    const k = (d: number) => (s.hold !== null ? s.hold : s.fast || reduce ? 1 : Math.min(1, (performance.now() - s.t0) / d))
    const mode = s.mode

    // boarding target: only the shuttle parked on the lab pad while playing; ease its hover sheen (writes only while it changes)
    {
      const boardable = mode === 'landed' && P.screen === 'play' && m.sh.visible
      if (boardable && !shuttleTarget.boardable) refreshShuttleBoxes() // capture the landed pose once per landing
      shuttleTarget.boardable = boardable
    }
    {
      const target = shuttleTarget.boardable ? shuttleTarget.highlight : 0
      const cur = hlRef.current
      if (cur !== target) {
        let next = cur + (target - cur) * Math.min(1, Math.min(dt, 0.05) * 10)
        if (Math.abs(target - next) < 0.003) next = target
        hlRef.current = next
        for (const mat of m.hlMats) mat.emissive.setRGB(0.025 * next, 0.075 * next, 0.1 * next)
      }
    }
    const playing = P.screen === 'play'
    const indoors = playing && camera.position.y < 0

    // indoor / outdoor switch
    if (outdoor.current) outdoor.current.visible = !indoors
    rain.visible = !indoors
    const inElevator = indoors && camera.position.y < -300
    const inBasement = indoors && camera.position.y < -110 && !inElevator
    const onL2 = inMainBand(camera.position.y) && indoors && isL2Pos(camera.position.x)
    const inMain = indoors && inMainBand(camera.position.y) && !onL2
    if (outLights.current) outLights.current.visible = !indoors
    // the shuttle, researcher, clouds and stars are outdoor-only: indoors they were still drawn (and the shuttle's two cabin lights shaded every lab pixel)
    if (skyGroup.current) skyGroup.current.visible = !indoors
    if (bloomRef.current) {
      // indoors the bright signage and plaques would wash out, so the glow is gentler
      const cab = st.current.inCabin
      bloomRef.current.strength = inElevator ? 0.14 : indoors ? (labBaked ? 0.1 : 0.12) : cab ? 0.16 : 0.32
      bloomRef.current.threshold = inElevator ? 1.5 : indoors ? (labBaked ? 1.6 : 1.5) : cab ? 1.8 : 1.0
    }
    if (mainLights.current) mainLights.current.visible = inMain && !labBaked
    if (labLightsGroup.current) labLightsGroup.current.visible = inMain
    if (baseLights.current) baseLights.current.visible = inBasement
    if (indoors) {
      if (scene.background !== inBg) scene.background = inBg
      if (scene.fog !== inFog) scene.fog = inFog
    } else {
      if (scene.background !== sky) scene.background = sky
      if (scene.fog !== outFog) scene.fog = outFog
    }
    if (t % 3 === 0) {
      drawBoard(t)
      projectShowcase.update(t, indoors)
    }

    // ----- camera + choreography (opening space) -----
    let stretch = 1
    s.seatTarget = 0
    {
      if (mode === 'title') {
        const eye = tmp.set(STCAM.x + s.tx * 2, STCAM.y - s.ty * 0.8, STCAM.z)
        const lk = tmp2.set(s.tx * 30, 44 - s.ty * 14, -60)
        if (s.home) {
          // advance by clamped frame time, not wall time: mounting the title UI can stall one frame for ~1 s
          s.home.el += Math.min(dt, 0.05) * 1000
          const h = reduce ? 1 : Math.min(1, s.home.el / HOME_BLEND_MS)
          const w = ease(h)
          eye.lerpVectors(s.home.pos, eye, w)
          lk.lerpVectors(s.home.look, lk, w)
          if (s.home.shipVel) m.sh.position.addScaledVector(s.home.shipVel, Math.min(dt, 0.05) * (1 + 1.5 * h))
          setFov(lerp(s.home.fov, FOV, w))
          if (h >= 1) {
            s.home = null
            m.sh.visible = false
          }
        } else setFov(FOV)
        cam(eye, lk)
      } else if (mode === 'arrive') {
        const a = k(DUR.arrive)
        const u = ease(a)
        if (a > 0.446) once('app', () => sfx('shuttle-approach'))
        shipOn(ARRIVE, u, Math.sin(u * Math.PI) * 0.4 * (1 - u))
        // hover-turn: the shuttle flies in nose-first toward the platform (~150° off its parked heading), so blend
        // the curve attitude into the parked attitude (nose −Z, level) over ~3 s instead of snapping on short final
        const turn = smooth(seg(a, 0.35, 0.88))
        if (turn > 0) m.sh.quaternion.slerp(qIdent, turn)
        setGear(seg(a, 0.6, 0.85))
        if (a > 0.82 && t % 3 === 0) puff(STPAD, 2)
        tmp.copy(m.sh.position)
        tmp.y += 1.5
        cam(STCAM, tmp.lerp(tmp2.set(0, 43, -40), 0.35))
        setFov(FOV)
        if (a >= 1) {
          m.sh.position.copy(STPAD)
          m.sh.rotation.set(0, 0, 0)
          puff(STPAD, 8)
          sfx('shuttle-land')
          go('ramp')
        }
      } else if (mode === 'ramp') {
        const a = k(DUR.ramp)
        once('rampsfx', () => sfx('ramp-open'))
        setRamp(ease(a))
        if (t % 4 === 0) puff(rampWorld(tmp.set(0, 0.5, 6)), 1)
        cam(STCAM, tmp2.set(0, 42, -18))
        if (a >= 1) {
          m.rs.visible = true
          boardMode.current = 'boarding'
          rsClip('Walk')
          go('walkout')
        }
      } else if (mode === 'walkout') {
        const a = k(DUR.walkout)
        const p1 = rampWorld(RSTART.clone())
        const p2 = rampWorld(RBOT.clone())
        if (a < 0.4) m.rs.position.lerpVectors(p1, p2, seg(a, 0, 0.4))
        else m.rs.position.lerpVectors(p2, SPEECH_POS, ease(seg(a, 0.4, 1)))
        m.rs.rotation.set(0, Math.PI, 0)
        tmp.copy(m.rs.position)
        tmp.y += 1.4
        cam(STCAM, new THREE.Vector3(0, 42, -18).lerp(tmp, seg(a, 0.3, 1) * 0.6))
        if (a >= 1) {
          rsClip('Wave', true)
          go('ask')
          fireAsk()
        }
      } else if (mode === 'ask') {
        const eye = v1.set(STCAM.x + s.tx * 1.2, STCAM.y - s.ty * 0.5, STCAM.z)
        const lk = tmp.copy(m.rs.position)
        lk.x += s.tx * 6
        lk.y += 1.5 - s.ty * 3
        cam(eye, lk)
        if (performance.now() - s.t0 > 1700 || s.fast) rsClip('Talk')
        if (P.screen === 'boarding' && P.boardingChoice === 'yes') {
          sfx('board')
          go('yes')
        } else if (P.screen === 'boarding' && P.boardingChoice === 'no') go('no')
      } else if (mode === 'yes' || mode === 'no') {
        const a = k(mode === 'yes' ? DUR.yes : DUR.no)
        const p1 = rampWorld(RSTART.clone())
        const p2 = rampWorld(RBOT.clone())
        const wa = mode === 'no' ? seg(a, 0.2, 0.55) : seg(a, 0, 0.7)
        if (mode === 'no' && wa <= 0) rsClip('Shrug', true)
        else rsClip('Walk')
        m.rs.rotation.set(0, 0, 0)
        if (wa < 0.6) m.rs.position.lerpVectors(SPEECH_POS, p2, wa / 0.6)
        else m.rs.position.lerpVectors(p2, p1, (wa - 0.6) / 0.4)
        if (wa >= 1) m.rs.visible = false
        if (mode === 'yes') {
          // one eased walk along platform → speech point → ramp foot → ramp top, parametrised by path length (constant
          // pace between legs); the gaze settles on flight_in's first authored look so the hand-off has no turn
          const sp = tmp2.copy(SPEECH_POS).setY(41.75)
          const rb = rampWorld(anchor('CamRampBottom') ?? new THREE.Vector3(0, 1.7, 9.5))
          const rt = rampWorld(anchor('CamRampTop') ?? new THREE.Vector3(0, 2.5, 5.9))
          const legs = [STCAM, sp, rb, rt]
          const lens = [STCAM.distanceTo(sp), sp.distanceTo(rb), rb.distanceTo(rt)]
          let d = ease(seg(a, 0.1, 1)) * (lens[0] + lens[1] + lens[2])
          let leg = 0
          while (leg < 2 && d > lens[leg]) d -= lens[leg++]
          const pos = new THREE.Vector3().lerpVectors(legs[leg], legs[leg + 1], Math.min(1, d / (lens[leg] || 1)))
          if (!boardLook.current) boardLook.current = new CineSampler(loadCinematic('flight_in'), anchor).sample(0, newCineSample()).camLook.clone()
          const firstLook = boardLook.current
          const lk = rampWorld(new THREE.Vector3(0, 1.9, 0).lerp(firstLook, smooth(seg(a, 0.55, 1))))
          // start from the question's gaze (the researcher's face, as in 'ask') and turn toward the hatch over ~1.3 s
          lk.lerp(v1.copy(m.rs.position).setY(m.rs.position.y + 1.5), 1 - smooth(seg(a, 0, 0.2)))
          cam(pos, lk)
          if (a >= 1) {
            m.rs.visible = false
            const skipRest = s.fast || reduce
            startCine('flight_in')
            if (skipRest) {
              const d = st.current.cine!.sampler.cine.duration
              applyCineSilently(reduce ? d : Math.max(0, d - 2.5))
            }
          }
        } else {
          cam(STCAM, tmp.copy(m.sh.position).setY(42))
          if (a > 0.55) {
            once('rc', () => sfx('ramp-close'))
            setRamp(1 - ease(seg(a, 0.55, 0.7)))
          }
          if (a > 0.7) {
            once('to', () => sfx('shuttle-takeoff'))
            const u = ease(seg(a, 0.72, 1))
            setGear(1 - seg(a, 0.72, 0.8))
            shipOn(DEPART, u, -Math.sin(u * Math.PI) * 0.4)
            // lift off level, then ease into the climb attitude (the curve's start tangent is steep)
            const lift = smooth(seg(a, 0.72, 0.86))
            if (lift < 1) m.sh.quaternion.slerp(qIdent, 1 - lift)
            if (a < 0.76 && t % 3 === 0) puff(STPAD, 2)
          }
          if (a >= 1) {
            m.sh.visible = false
            boardMode.current = 'idle'
            s.mode = 'title'
            s.fast = false
            P.onTransitionEnd?.('title')
          }
        }
      } else if (mode === 'cine') {
        const c = s.cine
        if (c) {
          const dur = c.sampler.cine.duration
          const ct = c.frozen !== null ? c.frozen : Math.min(dur, (performance.now() - c.t0 + c.offset) / 1000)
          const dts = Math.min(dt, 0.05)
          // ---- events ----
          while (c.next < c.events.length && c.events[c.next].t <= ct) {
            const e = c.events[c.next++]
            if (e.type === 'sfx') sfx(e.name)
            else if (e.type === 'caption') {
              P.onCaption?.({ speaker: e.speaker, en: e.en, zh: e.zh, kind: e.kind ?? 'comms' })
              c.captionClearAt = ct + (e.hold ?? 3.5)
            } else if (e.type === 'ramp') c.rampAnim = { from: c.rampV, to: e.value === 'open' ? 1 : 0, t: 0, dur: 1.3 }
            else if (e.type === 'gear') c.gearAnim = { from: c.gearV, to: e.value === 'down' ? 1 : 0, t: 0, dur: 1.0 }
            else if (e.type === 'wings') {
              const next = e.value === 'deploy' ? m.wings.deploy : m.wings.fold
              const prev = e.value === 'deploy' ? m.wings.fold : m.wings.deploy
              if (next) {
                prev?.stop()
                next.reset().play()
              }
            } else if (e.type === 'shake') c.shakes.push({ t: ct, amp: e.amp, dur: Math.max(0.2, e.dur) })
            else if (e.type === 'light') c.cabinTarget = e.cabin
            else if (e.type === 'pilot' && pilot) {
              const next = pilot.acts[e.clip]
              // a flight JSON cue the pilot model lacks (e.g. ThrottlePush): skip it, keep the current clip
              if (!next) warnMissingClip('pilot.glb', e.clip)
              else {
                const prev = pilot.acts[pilot.cur]
                next.reset().setLoop(THREE.LoopOnce, 1)
                next.clampWhenFinished = true
                next.play()
                prev?.crossFadeTo(next, 0.3, false)
                pilot.cur = e.clip
              }
            }
          }
          if (c.captionClearAt > 0 && ct >= c.captionClearAt) {
            c.captionClearAt = 0
            P.onCaption?.(null)
          }
          // ---- ramp / gear / cabin light state ----
          if (c.rampAnim) {
            c.rampAnim.t += dts
            const u = Math.min(1, c.rampAnim.t / c.rampAnim.dur)
            c.rampV = lerp(c.rampAnim.from, c.rampAnim.to, ease(u))
            if (u >= 1) c.rampAnim = null
          }
          if (c.gearAnim) {
            c.gearAnim.t += dts
            const u = Math.min(1, c.gearAnim.t / c.gearAnim.dur)
            c.gearV = lerp(c.gearAnim.from, c.gearAnim.to, ease(u))
            if (u >= 1) c.gearAnim = null
          }
          c.cabin += (c.cabinTarget - c.cabin) * Math.min(1, dts * 1.5)
          setRamp(c.rampV)
          setGear(c.gearV)
          m.cabinLight.intensity = 3 * c.cabin
          m.cockpitLight.intensity = 2 * (0.6 + 0.4 * c.cabin)
          // ---- shuttle + camera from the data ----
          c.sampler.sample(ct, cineSample)
          // seated in the co-pilot seat (the authored eye rests on CamCopilot): drives the seated-view grade below
          if (!copilotEye.current) copilotEye.current = anchor('CamCopilot') ?? new THREE.Vector3(0.62, 1.92, -3.55)
          // (back to the normal grade from the ramp-open cue, so it has settled before the visitor stands and walks out)
          const rampOpenT = c.events.find((e) => e.type === 'ramp' && e.value === 'open' && e.t > 10)?.t ?? Infinity
          s.seatTarget = cineSample.space === 'ship' && ct < rampOpenT && cineSample.camPos.distanceTo(copilotEye.current) < 0.3 ? 1 : 0
          m.sh.visible = true
          m.sh.position.copy(cineSample.shipPos)
          m.sh.quaternion.copy(cineSample.shipQuat)
          m.sh.updateWorldMatrix(true, true)
          const cam3 = camera as THREE.PerspectiveCamera
          camUp.set(0, 1, 0)
          let cpos: THREE.Vector3
          if (cineSample.space === 'ship') {
            cpos = m.sh.localToWorld(tmp.copy(cineSample.camPos))
            const lk = m.sh.localToWorld(tmp2.copy(cineSample.camLook))
            // the cabin banks with the shuttle: tilt the camera's up toward the shuttle's up (85%)
            m.sh.getWorldQuaternion(shipQ)
            camUp.lerp(v1.set(0, 1, 0).applyQuaternion(shipQ), 0.85).normalize()
            camera.up.copy(camUp)
            camera.position.copy(cpos)
            camera.lookAt(lk)
          } else {
            cam(cineSample.camPos, cineSample.camLook)
          }
          // first-person walk (boarding and exit): subtle head bob while the eye actually walks through the cabin / down the ramp,
          // measured from the authored eye track itself (ship-local horizontal speed), so it never bobs while seated
          if (!reduce && cineSample.space === 'ship' && ct > 0.1) {
            c.sampler.sample(ct - 0.1, walkSample)
            if (walkSample.space === 'ship') {
              const speed = Math.hypot(cineSample.camPos.x - walkSample.camPos.x, cineSample.camPos.z - walkSample.camPos.z) / 0.1
              const k0 = smooth(Math.min(1, Math.max(0, (speed - 0.25) / 0.5)))
              if (k0 > 0) camera.position.y += Math.sin(ct * 9.2) * 0.013 * k0
            }
          }
          // mouse parallax (look around a little) + shake
          // (faded in over the first 1.5 s, since the boarding walk has none, and out over the last 1.5 s of flight_in,
          // since the player controller takes over without it)
          const look = Math.min(1, ct / 1.5) * (c.name === 'flight_in' ? Math.min(1, Math.max(0, (dur - ct) / 1.5)) : 1)
          // seated, the look-around widens to ~±85° yaw (the pilot sits 90° to the left) and ±20° pitch, with a soft centre
          // (|2tx|^1.5) so small pointer moves stay small; standing / walking keeps the gentle ±10° parallax
          // relative to where the pointer was when the visitor sat down (e.g. still on the YES button), so sitting never turns the view
          const sv = s.seatView
          if (s.seatTarget > 0 && !s.seatNeutral) s.seatNeutral = { x: s.tx, y: s.ty }
          if (sv === 0) s.seatNeutral = null
          const dx = s.tx - (s.seatNeutral?.x ?? 0), dy = s.ty - (s.seatNeutral?.y ?? 0)
          const yaw = Math.sign(dx) * Math.pow(Math.min(1, Math.abs(2 * dx)), 1.5)
          const pitch = Math.sign(dy) * Math.pow(Math.min(1, Math.abs(2 * dy)), 1.5)
          camera.rotateY(-look * lerp(s.tx * 0.35, yaw * 1.48, sv))
          camera.rotateX(-look * lerp(s.ty * 0.2, pitch * 0.35, sv))
          let shakeAmp = 0
          for (let i = c.shakes.length - 1; i >= 0; i--) {
            const sk = c.shakes[i]
            const u = (ct - sk.t) / sk.dur
            if (u >= 1 || u < 0) {
              if (u >= 1) c.shakes.splice(i, 1)
              continue
            }
            shakeAmp += sk.amp * Math.sin(Math.PI * Math.min(1, u)) ** 0.7
          }
          if (shakeAmp > 0 && !reduce) {
            const w = ct * 53
            camera.position.x += Math.sin(w * 1.7) * 0.02 * shakeAmp
            camera.position.y += Math.sin(w * 2.3 + 1) * 0.026 * shakeAmp
            camera.position.z += Math.sin(w * 1.3 + 2) * 0.014 * shakeAmp
            camera.rotateZ(Math.sin(w * 1.1) * 0.006 * shakeAmp)
          }
          camera.up.set(0, 1, 0)
          if (cam3.isPerspectiveCamera) setFov(cineSample.fov)
          // engines: thrust scales with climb/speed; rain streaks with speed; no rain inside the hull
          if (c.prevPos) {
            const sp = cineSample.shipPos.distanceTo(c.prevPos) / Math.max(dts, 0.001)
            stretch = 1 + Math.min(2.2, sp / 22)
            const thr = 0.35 + Math.min(1, sp / 25) * 0.9 + (ct > 8 && ct < 12 ? 0.3 : 0)
            for (const th of m.thrust) th.scale.set(1, 1, thr)
          }
          c.prevPos = (c.prevPos ?? new THREE.Vector3()).copy(cineSample.shipPos)
          const lp = cineSample.camPos
          const inside = cineSample.space === 'ship' && Math.abs(lp.x) < 2.4 && lp.z > -8.5 && lp.z < 5.8 && lp.y > 0.3 && lp.y < 4.2
          rain.visible = !indoors && !inside
          s.inCabin = inside
          if (c.name === 'flight_out' && cineSample.space === 'world') m.sh.visible = true
          if (ct >= dur) {
            P.onCaption?.(null)
            const name = c.name
            // the walk-off ends on the station deck: glide from that pose to the title view instead of cutting
            const home = name === 'flight_out' ? homeFromCamera() : null
            s.cine = null
            s.inCabin = false
            m.cabinLight.intensity = 0
            m.cockpitLight.intensity = 0
            // flight_in hands the eye to the player controller, which eases the fov itself; flight_out glides home
            if (!home && name !== 'flight_in') setFov(FOV)
            if (name === 'flight_in') {
              setRamp(0)
              snapLanded()
              boardMode.current = 'idle'
              poseRef.current = { ...ROOFTOP_SPAWN }
              P.onTransitionEnd?.('play')
            } else {
              s.home = home
              m.sh.visible = !!home?.shipVel
              boardMode.current = 'idle'
              s.mode = 'title'
              s.fast = false
              P.onTransitionEnd?.('title')
            }
          }
        }
      } else if (mode === 'landed') {
        // waiting for the app to flip to 'play'; hold the spawn view (PlayerController owns the camera once playing)
        if (!playing) cam(SPAWN_EYE, SPAWN_LOOK)
      }
    }

    // ----- seated-view grade (flight only, eased in/out over ~1 s; the realistic night look elsewhere) -----
    s.seatView += (s.seatTarget - s.seatView) * Math.min(1, Math.min(dt, 0.05) * 1.6)
    if (s.seatTarget === 0 && s.seatView < 0.002) s.seatView = 0
    {
      const sv = s.seatView
      gl.toneMappingExposure = BASE_EXPOSURE * (1 + 0.55 * sv)
      outFog.density = 0.0052 * (1 - 0.4 * sv)
      outFog.color.copy(fogBase).lerp(fogSeat, sv)
      scene.backgroundIntensity = 1 + 1.6 * sv
      if (!cityWindows.current && sv > 0 && t % 30 === 0) scene.traverse((o) => {
        const mt = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
        if (!cityWindows.current && mt && mt.name === 'city_windows') cityWindows.current = mt
      })
      if (cityWindows.current) cityWindows.current.emissiveIntensity = CITY_WINDOW_EMISSIVE * (1 + 1.1 * sv)
      // District 03 building (on by default; null with ?d03=0): the lit-room glazing follows the same blend, 0.8 standing -> 2.1 seated
      if (d03Glazing.mat) d03Glazing.mat.emissiveIntensity = 1 + D03_GLAZING_SEAT * sv
    }

    // ----- shared ambient motion -----
    // the Hover clip moves the root: never on a pad (CONTRACT: parked shuttle sits on its gear, no bobbing)
    if (m.hover) m.hover.setEffectiveWeight(0)
    m.shMixer.update(reduce ? 0 : Math.min(dt, 0.05))
    m.rsMixer.update(reduce ? 0 : Math.min(dt, 0.05))
    pilot?.mixer.update(reduce ? 0 : Math.min(dt, 0.05))
    for (const p of puffs) {
      if (p.life <= 0) continue
      p.life -= 0.012
      p.s.position.y += 0.04
      p.s.position.x += p.vx
      p.s.position.z += p.vz
      const kk = 1 - p.life
      p.s.scale.setScalar(2 + kk * 7)
      p.s.material.opacity = Math.max(0, p.life) * 0.55
      if (p.life <= 0) p.s.visible = false
    }
    skyFx.stars.position.copy(camera.position)
    skyFx.stars.visible = !indoors
    for (const l of skyFx.layers) l.visible = !indoors
    // rain follows the camera
    rain.position.set(camera.position.x, camera.position.y - 25, camera.position.z)
    rain.scale.y = stretch
    if (!reduce) {
      const ar = (rain.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array
      for (let i = 0; i < RN; i++) {
        let y = ar[i * 6 + 1] - 0.8
        if (y < 0) y += 50
        ar[i * 6 + 1] = y
        ar[i * 6 + 4] = y - 0.8
      }
      rain.geometry.attributes.position.needsUpdate = true
    }
  }, -1)

  const lamp = (c: number, x: number, y: number, z: number, i: number, d: number) => (
    <pointLight color={c} intensity={i * 1.4} distance={d} decay={2} position={[x, y, z]} />
  )

  return (
    <>
      <hemisphereLight args={[0x46525f, 0x0b0907, 0.3 * Math.PI]} />
      <directionalLight color={0x9fb0c4} intensity={0.32 * Math.PI} position={[-120, 220, 140]} />
      {/* lab interior lighting (lab coordinates). Only the set for the current floor is on, so shaders stay cheap. */}
      <group ref={mainLights} visible={false}>
        {(
          [
            // [colour, x, z, height above floor (lab units), intensity] in the ORIGINAL lab units; scaled by LAB_SCALE below
            [0xcfeaff, 0, -4, 9.2, 220], [0xff2bd6, -10, 2, 9.2, 150], [0x00e5ff, 10, 2, 9.2, 150],
            [0xffb000, -9, 17, 9.2, 70], [0x00e5ff, 9, 17, 9.2, 90], [0xe8f6ff, 0, 18, 9.2, 110], [0x8f6bff, 0, -10, 9.2, 130],
            [0xb8e4ff, 0, -3, 14.5, 260], [0xff2bd6, -12, -8, 5, 70], [0x00e5ff, 12, -8, 5, 70], [0xffb000, 0, 24, 6, 70],
          ] as const
        ).map(([c, x, z, h, i], k) => (
          <pointLight key={k} color={labPresent && c !== 0xffb000 ? 0xbcd6f2 : c} intensity={i * LAB_SCALE * LAB_SCALE * (labBaked ? 0.25 : labPresent ? 0.7 : 0.9)} distance={30 * LAB_SCALE} decay={2} position={[x * LAB_SCALE, LAB_Y + h * LAB_SCALE, z * LAB_SCALE]} />
        ))}
      </group>
      <group ref={labLightsGroup} visible={false}>
        {labLights?.map((l, k) => (
          <pointLight key={`ll${k}`} color={l.color} intensity={l.intensity} distance={l.distance} decay={2} position={l.pos} />
        ))}
      </group>
      <group ref={baseLights} visible={false}>
        {([-2, -9, -16] as const).map((z, k) => (
          <pointLight key={k} color={k % 2 ? 0x00e5ff : 0x8f6bff} intensity={70} distance={22} decay={2} position={[0, -140 + 3.8, z]} />
        ))}
      </group>
      <group position={OPEN_OFFSET}>
        <group ref={outLights}>
          {lamp(0xff2bd6, -12, 47, -4, 1.6, 50)}
          {lamp(0x00e5ff, 14, 46, -10, 1.6, 50)}
          {lamp(0xffb000, 0, 46, -20, 1.4, 36)}
          {lamp(0x00e5ff, 62, 66, -265, 1.6, 44)}
          {lamp(0xffb000, 62, 64, -285, 1.2, 36)}
        </group>
        <group ref={outdoor}>
          <SkylineCity content={content} projectShowcase={projectShowcase} reducedMotion={reducedMotion} />
          {/* Skyline Station 7 */}
          <primitive object={m.st} />
          <group position={[-8, 46.2, -2.2]} rotation={[0, 0.35, 0]}>
            <mesh>
              <boxGeometry args={[8.6, 3.5, 0.4]} />
              <meshStandardMaterial color={0x0b0d16} roughness={0.4} metalness={0.7} />
            </mesh>
            <mesh position={[0, 0, 0.22]}>
              <planeGeometry args={[8, 3]} />
              <meshBasicMaterial map={board.t} toneMapped={false} />
            </mesh>
            {[-3.6, 3.6].map((sx) => (
              <mesh key={sx} position={[sx, 3.5, 0]}>
                <cylinderGeometry args={[0.05, 0.05, 3.5, 6]} />
                <meshStandardMaterial color={0x8a90a0} metalness={0.9} roughness={0.3} />
              </mesh>
            ))}
          </group>
          <primitive object={m.lp} />
        </group>
        <group ref={skyGroup}>
          {skyFx.layers.map((l, i) => (
            <primitive key={i} object={l} />
          ))}
          <primitive object={m.sh} />
          <primitive object={m.rs} />
          {puffs.map((p, i) => (
            <primitive key={i} object={p.s} />
          ))}
        </group>
      </group>
      <primitive object={rain} />
      <primitive object={skyFx.stars} />
      <PostFx bloomRef={bloomRef} />
    </>
  )
}

MODELS.forEach((u) => useGLTF.preload(u, false, false, extendGLTFLoader))
