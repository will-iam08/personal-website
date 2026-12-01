import React, { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { TorchPropPlacement } from './layout'

/**
 * Bright Daylight Sky Dome (`#78A7FF` zenith -> `#C6DEFF` horizon, zero dark void),
 * Square Pixel Sun, Drifting Flat Blocky 3D Clouds, and Warm Voxel Torches/Lanterns.
 */
export const SkyAndEnvironment: React.FC<{ torches: TorchPropPlacement[] }> = ({ torches }) => {
  const cloudsGroupRef = useRef<THREE.Group | null>(null)

  // Seamless Gradient Sky Sphere (top #78A7FF -> horizon #C8E0FF -> lower skirt #BDD8FF)
  const skyGeo = useMemo(() => {
    const geo = new THREE.SphereGeometry(68, 24, 18)
    const pos = geo.attributes.position
    const colors = new Float32Array(pos.count * 3)
    const zenith = new THREE.Color('#6E9EFF')
    const midSky = new THREE.Color('#78A7FF')
    const horizon = new THREE.Color('#BAD6FF')
    const temp = new THREE.Color()

    for (let i = 0; i < pos.count; i++) {
      const ny = pos.getY(i) / 68 // -1 .. +1
      if (ny >= 0) {
        const t = Math.pow(ny, 0.42)
        temp.copy(horizon).lerp(midSky, Math.min(1, t * 1.65)).lerp(zenith, t)
      } else {
        temp.copy(horizon)
      }
      colors[i * 3] = temp.r
      colors[i * 3 + 1] = temp.g
      colors[i * 3 + 2] = temp.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geo
  }, [])

  // Merged Blocky 3D Cloud Layer (classic flat white 3D cloud slabs with directional face shading)
  const cloudMeshGeo = useMemo(() => {
    const patterns: Array<[number, number, number, number]> = [
      [-36, -18, 8, 4],
      [-28, -16, 5, 3],
      [-14, -26, 10, 4],
      [6, -20, 9, 5],
      [12, -18, 5, 3],
      [26, -12, 8, 4],
      [-22, 6, 9, 4],
      [4, 14, 11, 4],
      [24, 18, 7, 4],
      [-34, 22, 8, 3],
      [38, -24, 9, 4],
    ]

    const positions: number[] = []
    const colors: number[] = []
    const indices: number[] = []
    let vCount = 0

    const pushBox = (cx: number, cz: number, w: number, d: number) => {
      const h = 0.75
      const x0 = cx - w / 2
      const x1 = cx + w / 2
      const z0 = cz - d / 2
      const z1 = cz + d / 2
      const y0 = 0
      const y1 = h

      const faces: Array<{ pts: [number, number, number][]; b: number }> = [
        {
          b: 1.0,
          pts: [
            [x0, y1, z1],
            [x1, y1, z1],
            [x1, y1, z0],
            [x0, y1, z0],
          ],
        },
        {
          b: 0.78,
          pts: [
            [x0, y0, z0],
            [x1, y0, z0],
            [x1, y0, z1],
            [x0, y0, z1],
          ],
        },
        {
          b: 0.9,
          pts: [
            [x0, y0, z1],
            [x1, y0, z1],
            [x1, y1, z1],
            [x0, y1, z1],
          ],
        },
        {
          b: 0.9,
          pts: [
            [x1, y0, z0],
            [x0, y0, z0],
            [x0, y1, z0],
            [x1, y1, z0],
          ],
        },
        {
          b: 0.84,
          pts: [
            [x1, y0, z1],
            [x1, y0, z0],
            [x1, y1, z0],
            [x1, y1, z1],
          ],
        },
        {
          b: 0.84,
          pts: [
            [x0, y0, z0],
            [x0, y0, z1],
            [x0, y1, z1],
            [x0, y1, z0],
          ],
        },
      ]

      for (const f of faces) {
        const base = vCount
        for (const p of f.pts) {
          positions.push(p[0], p[1], p[2])
          colors.push(f.b, f.b, Math.min(1, f.b * 1.02))
          vCount++
        }
        indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
      }
    }

    for (const [cx, cz, w, d] of patterns) {
      pushBox(cx, cz, w, d)
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeBoundingSphere()
    return geo
  }, [])

  useEffect(() => {
    return () => {
      skyGeo.dispose()
      cloudMeshGeo.dispose()
    }
  }, [cloudMeshGeo, skyGeo])

  useFrame(({ clock }) => {
    if (cloudsGroupRef.current) {
      // Gentle slow drift across the sky
      const offset = (clock.getElapsedTime() * 0.45) % 90
      cloudsGroupRef.current.position.x = offset - 45
    }
  })

  return (
    <group name="sky-and-environment">
      {/* Gradient Daylight Sky Dome */}
      <mesh geometry={skyGeo}>
        <meshBasicMaterial vertexColors side={THREE.BackSide} depthWrite={false} fog={false} />
      </mesh>

      {/* Square Pixel Sun in Upper Sky */}
      <group position={[26, 36, -24]} rotation={[0.68, -0.72, 0]}>
        <mesh>
          <planeGeometry args={[9.5, 9.5]} />
          <meshBasicMaterial
            color="#FFF5A8"
            transparent
            opacity={0.42}
            side={THREE.DoubleSide}
            fog={false}
          />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[5.8, 5.8]} />
          <meshBasicMaterial color="#FFFDF0" side={THREE.DoubleSide} fog={false} />
        </mesh>
      </group>

      {/* Two Tiled Copies of Blocky Clouds for Seamless Wrapping */}
      <group ref={cloudsGroupRef} position={[0, 21.5, 0]}>
        <mesh geometry={cloudMeshGeo}>
          <meshBasicMaterial vertexColors transparent opacity={0.9} fog={false} />
        </mesh>
        <mesh geometry={cloudMeshGeo} position={[90, 0, 0]}>
          <meshBasicMaterial vertexColors transparent opacity={0.9} fog={false} />
        </mesh>
      </group>

      {/* Warm Voxel Torches & Hanging Lanterns */}
      {torches.map((tp, idx) => {
        if (tp.kind === 'lantern') {
          return (
            <group key={idx} position={[tp.x, tp.y, tp.z]}>
              {/* Iron Chain */}
              <mesh position={[0, 0.34, 0]}>
                <boxGeometry args={[0.07, 0.42, 0.07]} />
                <meshBasicMaterial color="#3A3D45" />
              </mesh>
              {/* Lantern Cap */}
              <mesh position={[0, 0.14, 0]}>
                <boxGeometry args={[0.26, 0.08, 0.26]} />
                <meshBasicMaterial color="#2D3038" />
              </mesh>
              {/* Warm Glowing Lantern Core */}
              <mesh position={[0, -0.02, 0]}>
                <boxGeometry args={[0.32, 0.28, 0.32]} />
                <meshBasicMaterial color="#FFDF7D" />
              </mesh>
              <mesh position={[0, -0.18, 0]}>
                <boxGeometry args={[0.34, 0.06, 0.34]} />
                <meshBasicMaterial color="#2D3038" />
              </mesh>
            </group>
          )
        }

        // Angled Wall Torch
        const nx = tp.wallNormal?.[0] ?? 0
        const nz = tp.wallNormal?.[2] ?? 0
        const tiltZ = -nx * 0.36
        const tiltX = nz * 0.36
        return (
          <group key={idx} position={[tp.x, tp.y, tp.z]} rotation={[tiltX, 0, tiltZ]}>
            <mesh position={[0, -0.1, 0]}>
              <boxGeometry args={[0.11, 0.42, 0.11]} />
              <meshBasicMaterial color="#7C5832" />
            </mesh>
            <mesh position={[0, 0.14, 0]}>
              <boxGeometry args={[0.13, 0.13, 0.13]} />
              <meshBasicMaterial color="#FF9E2C" />
            </mesh>
            <mesh position={[0, 0.19, 0]}>
              <boxGeometry args={[0.08, 0.08, 0.08]} />
              <meshBasicMaterial color="#FFF7C2" />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}
