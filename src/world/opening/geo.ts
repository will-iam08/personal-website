import * as THREE from 'three'

/** Merged-box geometry builder (port of the mockup's G/quad/box). Vertex colours are authored in sRGB. */
export interface Geo {
  p: number[]
  u: number[]
  c: number[]
}
export type Rgb = [number, number, number]

export const newGeo = (): Geo => ({ p: [], u: [], c: [] })
const L = (v: number) => Math.pow(Math.max(0, v), 2.2)

function quad(g: Geo, a: number[], b: number[], c2: number[], d: number[], uw: number, vh: number, col: Rgb, o: [number, number] | null) {
  g.p.push(...a, ...b, ...c2, ...a, ...c2, ...d)
  const U = o
    ? [[o[0], o[1]], [o[0] + uw, o[1]], [o[0] + uw, o[1] + vh], [o[0], o[1] + vh]]
    : [[0.004, 0.004], [0.004, 0.004], [0.004, 0.004], [0.004, 0.004]]
  g.u.push(...U[0], ...U[1], ...U[2], ...U[0], ...U[2], ...U[3])
  const cc = col.map(L)
  for (let i = 0; i < 6; i++) g.c.push(...cc)
}

export function box(g: Geo, x: number, y: number, z: number, w: number, h: number, d: number, col: Rgb, rnd?: () => number) {
  const x0 = x - w / 2, x1 = x + w / 2, y0 = y, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2
  const o: [number, number] | null = rnd ? [rnd() * 8, rnd() * 8] : null
  const s = 1 / 32
  quad(g, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], d * s, h * s, col, o)
  quad(g, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], d * s, h * s, col, o)
  quad(g, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], w * s, h * s, col, o)
  quad(g, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], w * s, h * s, col, o)
  quad(g, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 0, 0, col, null)
}

export function geoMesh(g: Geo, mat: THREE.Material): THREE.Mesh {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.p, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.u, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.c, 3))
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return new THREE.Mesh(geo, mat)
}

export const hex = (h: string): Rgb => {
  const n = parseInt(h.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
export const sc = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k]
export const NEON = ['#ff2bd6', '#00e5ff', '#ffb000', '#8f6bff']
export const WIN = ['#00e5ff', '#ff2bd6', '#ffb000', '#9a8cff', '#e8f6ff', '#ffe2b0']

export function seeded(seed: number) {
  let s = seed
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]
  return { rnd, pick }
}

export function pixTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = t.minFilter = THREE.NearestFilter
  t.generateMipmaps = false
  return t
}
