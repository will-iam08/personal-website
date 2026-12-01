import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { LAB_Y } from './layout'

/**
 * v5 lab showpiece, authored in the ORIGINAL lab units (the parent group scales everything by LAB_SCALE):
 * clerestory windows over the central atrium, volumetric-looking light shafts + drifting dust, a big gyroscope-hologram centrepiece
 * above the skills table with a light column, and a mezzanine (side balconies + a cross bridge) near the ceiling.
 * Static dark geometry for the atrium shell and mezzanine lives in the lab's merged buffer (LabTowerAndStations); this file only holds
 * the glowing / animated parts.
 */
const Y = LAB_Y
const TABLE_Z = -3

/** clerestory window panels: [x, z, rotY, width] on the four atrium walls (inner faces) */
export const ATRIUM = { x0: -9, x1: 9, z0: -12, z1: 5, y0: 11.9, y1: 17.4 }

function shaftTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 32
  c.height = 128
  const g = c.getContext('2d')!
  const img = g.createImageData(32, 128)
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 32; x++) {
      const u = (x + 0.5) / 32
      const edge = Math.sin(Math.PI * u) ** 1.6
      const along = Math.pow(1 - y / 127, 0.7) // bright at the window (top), fading toward the floor
      const i = (y * 32 + x) * 4
      img.data[i] = 200
      img.data[i + 1] = 235
      img.data[i + 2] = 255
      img.data[i + 3] = Math.round(255 * edge * along)
    }
  g.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export const LabAtrium: React.FC<{ reducedMotion: boolean }> = ({ reducedMotion }) => {
  const g1 = useRef<THREE.Group>(null)
  const g2 = useRef<THREE.Group>(null)
  const g3 = useRef<THREE.Group>(null)
  const core = useRef<THREE.Mesh>(null)
  const dust = useRef<THREE.Points>(null)
  const col = useRef<THREE.Mesh>(null)

  const res = useMemo(() => {
    const shaftTex = shaftTexture()
    const shaftMat = new THREE.MeshBasicMaterial({
      map: shaftTex, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
    })
    // shafts: from the clerestory windows down and inward, in lab units
    const shafts: Array<{ pos: THREE.Vector3; quat: THREE.Quaternion; len: number; w: number }> = []
    const mk = (x: number, z: number, tx: number, tz: number, w: number) => {
      const top = new THREE.Vector3(x, Y + 14.4, z)
      const bot = new THREE.Vector3(tx, Y + 0.3, tz)
      const dir = bot.clone().sub(top)
      const len = dir.length()
      dir.normalize()
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir) // plane +Y points back up to the window
      shafts.push({ pos: top.clone().add(bot).multiplyScalar(0.5), quat, len, w })
    }
    for (const x of [-5.5, 0, 5.5]) {
      mk(x, ATRIUM.z0 + 0.3, x * 0.8 + 1.5, -3 + 5, 3.2)
      mk(x, ATRIUM.z1 - 0.3, x * 0.8 - 1.5, -3 - 5, 3.2)
    }
    for (const z of [-7, -1.5]) {
      mk(ATRIUM.x0 + 0.3, z, 3.5, z + 1, 3.0)
      mk(ATRIUM.x1 - 0.3, z, -3.5, z + 1, 3.0)
    }
    const windowMat = new THREE.MeshBasicMaterial({ color: 0xc6ecff, toneMapped: false, side: THREE.DoubleSide })
    const ringMats = [0x00e5ff, 0xff2bd6, 0xe8f6ff].map(
      (c) => new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: 0.85, toneMapped: false }),
    )
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x9be8ff, wireframe: true, transparent: true, opacity: 0.9, toneMapped: false })
    const colMat = new THREE.MeshBasicMaterial({ color: 0x7fe2ff, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false })
    const baseMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
    const railMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false })
    const underMat = new THREE.MeshBasicMaterial({ color: 0xff2bd6, toneMapped: false })
    // dust motes through the atrium
    const N = 220
    const pos = new Float32Array(N * 3)
    let s = 7
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < N; i++) pos.set([(rnd() - 0.5) * 17, Y + rnd() * 16, ATRIUM.z0 + 0.5 + rnd() * 16], i * 3)
    const dg = new THREE.BufferGeometry()
    dg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const dustMat = new THREE.PointsMaterial({ color: 0xcfeeff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false })
    const geos = {
      shaft: shaftTex,
      plane: new THREE.PlaneGeometry(1, 1),
      ringA: new THREE.TorusGeometry(4.2, 0.05, 6, 48),
      ringB: new THREE.TorusGeometry(3.4, 0.05, 6, 48),
      ringC: new THREE.TorusGeometry(2.6, 0.05, 6, 40),
      core: new THREE.IcosahedronGeometry(1.5, 1),
      col: new THREE.CylinderGeometry(0.28, 0.28, 17, 12, 1, true),
      colWide: new THREE.CylinderGeometry(1.2, 1.2, 17, 16, 1, true),
      base: new THREE.RingGeometry(3.4, 6.2, 48),
      box: new THREE.BoxGeometry(1, 1, 1),
    }
    return { shafts, shaftMat, windowMat, ringMats, coreMat, colMat, baseMat, railMat, underMat, dg, dustMat, geos, dust: pos }
  }, [])
  useEffect(
    () => () => {
      const r = res
      r.shaftMat.dispose()
      r.windowMat.dispose()
      r.ringMats.forEach((m) => m.dispose())
      ;[r.coreMat, r.colMat, r.baseMat, r.railMat, r.underMat, r.dustMat].forEach((m) => m.dispose())
      r.dg.dispose()
      Object.values(r.geos).forEach((g) => g.dispose())
    },
    [res],
  )

  useFrame(({ clock }) => {
    const t = reducedMotion ? 0 : clock.getElapsedTime()
    if (g1.current) g1.current.rotation.set(0.5 + t * 0.12, t * 0.35, 0)
    if (g2.current) g2.current.rotation.set(-0.35, t * -0.5, 0.9 + t * 0.1)
    if (g3.current) g3.current.rotation.set(1.25, t * 0.8, -0.4 - t * 0.15)
    if (core.current) {
      core.current.rotation.y = t * 0.6
      core.current.rotation.x = t * 0.25
    }
    res.shaftMat.opacity = 0.13 + Math.sin(t * 0.4) * 0.02
    if (col.current) (col.current.material as THREE.MeshBasicMaterial).opacity = 0.12 + Math.sin(t * 1.3) * 0.03
    if (dust.current && !reducedMotion) {
      const a = res.dust
      for (let i = 0; i < a.length / 3; i++) {
        a[i * 3 + 1] += 0.004 + (i % 5) * 0.0007
        a[i * 3] += Math.sin(t * 0.3 + i) * 0.0016
        if (a[i * 3 + 1] > Y + 16.5) a[i * 3 + 1] = Y + 0.5
      }
      ;(dust.current.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true
    }
  })

  const { x0, x1, z0, z1 } = ATRIUM
  const winY = Y + 14.9
  return (
    <group name="lab-atrium">
      {/* clerestory window panels on the four atrium walls (inner faces) */}
      {[-5.5, 0, 5.5].map((x) => (
        <React.Fragment key={x}>
          <mesh geometry={res.geos.plane} material={res.windowMat} position={[x, winY, z0 + 0.22]} scale={[3.4, 3.7, 1]} />
          <mesh geometry={res.geos.plane} material={res.windowMat} position={[x, winY, z1 - 0.22]} scale={[3.4, 3.7, 1]} rotation={[0, Math.PI, 0]} />
        </React.Fragment>
      ))}
      {[-7, -1.5].map((z) => (
        <React.Fragment key={z}>
          <mesh geometry={res.geos.plane} material={res.windowMat} position={[x0 + 0.22, winY, z]} scale={[3.2, 3.7, 1]} rotation={[0, Math.PI / 2, 0]} />
          <mesh geometry={res.geos.plane} material={res.windowMat} position={[x1 - 0.22, winY, z]} scale={[3.2, 3.7, 1]} rotation={[0, -Math.PI / 2, 0]} />
        </React.Fragment>
      ))}

      {/* light shafts (two crossed planes each) */}
      {res.shafts.map((s, i) => (
        <group key={i} position={s.pos} quaternion={s.quat}>
          <mesh geometry={res.geos.plane} material={res.shaftMat} scale={[s.w, s.len, 1]} />
          <mesh geometry={res.geos.plane} material={res.shaftMat} scale={[s.w, s.len, 1]} rotation={[0, Math.PI / 2, 0]} />
        </group>
      ))}
      <points ref={dust} geometry={res.dg} material={res.dustMat} frustumCulled={false} />

      {/* centrepiece: gyroscope hologram over the skills table + light column */}
      <group position={[0, Y + 9.6, TABLE_Z]}>
        <group ref={g1}>
          <mesh geometry={res.geos.ringA} material={res.ringMats[0]} />
        </group>
        <group ref={g2}>
          <mesh geometry={res.geos.ringB} material={res.ringMats[1]} />
        </group>
        <group ref={g3}>
          <mesh geometry={res.geos.ringC} material={res.ringMats[2]} />
        </group>
        <mesh ref={core} geometry={res.geos.core} material={res.coreMat} />
      </group>
      <mesh ref={col} geometry={res.geos.col} material={res.colMat} position={[0, Y + 9.6, TABLE_Z]} />
      <mesh geometry={res.geos.colWide} material={res.colMat} position={[0, Y + 9.6, TABLE_Z]} />
      <mesh geometry={res.geos.base} material={res.baseMat} position={[0, Y + 0.04, TABLE_Z]} rotation={[-Math.PI / 2, 0, 0]} />

      {/* mezzanine: neon rails + underglow along both balconies and the cross bridge (slabs are in the merged buffer) */}
      {[-1, 1].map((sd) => (
        <React.Fragment key={sd}>
          <mesh geometry={res.geos.box} material={res.railMat} position={[sd * 13.2, Y + 10.35, 6]} scale={[0.06, 0.06, 36]} />
          <mesh geometry={res.geos.box} material={res.underMat} position={[sd * 14.3, Y + 9.27, 6]} scale={[0.08, 0.05, 36]} />
        </React.Fragment>
      ))}
      <mesh geometry={res.geos.box} material={res.railMat} position={[0, Y + 11.1, -11]} scale={[31, 0.06, 0.06]} />
      <mesh geometry={res.geos.box} material={res.underMat} position={[0, Y + 9.97, -11]} scale={[31, 0.05, 0.08]} />
    </group>
  )
}
