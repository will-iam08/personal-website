import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useGLTF } from '@react-three/drei'
import { extendGLTFLoader } from './gltfLoader'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { Locale, NpcDef, PortfolioContent } from '@/types/portfolio'
import { makePixelCanvasTexture } from './textures'
import { warnMissingClip } from './clips'
import { LAB_SCALE, LAB_Y, type PlayerPose } from './layout'
import type { RideState } from './ElevatorRide'

const FALLBACK_NPCS: NpcDef[] = [
  {
    id: 'aria',
    name: 'ARIA',
    kind: 'drone',
    line: {
      en: 'Welcome to W.Li Lab! Pause near any station to inspect.',
      zh: '欢迎来到 W.Li 实验室！在任意展台前停一下就能查看。',
    },
  },
  {
    id: 'dr-volt',
    name: 'DR. VOLT',
    kind: 'human',
    line: {
      en: 'MotionTrack caught 90–100% of reps—check the bench scope!',
      zh: 'MotionTrack 测试识别率 90–100%——快看工作台示波器！',
    },
  },
  {
    id: 'courier-7',
    name: 'COURIER-7',
    kind: 'human',
    line: {
      en: 'Take the elevator to the server room—Sector 05 is under construction.',
      zh: '乘电梯可去地下机房——05 号通道还在施工中。',
    },
  },
  {
    id: 'pong-bot',
    name: 'PONG-BOT',
    kind: 'bot',
    line: {
      en: 'Tennis rally? Step up to the arcade cabinet—I have not lost yet.',
      zh: '来打网球吗？站到街机台前——我还没输过。',
    },
  },
  {
    id: 'byte',
    name: 'BYTE',
    kind: 'dog',
    line: {
      en: 'Woof! (beep boop)',
      zh: '汪！（哔哔）',
    },
  },
]

interface NpcRuntime {
  def: NpcDef
  group: THREE.Group
  animate: (moving: boolean, near: boolean, dt: number, t: number) => void
  sprite: THREE.Sprite
  bubbleCanvas: HTMLCanvasElement
  bubbleCtx: CanvasRenderingContext2D | null
  bubbleTex: THREE.CanvasTexture
  path: Array<[number, number]>
  follow: boolean
  speed: number
  wp: number
  x: number
  z: number
  drawBubble: (loc: Locale) => void
}

function getNpcPatrolConfig(npc: NpcDef, index: number): {
  path: Array<[number, number]>
  follow: boolean
  speed: number
  coatHex: number
} {
  const c = getNpcPatrolConfigRaw(npc, index)
  // v5: patrol paths are authored in lab units; the lab is LAB_SCALE bigger
  return { ...c, path: c.path.map(([x, z]) => [x * LAB_SCALE, z * LAB_SCALE] as [number, number]), speed: c.speed * LAB_SCALE }
}

function getNpcPatrolConfigRaw(npc: NpcDef, index: number): {
  path: Array<[number, number]>
  follow: boolean
  speed: number
  coatHex: number
} {
  const idLower = npc.id.toLowerCase()
  const nameUpper = npc.name.toUpperCase()
  if (npc.kind === 'dog' || idLower.includes('byte') || nameUpper.includes('BYTE')) {
    return { path: [[2, 20]], follow: true, speed: 0.09, coatHex: 0x2b2f45 }
  }
  if (npc.kind === 'drone' || idLower.includes('aria') || nameUpper.includes('ARIA')) {
    return {
      path: [
        [-6.5, 16],
        [-1.5, 16],
      ],
      follow: false,
      speed: 0.02,
      coatHex: 0xd8dde8,
    }
  }
  if (npc.kind === 'bot' || idLower.includes('pong') || nameUpper.includes('PONG')) {
    return {
      path: [
        [10.6, 0.2],
        [10.6, 3.4],
      ],
      follow: false,
      speed: 0.012,
      coatHex: 0x3a4150,
    }
  }
  if (idLower.includes('volt') || nameUpper.includes('VOLT') || index === 1) {
    return {
      path: [
        [-7, -8],
        [-7, 5],
        [7, 5],
        [7, -8],
      ],
      follow: false,
      speed: 0.028,
      coatHex: 0xe8ecf5,
    }
  }
  return {
    path: [
      [5, 22],
      [6.5, 12],
      [4, -1],
      [-5, 8],
      [-4, 22],
    ],
    follow: false,
    speed: 0.034,
    coatHex: 0x2a3350,
  }
}

