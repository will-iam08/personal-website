import * as THREE from 'three'

/**
 * Realistic texture sampling: trilinear filtering with mipmaps and anisotropy (no point-sampled pixel look).
 * `setMaxAnisotropy` is called once from the Canvas `onCreated`; it also becomes the default for textures
 * created afterwards (glTF textures included).
 */
let maxAniso = 8

export function setMaxAnisotropy(gl: THREE.WebGLRenderer): void {
  maxAniso = Math.max(1, Math.min(8, gl.capabilities.getMaxAnisotropy()))
  THREE.Texture.DEFAULT_ANISOTROPY = maxAniso
}

export function smoothTexture<T extends THREE.Texture>(t: T): T {
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = maxAniso
  t.needsUpdate = true
  return t
}
