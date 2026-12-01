import * as THREE from 'three'

/** 32 skin pixels = 1.80 m player height (standard 1.8-block humanoid scale). */
export const SKIN_PX = 1.8 / 32

function uvRect(pxX: number, pxY: number, pxW: number, pxH: number) {
  const eps = 0.015
  return {
    uL: (pxX + eps) / 64,
    uR: (pxX + pxW - eps) / 64,
    vT: 1 - (pxY + eps) / 64,
    vB: 1 - (pxY + pxH - eps) / 64,
  }
}

/**
 * Builds a cuboid mapped to the standard 64x64 skin UV layout at `(u0, v0)`
 * for pixel dimensions `(pw, ph, pd)` plus optional outer-layer inflation (in skin pixels).
 * Local orientation: Front = `-Z`, Back = `+Z`, Character Right = `+X`, Character Left = `-X`.
 */
export function createSkinCuboidGeometry(
  pw: number,
  ph: number,
  pd: number,
  u0: number,
  v0: number,
  inflatePx = 0,
): THREE.BufferGeometry {
  const hx = (pw * 0.5 + inflatePx) * SKIN_PX
  const hy = (ph * 0.5 + inflatePx) * SKIN_PX
  const hz = (pd * 0.5 + inflatePx) * SKIN_PX

  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  let vertOffset = 0

  const addQuad = (
    pts: readonly [
      [number, number, number],
      [number, number, number],
      [number, number, number],
      [number, number, number],
    ],
    rect: { uL: number; uR: number; vT: number; vB: number },
    shade: number,
  ) => {
    const quadUvs: readonly [[number, number], [number, number], [number, number], [number, number]] = [
      [rect.uL, rect.vB],
      [rect.uR, rect.vB],
      [rect.uR, rect.vT],
      [rect.uL, rect.vT],
    ]
    for (let i = 0; i < 4; i++) {
      positions.push(pts[i][0], pts[i][1], pts[i][2])
      uvs.push(quadUvs[i][0], quadUvs[i][1])
      colors.push(shade, shade, shade)
    }
    indices.push(
      vertOffset,
      vertOffset + 1,
      vertOffset + 2,
      vertOffset,
      vertOffset + 2,
      vertOffset + 3,
    )
    vertOffset += 4
  }

  // Front (-Z)
  addQuad(
    [
      [hx, -hy, -hz],
      [-hx, -hy, -hz],
      [-hx, hy, -hz],
      [hx, hy, -hz],
    ],
    uvRect(u0 + pd, v0 + pd, pw, ph),
    0.9,
  )

  // Back (+Z)
  addQuad(
    [
      [-hx, -hy, hz],
      [hx, -hy, hz],
      [hx, hy, hz],
      [-hx, hy, hz],
    ],
    uvRect(u0 + 2 * pd + pw, v0 + pd, pw, ph),
    0.84,
  )

  // Character Right (+X)
  addQuad(
    [
      [hx, -hy, hz],
      [hx, -hy, -hz],
      [hx, hy, -hz],
      [hx, hy, hz],
    ],
    uvRect(u0, v0 + pd, pd, ph),
    0.74,
  )

  // Character Left (-X)
  addQuad(
    [
      [-hx, -hy, -hz],
      [-hx, -hy, hz],
      [-hx, hy, hz],
      [-hx, hy, -hz],
    ],
    uvRect(u0 + pd + pw, v0 + pd, pd, ph),
    0.74,
  )

  // Top (+Y)
  addQuad(
    [
      [hx, hy, -hz],
      [-hx, hy, -hz],
      [-hx, hy, hz],
      [hx, hy, hz],
    ],
    uvRect(u0 + pd, v0, pw, pd),
    1.0,
  )

  // Bottom (-Y)
  addQuad(
    [
      [hx, -hy, hz],
      [-hx, -hy, hz],
      [-hx, -hy, -hz],
      [hx, -hy, -hz],
    ],
    uvRect(u0 + pd + pw, v0, pw, pd),
    0.58,
  )

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}