interface LabNpcsProps {
  content: PortfolioContent
  locale: Locale
  active: boolean
  reducedMotion: boolean
  poseRef: React.MutableRefObject<PlayerPose>
  onNearNpc?: (npc: NpcDef | null) => void
  /** authored patrol paths (world x,z relative to the lab, from lab.glb NPC_<id>_<n> empties); falls back to the procedural paths */
  npcPaths?: Record<string, Array<[number, number]>>
  /** lab.glb is real-scale: NPC models stay at their authored human size instead of the 2.05x of the scaled procedural lab */
  humanScale?: boolean
  /** elevator in use (panel open or riding): no NPC caption, it would cover the panel and the shaft signs */
  rideRef?: React.MutableRefObject<RideState | null>
}

export const LabNpcs: React.FC<LabNpcsProps> = ({
  content,
  locale,
  active,
  reducedMotion,
  poseRef,
  onNearNpc,
  npcPaths,
  humanScale = false,
  rideRef,
}) => {
  const holderRef = useRef<THREE.Group | null>(null)
  const tickRef = useRef<number>(0)
  const lastReportedIdRef = useRef<string | null>(null)
  const onNearNpcRef = useRef(onNearNpc)
  onNearNpcRef.current = onNearNpc

  const models = {
    aria: useGLTF('/models/npc-aria.glb', false, false, extendGLTFLoader),
    courier: useGLTF('/models/npc-courier.glb', false, false, extendGLTFLoader),
    pong: useGLTF('/models/npc-pongbot.glb', false, false, extendGLTFLoader),
    byte: useGLTF('/models/npc-byte.glb', false, false, extendGLTFLoader),
    volt: useGLTF('/models/researcher.glb', false, false, extendGLTFLoader),
  }
  const npcDefs = content.npcs && content.npcs.length > 0 ? content.npcs : FALLBACK_NPCS

  const bundle = useMemo(() => {
    const disposables: Array<{ dispose: () => void }> = []
    const root = new THREE.Group()

    const SCALE = humanScale ? 1 : 2.05 // models are authored at human scale; the lab is scaled up (see LAB_PLAYER_SCALE)
    const tune = (o: THREE.Object3D) =>
      o.traverse((c) => {
        const m = c as THREE.Mesh
        if (m.isMesh && m.material) {
          const mat = m.material as THREE.MeshStandardMaterial
          mat.envMapIntensity = 0.9
        }
      })
    const find = (o: THREE.Object3D, n: string) => o.getObjectByName(n) ?? null
    const swing = (n: THREE.Object3D | null, v: number) => {
      if (n) n.rotation.x = v
    }

    const runtimes: NpcRuntime[] = npcDefs.map((def, idx) => {
      const cfg = getNpcPatrolConfig(def, idx)
      const authored = npcPaths?.[def.id.toLowerCase()] ?? npcPaths?.[def.id]
      if (authored && authored.length > 0) cfg.path = authored
      const g = new THREE.Group()
      const idl = `${def.id} ${def.name}`.toLowerCase()
      let animate: NpcRuntime['animate'] = () => {}

      let src: THREE.Object3D
      let clips: THREE.AnimationClip[] = []
      if (def.kind === 'drone' || idl.includes('aria')) src = models.aria.scene
      else if (def.kind === 'bot' || idl.includes('pong')) src = models.pong.scene
      else if (def.kind === 'dog' || idl.includes('byte')) src = models.byte.scene
      else if (idl.includes('volt') || idx === 1) {
        src = models.volt.scene
        clips = models.volt.animations
      } else src = models.courier.scene
      // SkeletonUtils.clone: a skinned clone gets its own bones and skeleton (Object3D.clone would keep binding to the source's bones)
      const model = cloneSkinned(src)
      tune(model)
      if (src === models.aria.scene) {
        // ARIA's lights are small accents: cut their emission ~70% so they do not bloom over the drone
        model.traverse((c) => {
          const m = c as THREE.Mesh
          if (!m.isMesh) return
          const mat = (m.material as THREE.MeshStandardMaterial).clone()
          mat.emissiveIntensity = (mat.emissiveIntensity || 1) * 0.3
          if (c.name.startsWith('Rotor')) {
            // rotor discs read as faint spinning glass rather than bright plates
            mat.transparent = true
            mat.opacity = 0.22
            mat.emissiveIntensity = 0.4
            mat.depthWrite = false
          }
          m.material = mat
        })
      }
      model.scale.setScalar(SCALE)
      model.rotation.y = Math.PI // models face -Z; the walker rotates toward +Z
      g.add(model)

      if (clips.length > 0) {
        // DR. VOLT reuses researcher.glb with Sol's baked Idle / Walk / Talk clips; one mixer per clone, bound to that clone's bones
        const mixer = new THREE.AnimationMixer(model)
        const acts: Record<string, THREE.AnimationAction> = {}
        for (const c of clips) acts[c.name] = mixer.clipAction(c)
        let cur = ''
        const play = (n: string) => {
          if (cur === n) return
          if (!acts[n]) {
            warnMissingClip('researcher.glb (NPC)', n)
            return
          }
          const next = acts[n]
          next.reset().play()
          if (acts[cur]) acts[cur].crossFadeTo(next, 0.25, false)
          cur = n
        }
        play('Idle')
        animate = (moving, near, dt) => {
          play(moving ? 'Walk' : near ? 'Talk' : 'Idle')
          mixer.update(dt)
        }
      } else if (def.kind === 'drone' || idl.includes('aria')) {
        const rotors = find(model, 'Rotors')
        animate = (_m, _n, dt, t) => {
          if (rotors) rotors.rotation.z += dt * 12
          model.position.y = Math.sin(t * 0.05) * 0.04
        }
      } else if (def.kind === 'bot' || idl.includes('pong')) {
        const paddle = find(model, 'Paddle')
        animate = (moving, _n, _dt, t) => {
          if (paddle) paddle.position.x = Math.sin(t * (moving ? 0.2 : 0.06)) * 0.25
        }
      } else if (def.kind === 'dog' || idl.includes('byte')) {
        const legs = [0, 1, 2, 3].map((i) => find(model, `Leg${i}`))
        const tail = find(model, 'Tail')
        animate = (moving, _n, _dt, t) => {
          const sw = moving ? Math.sin(t * 0.35) * 0.6 : 0
          legs.forEach((l, i) => swing(l, i === 0 || i === 3 ? sw : -sw))
          if (tail) tail.rotation.z = Math.sin(t * (moving ? 0.5 : 0.18)) * 0.5
        }
      } else {
        const L = find(model, 'LegL'), R = find(model, 'LegR'), AL = find(model, 'ArmL'), AR = find(model, 'ArmR')
        animate = (moving, _n, _dt, t) => {
          const sw = moving ? Math.sin(t * 0.25) * 0.55 : 0
          swing(L, sw)
          swing(R, -sw)
          swing(AL, -sw * 0.8)
          swing(AR, sw * 0.8)
        }
      }

      const bubbleCanvas = document.createElement('canvas')
      bubbleCanvas.width = 176
      bubbleCanvas.height = 24
      const bubbleCtx = bubbleCanvas.getContext('2d')
      const bubbleTex = makePixelCanvasTexture(bubbleCanvas)
      const spriteMat = new THREE.SpriteMaterial({
        map: bubbleTex,
        transparent: true,
        depthWrite: false,
      })
      disposables.push(bubbleTex, spriteMat)

      const sprite = new THREE.Sprite(spriteMat)
      sprite.scale.set(4.2, 0.58, 1)
      sprite.position.y = def.kind === 'dog' ? 2.1 : def.kind === 'bot' ? 3.1 : 4.9
      sprite.visible = false
      g.add(sprite)

      const drawBubble = (loc: Locale) => {
        if (!bubbleCtx) return
        bubbleCtx.imageSmoothingEnabled = false
        bubbleCtx.clearRect(0, 0, 176, 24)
        bubbleCtx.fillStyle = '#0a0f1ef0'
        bubbleCtx.fillRect(0, 0, 176, 19)
        bubbleCtx.strokeStyle = '#ff2bd6'
        bubbleCtx.strokeRect(0.5, 0.5, 175, 18)
        bubbleCtx.fillStyle = '#0a0f1ef0'
        bubbleCtx.fillRect(83, 19, 10, 5)
        bubbleCtx.fillStyle = '#ff2bd6'
        bubbleCtx.font = '700 7px "Inter", sans-serif'
        bubbleCtx.textBaseline = 'top'
        bubbleCtx.fillText(def.name, 4, 5)
        const nameW = bubbleCtx.measureText(def.name).width
        bubbleCtx.fillStyle = '#d8f6ff'
        bubbleCtx.font = loc === 'zh' ? '9px "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif' : '11px "Inter", sans-serif'
        const rawText = def.line[loc] || def.line.en
        const maxChars = loc === 'zh' ? 12 : 20
        const clipped = rawText.length > maxChars ? `${rawText.slice(0, maxChars - 1)}…` : rawText
        bubbleCtx.fillText(clipped, 4 + nameW + 7, loc === 'zh' ? 4 : 3)
        bubbleTex.needsUpdate = true
      }
      drawBubble(locale)

      const startX = cfg.path[0][0]
      const startZ = cfg.path[0][1]
      g.position.set(startX, 0, startZ)
      root.add(g)

      return {
        def,
        group: g,
        animate,
        sprite,
        bubbleCanvas,
        bubbleCtx,
        bubbleTex,
        path: cfg.path,
        follow: cfg.follow,
        speed: cfg.speed,
        wp: cfg.path.length > 1 ? 1 : 0,
        x: startX,
        z: startZ,
        drawBubble,
      }
    })

    if (typeof document !== 'undefined' && document.fonts) {
      void document.fonts.ready.then(() => {
        runtimes.forEach((rt) => rt.drawBubble(locale))
      })
    }

    return {
      root,
      runtimes,
      dispose: () => disposables.forEach((d) => d.dispose()),
    }
  }, [npcDefs, npcPaths, humanScale, models.aria, models.courier, models.pong, models.byte, models.volt])

  useEffect(() => {
    bundle.runtimes.forEach((rt) => rt.drawBubble(locale))
  }, [bundle, locale])

  useEffect(() => {
    const holder = holderRef.current
    if (holder) holder.add(bundle.root)
    return () => {
      if (holder) holder.remove(bundle.root)
      bundle.dispose()
    }
  }, [bundle])

  useEffect(() => {
    if (!active && lastReportedIdRef.current !== null) {
      lastReportedIdRef.current = null
      onNearNpcRef.current?.(null)
    }
  }, [active])

  useFrame((state, rawDt) => {
    // the NPCs live in the lab (80 m underground): outdoors they were still drawn whenever the lab fell inside the view frustum
    if (holderRef.current) holderRef.current.visible = state.camera.position.y < 0
    if (!active) return
    const step = Math.min(rawDt, 0.05) * 60
    tickRef.current += reducedMotion ? 0 : step
    const t = tickRef.current
    const px = poseRef.current.x
    const pz = poseRef.current.z
    const playerInLab = poseRef.current.y < 0 && poseRef.current.y >= -110.0 && poseRef.current.x < 300 && !rideRef?.current

    let nearestTalking: NpcDef | null = null
    let bestDist = 6.0 * LAB_SCALE * 0.8
    let bubbleNpc: NpcRuntime | null = null
    let bubbleDist = 6.5 * LAB_SCALE * 0.8

    for (const n of bundle.runtimes) {
      let tx: number
      let tz: number
      if (n.follow) {
        const d = Math.hypot(px - n.x, pz - n.z)
        tx = px + Math.sin(t * 0.01) * 1.5
        tz = pz + 2.2
        if (!playerInLab || d < 2.6) {
          tx = n.x
          tz = n.z
        }
      } else {
        ;[tx, tz] = n.path[n.wp]
      }

      const dx = tx - n.x
      const dz = tz - n.z
      const dl = Math.hypot(dx, dz)
      const moving = dl > 0.15 && !reducedMotion

      if (moving) {
        const sp = Math.min(n.speed * step, dl)
        n.x += (dx / dl) * sp
        n.z += (dz / dl) * sp
        n.group.rotation.y = Math.atan2(dx, dz)
      } else if (!n.follow && n.path.length > 1) {
        n.wp = (n.wp + 1) % n.path.length
      }

      const nearPlayer = Math.hypot(px - n.x, pz - n.z) < 6 * LAB_SCALE * 0.8
      n.animate(moving, nearPlayer && playerInLab, Math.min(rawDt, 0.05), t)

      n.group.position.set(
        n.x,
        n.def.kind === 'drone' ? (reducedMotion ? 0 : Math.sin(t * 0.05 + n.x) * 0.15) : 0,
        n.z,
      )

      if (playerInLab) {
        const dist = Math.hypot(px - n.x, pz - n.z)
        n.sprite.visible = false
        if (dist > 1.4 && dist < bubbleDist) {
          bubbleDist = dist
          bubbleNpc = n
        }
        if (!n.follow && n.def.kind !== 'dog' && dist < bestDist) {
          bestDist = dist
          nearestTalking = n.def
        }
      } else {
        n.sprite.visible = false
      }
    }

    // only the nearest NPC shows a bubble, so bubbles never overlap
    if (bubbleNpc) (bubbleNpc as NpcRuntime).sprite.visible = true

    const nextId = nearestTalking?.id ?? null
    if (nextId !== lastReportedIdRef.current) {
      lastReportedIdRef.current = nextId
      onNearNpcRef.current?.(nearestTalking)
    }
  })

  return <group ref={holderRef} position={[0, LAB_Y, 0]} name="lab-npcs" />
}
