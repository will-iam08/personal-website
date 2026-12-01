import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { Locale, NpcDef, PortfolioContent } from '@/types/portfolio'
import { makePixelCanvasTexture } from './textures'
import { LAB_Y, type PlayerPose } from './layout'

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
  legs: THREE.Mesh[]
  arms: THREE.Mesh[]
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
}

export const LabNpcs: React.FC<LabNpcsProps> = ({
  content,
  locale,
  active,
  reducedMotion,
  poseRef,
  onNearNpc,
}) => {
  const holderRef = useRef<THREE.Group | null>(null)
  const tickRef = useRef<number>(0)
  const lastReportedIdRef = useRef<string | null>(null)
  const onNearNpcRef = useRef(onNearNpc)
  onNearNpcRef.current = onNearNpc

  const npcDefs = content.npcs && content.npcs.length > 0 ? content.npcs : FALLBACK_NPCS

  const bundle = useMemo(() => {
    const disposables: Array<{ dispose: () => void }> = []
    const root = new THREE.Group()

    const mkBox = (
      w: number,
      h: number,
      d: number,
      col: number,
      x: number,
      y: number,
      z: number,
      parent: THREE.Group,
    ): THREE.Mesh => {
      const geo = new THREE.BoxGeometry(w, h, d)
      const mat = new THREE.MeshBasicMaterial({ color: col })
      disposables.push(geo, mat)
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      parent.add(m)
      return m
    }

    const runtimes: NpcRuntime[] = npcDefs.map((def, idx) => {
      const cfg = getNpcPatrolConfig(def, idx)
      const g = new THREE.Group()
      const legs: THREE.Mesh[] = []
      const arms: THREE.Mesh[] = []

      if (def.kind === 'human') {
        legs.push(
          mkBox(0.32, 1.5, 0.32, 0x1a1d2b, -0.2, 0.75, 0, g),
          mkBox(0.32, 1.5, 0.32, 0x1a1d2b, 0.2, 0.75, 0, g),
        )
        mkBox(1.0, 1.8, 0.6, cfg.coatHex, 0, 2.4, 0, g)
        arms.push(
          mkBox(0.28, 1.5, 0.28, cfg.coatHex, -0.64, 2.5, 0, g),
          mkBox(0.28, 1.5, 0.28, cfg.coatHex, 0.64, 2.5, 0, g),
        )
        mkBox(0.7, 0.7, 0.7, 0xc99a7a, 0, 3.65, 0, g)
        mkBox(0.72, 0.18, 0.1, 0x00e5ff, 0, 3.72, 0.36, g)
        mkBox(0.74, 0.22, 0.74, 0x141826, 0, 4.05, 0, g)
      } else if (def.kind === 'drone') {
        mkBox(1.0, 0.7, 1.0, 0xd8dde8, 0, 3.2, 0, g)
        mkBox(0.6, 0.18, 0.1, 0x00e5ff, 0, 3.25, 0.51, g)
        mkBox(1.4, 0.08, 0.2, 0x8094aa, 0, 3.62, 0, g)
        mkBox(0.2, 0.08, 1.4, 0x8094aa, 0, 3.62, 0, g)
        mkBox(0.5, 0.04, 0.5, 0x00e5ff, 0, 2.82, 0, g)
      } else if (def.kind === 'bot') {
        mkBox(1.1, 1.4, 0.8, 0x3a4150, 0, 1.4, 0, g)
        mkBox(0.9, 0.7, 0.1, 0x38ff9c, 0, 1.6, 0.41, g)
        mkBox(0.3, 0.7, 0.3, 0x2a2f3a, -0.3, 0.35, 0, g)
        mkBox(0.3, 0.7, 0.3, 0x2a2f3a, 0.3, 0.35, 0, g)
        mkBox(0.08, 0.6, 0.08, 0xff2bd6, 0, 2.4, 0, g)
      } else {
        // 'dog' (BYTE)
        mkBox(0.7, 0.5, 1.2, 0x2b2f45, 0, 0.75, 0, g)
        mkBox(0.5, 0.5, 0.5, 0x2b2f45, 0, 1.05, 0.75, g)
        mkBox(0.3, 0.08, 0.05, 0x00e5ff, 0, 1.12, 1.01, g)
        mkBox(0.08, 0.08, 0.5, 0xff2bd6, 0, 0.95, -0.75, g)
        for (const [lx, lz] of [
          [-0.25, 0.45],
          [0.25, 0.45],
          [-0.25, -0.45],
          [0.25, -0.45],
        ] as const) {
          legs.push(mkBox(0.16, 0.5, 0.16, 0x1a1d2b, lx, 0.25, lz, g))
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
        bubbleCtx.font = '700 7px "Silkscreen", monospace'
        bubbleCtx.textBaseline = 'top'
        bubbleCtx.fillText(def.name, 4, 5)
        const nameW = bubbleCtx.measureText(def.name).width
        bubbleCtx.fillStyle = '#d8f6ff'
        bubbleCtx.font = loc === 'zh' ? '9px "Fusion Pixel", monospace' : '11px "VT323", monospace'
        const rawText = def.line[loc] || def.line.en
        const maxChars = loc === 'zh' ? 14 : 24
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
        legs,
        arms,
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
  }, [npcDefs])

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

  useFrame((_, rawDt) => {
    if (!active) return
    const step = Math.min(rawDt, 0.05) * 60
    tickRef.current += reducedMotion ? 0 : step
    const t = tickRef.current
    const px = poseRef.current.x
    const pz = poseRef.current.z
    const playerInLab = poseRef.current.y < 0 && poseRef.current.y >= -110.0

    let nearestTalking: NpcDef | null = null
    let bestDist = 6.0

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

      const sw = moving ? Math.sin(t * 0.25 + n.x) * 0.5 : 0
      n.legs.forEach((l, i) => {
        l.rotation.x = i % 2 ? sw : -sw
      })
      n.arms.forEach((a, i) => {
        a.rotation.x = i % 2 ? -sw : sw
      })

      n.group.position.set(
        n.x,
        n.def.kind === 'drone' ? (reducedMotion ? 0 : Math.sin(t * 0.05 + n.x) * 0.15) : 0,
        n.z,
      )

      if (playerInLab) {
        const dist = Math.hypot(px - n.x, pz - n.z)
        n.sprite.visible = dist > 1.4 && dist < 6.5
        if (!n.follow && n.def.kind !== 'dog' && dist < bestDist) {
          bestDist = dist
          nearestTalking = n.def
        }
      } else {
        n.sprite.visible = false
      }
    }

    const nextId = nearestTalking?.id ?? null
    if (nextId !== lastReportedIdRef.current) {
      lastReportedIdRef.current = nextId
      onNearNpcRef.current?.(nearestTalking)
    }
  })

  return <group ref={holderRef} position={[0, LAB_Y, 0]} name="lab-npcs" />
}