/** Paints the procedural fallback 64x64 UWaterloo gold-and-black hoodie skin onto a canvas. */
function paintDefaultSkinCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, 64, 64)

  const px = (x: number, y: number, col: string) => {
    ctx.fillStyle = col
    ctx.fillRect(x, y, 1, 1)
  }
  const rect = (x: number, y: number, w: number, h: number, col: string) => {
    ctx.fillStyle = col
    ctx.fillRect(x, y, w, h)
  }
  const checker = (x0: number, y0: number, w: number, h: number, cols: readonly string[]) => {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) {
        px(x, y, cols[(x * 3 + y * 5) % cols.length])
      }
    }
  }

  // Head (8x8x8 at 0,0) + Hat/Visor Overlay (32,0)
  checker(8, 0, 8, 8, ['#101320', '#171c2e', '#0b0d17'])
  rect(16, 0, 8, 8, '#d8a886')
  rect(0, 8, 32, 8, '#ecc09c')
  checker(24, 8, 8, 8, ['#101320', '#171c2e', '#0b0d17'])
  checker(0, 8, 8, 3, ['#101320', '#171c2e'])
  checker(0, 11, 4, 3, ['#101320', '#171c2e'])
  checker(16, 8, 8, 3, ['#101320', '#171c2e'])
  checker(20, 11, 4, 3, ['#101320', '#171c2e'])

  rect(8, 8, 8, 8, '#f0c4a0')
  checker(8, 8, 8, 2, ['#101320', '#192036'])
  px(8, 10, '#101320')
  px(15, 10, '#101320')
  px(9, 11, '#181d2c')
  px(10, 11, '#181d2c')
  px(13, 11, '#181d2c')
  px(14, 11, '#181d2c')
  px(9, 12, '#d8f6ff')
  px(10, 12, '#0d1324')
  px(13, 12, '#0d1324')
  px(14, 12, '#d8f6ff')
  px(11, 14, '#cf9b76')
  px(12, 14, '#cf9b76')

  checker(40, 0, 8, 8, ['#171c2e', '#101320'])
  rect(40, 8, 4, 1, '#101320')
  rect(45, 8, 3, 1, '#171c2e')
  px(38, 12, '#00e5ff')
  px(39, 12, '#00e5ff')
  px(48, 12, '#00e5ff')
  px(49, 12, '#00e5ff')
  checker(56, 8, 8, 3, ['#101320', '#171c2e'])

  // Torso (16,16) + Cyber-Jacket Overlay (16,32)
  rect(20, 16, 8, 4, '#0b0f1d')
  rect(22, 17, 4, 2, '#d8a886')
  rect(28, 16, 8, 4, '#070912')
  checker(16, 20, 24, 12, ['#0b0f1d', '#101628', '#080b16'])
  rect(20, 20, 2, 11, '#00e5ff')
  rect(26, 20, 2, 11, '#00e5ff')
  rect(22, 20, 4, 11, '#141a2e')
  rect(22, 23, 4, 1, '#ff2bd6')
  rect(16, 31, 24, 1, '#1b2a44')
  rect(34, 21, 4, 1, '#00e5ff')
  rect(35, 22, 2, 6, '#00e5ff')
  rect(34, 24, 4, 1, '#ff2bd6')

  rect(20, 36, 2, 3, '#00e5ff')
  rect(26, 36, 2, 3, '#00e5ff')
  rect(33, 36, 6, 2, '#ff2bd6')
  rect(20, 46, 8, 1, '#00e5ff')

  // Arms: Dark Jacket + Cyan/Magenta Neon Cuffs
  const paintArm = (u0: number, v0: number, su0: number, sv0: number) => {
    rect(u0 + 4, v0, 4, 4, '#0b0f1d')
    rect(u0 + 8, v0, 4, 4, '#dfb08c')
    checker(u0, v0 + 4, 16, 9, ['#0b0f1d', '#11172a', '#080b16'])
    rect(u0, v0 + 7, 16, 1, '#ff2bd6')
    rect(u0, v0 + 11, 16, 2, '#00e5ff')
    checker(u0, v0 + 13, 16, 3, ['#f0c4a0', '#e4b590', '#d9a782'])
    rect(su0, sv0 + 7, 16, 1, '#ff2bd6')
    rect(su0, sv0 + 11, 16, 2, '#00e5ff')
  }
  paintArm(40, 16, 40, 32)
  paintArm(32, 48, 48, 48)

  // Legs: Dark Techwear Trousers + Cyan-Sole Sneakers
  const paintLeg = (u0: number, v0: number, pu0: number, pv0: number) => {
    rect(u0 + 4, v0, 4, 4, '#090c18')
    rect(u0 + 8, v0, 4, 4, '#05060d')
    checker(u0, v0 + 4, 16, 9, ['#0e1324', '#141b30', '#0a0e1b'])
    rect(u0, v0 + 13, 16, 1, '#1b2a44')
    px(u0 + 5, v0 + 13, '#00e5ff')
    px(u0 + 6, v0 + 13, '#00e5ff')
    rect(u0, v0 + 14, 16, 1, '#0d1220')
    rect(u0, v0 + 15, 16, 1, '#00e5ff')
    rect(pu0, pv0 + 12, 16, 1, '#ff2bd6')
  }
  paintLeg(0, 16, 0, 32)
  paintLeg(16, 48, 0, 48)

  return canvas
}

