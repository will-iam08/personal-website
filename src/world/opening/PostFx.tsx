import React, { useEffect, useMemo, useState } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { quality, TIERS } from '../quality'
import { QA_HOOKS } from '@/state/qa'

/** Night-city environment map for PBR reflections: smoggy grey-blue sky, warm street glow below, small neon accents. */
export function useNeonEnvironment(): THREE.Texture {
  const gl = useThree((s) => s.gl)
  return useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl)
    const E = new THREE.Scene()
    E.background = new THREE.Color(0x050608)
    E.add(new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), new THREE.MeshBasicMaterial({ color: 0x0a0c10, side: THREE.BackSide })))
    const panels: Array<[number, number, number, number, number, number]> = [
      [0x7a2a66, -30, 8, -20, 10, 3],
      [0x1f6f80, 30, 10, -10, 10, 3],
      [0x6a4a26, 0, -6, -40, 40, 6],
      [0x1b2130, 0, 40, 0, 60, 20],
    ]
    for (const [c, x, y, z, w, h] of panels) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }))
      m.position.set(x, y, z)
      m.lookAt(0, 0, 0)
      E.add(m)
    }
    const tex = pm.fromScene(E, 0.02).texture
    pm.dispose()
    return tex
  }, [gl])
}

/** Last measured GPU time of the whole post-processed frame (EXT_disjoint_timer_query_webgl2), read by the QualityGovernor. */
export const frameGpu = { ms: null as number | null, supported: false }

/**
 * Soft bloom on neon and lamps only (threshold 1.0) + ACES tone mapping, rendered through an EffectComposer (`@react-three/postprocessing`
 * is not installed). Takes over the render loop (priority 1). The quality tier (src/world/quality.ts) sets MSAA and the bloom resolution;
 * neither changes a shader, so switching tiers never triggers shader compiles.
 */
export function PostFx({
  exposure = 0.7,
  bloom = 0.35,
  bloomRef,
}: {
  exposure?: number
  bloom?: number
  bloomRef?: React.MutableRefObject<UnrealBloomPass | null>
}) {
  const { gl, scene, camera, size } = useThree()
  const [tierN, setTierN] = useState(quality.tier)
  useEffect(() => quality.subscribe(() => setTierN(quality.tier)), [])
  const spec = TIERS[tierN]
  const { composer, bp } = useMemo(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = exposure
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality.spec.msaa })
    const c = new EffectComposer(gl, target)
    c.addPass(new RenderPass(scene, camera))
    const bp = new UnrealBloomPass(new THREE.Vector2(512, 512), bloom, 0.45, 1.0)
    if (bloomRef) bloomRef.current = bp
    c.addPass(bp)
    c.addPass(new OutputPass())
    if (QA_HOOKS) (window as unknown as Record<string, unknown>).__postfx = { composer: c, bloom: bp }
    return { composer: c, bp }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera])

  // MSAA only on the scene target (the second ping-pong target never needs it)
  useEffect(() => {
    const rt1 = composer.renderTarget1
    const rt2 = composer.renderTarget2
    if (rt1.samples !== spec.msaa) {
      rt1.samples = spec.msaa
      rt1.dispose()
    }
    if (rt2.samples !== 0) {
      rt2.samples = 0
      rt2.dispose()
    }
  }, [composer, spec.msaa])

  const dpr = useThree((s) => s.viewport.dpr)
  useEffect(() => {
    composer.setPixelRatio(gl.getPixelRatio())
    composer.setSize(size.width, size.height)
    // bloom at a fraction of the canvas: it is blurry by nature, so a smaller target looks the same and costs a fraction
    const pr = gl.getPixelRatio()
    bp.setSize(Math.max(64, Math.round(size.width * pr * spec.bloomScale)), Math.max(64, Math.round(size.height * pr * spec.bloomScale)))
  }, [composer, bp, gl, size.width, size.height, dpr, spec.bloomScale])
  useEffect(() => {
    gl.toneMappingExposure = exposure
  }, [gl, exposure])
  useEffect(() => () => composer.dispose(), [composer])

  // GPU timer (where the browser exposes it) so the governor can see real headroom under vsync
  const timer = useMemo(() => {
    const ctx = gl.getContext() as WebGL2RenderingContext
    const ext = ctx.getExtension?.('EXT_disjoint_timer_query_webgl2') as { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null
    frameGpu.supported = !!ext
    return ext ? { ctx, ext, pending: [] as WebGLQuery[] } : null
  }, [gl])

  useFrame(() => {
    let q: WebGLQuery | null = null
    if (timer && timer.pending.length < 4) {
      q = timer.ctx.createQuery()
      if (q) timer.ctx.beginQuery(timer.ext.TIME_ELAPSED_EXT, q)
    }
    composer.render()
    if (timer) {
      if (q) {
        timer.ctx.endQuery(timer.ext.TIME_ELAPSED_EXT)
        timer.pending.push(q)
      }
      const head = timer.pending[0]
      if (head && timer.ctx.getQueryParameter(head, timer.ctx.QUERY_RESULT_AVAILABLE)) {
        timer.pending.shift()
        if (!timer.ctx.getParameter(timer.ext.GPU_DISJOINT_EXT)) frameGpu.ms = timer.ctx.getQueryParameter(head, timer.ctx.QUERY_RESULT) / 1e6
        timer.ctx.deleteQuery(head)
      }
    }
  }, 1)
  return null
}
