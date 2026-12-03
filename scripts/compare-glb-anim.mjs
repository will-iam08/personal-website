#!/usr/bin/env node
/**
 * Compare two versions of a GLB the way the site uses them: three.js GLTFLoader + AnimationMixer, every clip sampled at 0–100 %.
 * Usage: node scripts/compare-glb-anim.mjs <before.glb> <after.glb>
 * Reports: clips present, nodes missing / added, max world-matrix difference of every node present in both (per clip),
 * and the world-space vertex set of each before mesh that became an empty in the after file vs the after meshes that were added
 * (checks a static batch kept every triangle in place). Textures are stripped before parsing (Node has no image decoder).
 * Exit 1 if a clip or node is missing or any shared node moves by more than 1e-5.
 */
import fs from 'node:fs'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

function stripTextures(buf) {
  const jsonLen = buf.readUInt32LE(12)
  const j = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  delete j.textures; delete j.images; delete j.samplers
  for (const m of j.materials ?? []) {
    const p = m.pbrMetallicRoughness ?? {}
    delete p.baseColorTexture; delete p.metallicRoughnessTexture
    delete m.normalTexture; delete m.occlusionTexture; delete m.emissiveTexture
  }
  let js = Buffer.from(JSON.stringify(j), 'utf8')
  const pad = (4 - (js.length % 4)) % 4
  js = Buffer.concat([js, Buffer.alloc(pad, 0x20)])
  const rest = buf.subarray(20 + jsonLen)
  const head = Buffer.alloc(20)
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + rest.length, 8)
  head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16)
  const out = Buffer.concat([head, js, rest])
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)
}
const load = (f) => new Promise((res, rej) => new GLTFLoader().parse(stripTextures(fs.readFileSync(f)), '', res, rej))
const [A, B] = await Promise.all([load(process.argv[2]), load(process.argv[3])])
const named = (root) => { const m = new Map(); root.traverse((o) => { if (o.name && !m.has(o.name)) m.set(o.name, o) }); return m }
const nA = named(A.scene), nB = named(B.scene)
const missing = [...nA.keys()].filter((k) => !nB.has(k)), added = [...nB.keys()].filter((k) => !nA.has(k))
const clipsA = A.animations.map((c) => c.name), clipsB = B.animations.map((c) => c.name)
const missingClips = clipsA.filter((c) => !clipsB.includes(c))
console.log('clips', clipsA.length, '→', clipsB.length, missingClips.length ? `MISSING ${missingClips}` : '(all present)')
console.log('nodes', nA.size, '→', nB.size, 'missing', missing, 'added', added)
const typeChanged = [...nA.keys()].filter((k) => nB.has(k) && nA.get(k).isMesh !== nB.get(k).isMesh)
console.log('mesh → empty (or back):', typeChanged)

let worst = 0
const mxA = new THREE.AnimationMixer(A.scene), mxB = new THREE.AnimationMixer(B.scene)
const diff = () => {
  A.scene.updateMatrixWorld(true); B.scene.updateMatrixWorld(true)
  let d = 0, who = ''
  for (const [k, o] of nA) {
    const p = nB.get(k); if (!p) continue
    const ea = o.matrixWorld.elements, eb = p.matrixWorld.elements
    for (let i = 0; i < 16; i++) { const x = Math.abs(ea[i] - eb[i]); if (x > d) { d = x; who = k } }
  }
  return [d, who]
}
console.log('rest pose', diff())
for (const name of clipsA) {
  const ca = A.animations.find((c) => c.name === name), cb = B.animations.find((c) => c.name === name)
  if (!cb) continue
  mxA.stopAllAction(); mxB.stopAllAction()
  const a = mxA.clipAction(ca), b = mxB.clipAction(cb)
  a.reset().play(); b.reset().play(); a.paused = b.paused = true
  let cw = 0, cwho = ''
  for (const f of [0, 0.25, 0.5, 0.75, 1]) {
    a.time = b.time = f * ca.duration
    mxA.update(0); mxB.update(0)
    const [d, who] = diff(); if (d > cw) { cw = d; cwho = who }
  }
  worst = Math.max(worst, cw)
  console.log(`clip ${name.padEnd(12)} dur ${ca.duration.toFixed(2)}→${cb.duration.toFixed(2)} tracks ${ca.tracks.length}→${cb.tracks.length} max world-matrix diff ${cw.toExponential(2)} ${cwho}`)
}
mxA.stopAllAction(); mxB.stopAllAction(); A.scene.updateMatrixWorld(true); B.scene.updateMatrixWorld(true)

// world-space triangles of the meshes that became empties vs the added meshes
const tris = (objs) => {
  const s = []
  for (const o of objs) o.traverse((m) => {
    if (!m.isMesh) return
    const g = m.geometry, p = g.attributes.position, idx = g.index, v = new THREE.Vector3()
    const n = idx ? idx.count : p.count
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld); s.push(v.toArray().map((x) => x.toFixed(4)).join(',')) }
  })
  return s
}
if (typeChanged.length) {
  const before = tris(typeChanged.map((k) => nA.get(k))).sort()
  const after = tris(added.filter((k) => k.startsWith('StaticBatch')).map((k) => nB.get(k))).sort()
  const same = before.length === after.length && before.every((x, i) => x === after[i])
  console.log(`batched vertices (world, 1e-4 m): before ${before.length}, after ${after.length}, identical multiset: ${same}`)
  if (!same) worst = Math.max(worst, 1)
}
console.log('WORST', worst.toExponential(2))
process.exit(missingClips.length || missing.length || worst > 1e-5 ? 1 : 0)