export interface PlayerModelResources {
  skinTexture: THREE.CanvasTexture
  innerMat: THREE.MeshBasicMaterial
  outerMat: THREE.MeshBasicMaterial
  fpInnerMat: THREE.MeshBasicMaterial
  fpOuterMat: THREE.MeshBasicMaterial
  geos: {
    head: THREE.BufferGeometry
    hat: THREE.BufferGeometry
    torso: THREE.BufferGeometry
    jacket: THREE.BufferGeometry
    rightArm: THREE.BufferGeometry
    rightSleeve: THREE.BufferGeometry
    leftArm: THREE.BufferGeometry
    leftSleeve: THREE.BufferGeometry
    rightLeg: THREE.BufferGeometry
    rightPants: THREE.BufferGeometry
    leftLeg: THREE.BufferGeometry
    leftPants: THREE.BufferGeometry
  }
  dispose: () => void
}

/**
 * Loads `/skins/player.png` via `THREE.TextureLoader` (NearestFilter, no mipmaps) over an
 * immediate procedural fallback canvas, and builds all 12 inner + outer 64x64 UV humanoid meshes.
 */
export function createPlayerModelResources(): PlayerModelResources {
  let disposed = false
  const fallbackCanvas = paintDefaultSkinCanvas()
  const skinTexture = new THREE.CanvasTexture(fallbackCanvas)
  skinTexture.magFilter = THREE.NearestFilter
  skinTexture.minFilter = THREE.NearestFilter
  skinTexture.generateMipmaps = false
  skinTexture.colorSpace = THREE.SRGBColorSpace
  skinTexture.needsUpdate = true

  if (typeof window !== 'undefined') {
    const loader = new THREE.TextureLoader()
    loader.load(
      '/skins/player.png',
      (loaded) => {
        if (!disposed && loaded.image) {
          const ctx = fallbackCanvas.getContext('2d')
          if (ctx) {
            ctx.imageSmoothingEnabled = false
            ctx.clearRect(0, 0, 64, 64)
            ctx.drawImage(loaded.image as CanvasImageSource, 0, 0, 64, 64)
            skinTexture.needsUpdate = true
          }
        }
        loaded.dispose()
      },
      undefined,
      () => {
        /* keep procedural fallback skin */
      },
    )
  }

  const innerMat = new THREE.MeshBasicMaterial({
    map: skinTexture,
    vertexColors: true,
  })
  const outerMat = new THREE.MeshBasicMaterial({
    map: skinTexture,
    vertexColors: true,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  })
  const fpInnerMat = new THREE.MeshBasicMaterial({
    map: skinTexture,
    vertexColors: true,
    depthTest: false,
  })
  const fpOuterMat = new THREE.MeshBasicMaterial({
    map: skinTexture,
    vertexColors: true,
    alphaTest: 0.5,
    depthTest: false,
  })

  const geos = {
    head: createSkinCuboidGeometry(8, 8, 8, 0, 0, 0),
    hat: createSkinCuboidGeometry(8, 8, 8, 32, 0, 0.45),
    torso: createSkinCuboidGeometry(8, 12, 4, 16, 16, 0),
    jacket: createSkinCuboidGeometry(8, 12, 4, 16, 32, 0.28),
    rightArm: createSkinCuboidGeometry(4, 12, 4, 40, 16, 0),
    rightSleeve: createSkinCuboidGeometry(4, 12, 4, 40, 32, 0.26),
    leftArm: createSkinCuboidGeometry(4, 12, 4, 32, 48, 0),
    leftSleeve: createSkinCuboidGeometry(4, 12, 4, 48, 48, 0.26),
    rightLeg: createSkinCuboidGeometry(4, 12, 4, 0, 16, 0),
    rightPants: createSkinCuboidGeometry(4, 12, 4, 0, 32, 0.26),
    leftLeg: createSkinCuboidGeometry(4, 12, 4, 16, 48, 0),
    leftPants: createSkinCuboidGeometry(4, 12, 4, 0, 48, 0.26),
  }

  const dispose = () => {
    disposed = true
    skinTexture.dispose()
    innerMat.dispose()
    outerMat.dispose()
    fpInnerMat.dispose()
    fpOuterMat.dispose()
    Object.values(geos).forEach((g) => g.dispose())
  }

  return { skinTexture, innerMat, outerMat, fpInnerMat, fpOuterMat, geos, dispose }
}

/** Shortest signed angle in `[-PI, +PI]`. */
export function wrapAnglePi(rad: number): number {
  let a = (rad + Math.PI) % (Math.PI * 2)
  if (a < 0) a += Math.PI * 2
  return a - Math.PI
}
