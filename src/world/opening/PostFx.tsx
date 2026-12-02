import React, { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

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

/**
 * Soft bloom on neon and lamps only (threshold 1.0) + ACES tone mapping, 4x MSAA scene target, rendered through an EffectComposer (`@react-three/postprocessing`
 * is not installed). Takes over the render loop (priority 1).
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
  const composer = useMemo(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping
    gl.toneMappingExposure = exposure
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })
    const c = new EffectComposer(gl, target)
    c.addPass(new RenderPass(scene, camera))
    const bp = new UnrealBloomPass(new THREE.Vector2(512, 512), bloom, 0.45, 1.0)
    if (bloomRef) bloomRef.current = bp
    c.addPass(bp)
    c.addPass(new OutputPass())
    return c
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera])

  useEffect(() => {
    composer.setPixelRatio(gl.getPixelRatio())
    composer.setSize(size.width, size.height)
  }, [composer, gl, size.width, size.height])
  useEffect(() => {
    gl.toneMappingExposure = exposure
  }, [gl, exposure])
  useEffect(() => () => composer.dispose(), [composer])

  useFrame(() => {
    composer.render()
  }, 1)
  return null
}
