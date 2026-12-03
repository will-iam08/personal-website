#!/usr/bin/env node
/**
 * Build step: compressed copies of the models for the production build (run by `npm run build` after `vite build`).
 *
 *   public/models/*.glb      (astra's uncompressed exports, never edited)  →  dist/models/<same name>.glb
 *     geometry: Draco (KHR_draco_mesh_compression), node transforms untouched, decoded in workers by DRACOLoader
 *     textures: KTX2 / Basis (KHR_texture_basisu): UASTC + zstd for normal maps, ETC1S for colour and ORM/AO,
 *               sRGB for baseColor/emissive, linear for everything else; tiny textures (instrument screens) stay PNG/JPEG
 *   public/models/sky_galaxy.jpg  →  dist/models/sky_galaxy.ktx2 (the jpg stays for the dev server and as a fallback)
 *   three's Draco + Basis decoders  →  dist/decoders/{draco,basis}/ (self-hosted, same three version as the bundle)
 *
 * Every output is checked against its source before it is written: node names + hierarchy + TRS (exact), extras, mesh /
 * material / skin names, animation clips (name, channels, target node, path, key counts) and per-primitive bounds. A
 * mismatch fails the build, so the CONTRACT.md names (anchors, COL_*, Screen_*, clips) always survive.
 *
 * Cache: node_modules/.cache/compress-models/<sha256(source + settings + tool versions)>; unchanged files are copied from it,
 * so a rebuild without model changes takes well under a second per file. Encoding is deterministic.
 *
 * Usage: node scripts/compress-models.mjs [--out dist] [--no-cache] [--only name.glb] [--report file.json]
 *        MODELS_RAW=1 skips the step (dist keeps the uncompressed copies vite made).
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions'
import { draco } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import sharp from 'sharp'
import { encodeToKTX2 } from 'ktx2-encoder'

const ROOT = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const arg = (k, d) => {
  const i = args.indexOf(k)
  return i >= 0 ? args[i + 1] : d
}
const OUT = path.resolve(ROOT, arg('--out', 'dist'))
const ONLY = arg('--only', null)
const NO_CACHE = args.includes('--no-cache')
const REPORT = arg('--report', null)
const SRC = path.join(ROOT, 'public', 'models')
const CACHE = path.join(ROOT, 'node_modules', '.cache', 'compress-models')

if (process.env.MODELS_RAW === '1') {
  console.log('[compress-models] MODELS_RAW=1: skipped, dist keeps the uncompressed models')
  process.exit(0)
}
if (!fs.existsSync(path.join(OUT, 'index.html'))) {
  console.error(`[compress-models] ${OUT} has no index.html: run vite build first`)
  process.exit(1)
}

/* ───────────────────────── settings (bump SETTINGS.v to invalidate the cache) ───────────────────────── */
const SETTINGS = {
  v: 4,
  draco: { method: 'edgebreaker', encodeSpeed: 5, decodeSpeed: 5, quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8, quantizeGeneric: 12, quantizationVolume: 'mesh' },
  /** textures whose larger side is below this stay as they are (instrument screens, tiny decals) */
  minKtxSize: 256,
  /** textures kept uncompressed by name (regex), with the reason; see the report */
  keep: [],
  /**
   * Normal maps stay JPEG: UASTC (the only Basis mode that keeps normals clean) measured 5–10× the JPEG bytes here
   * (pilot_leather_nrm 205 KB → 1.0–1.3 MB even with RDO), and ETC1S blocks up tangent-space normals.
   */
  keepNormals: true,
  /** a texture whose KTX2 is more than this × its JPEG/PNG bytes stays as it is (wire bytes matter more than VRAM here) */
  maxGrowth: 1.5,
  etc1s: { isUASTC: false, qualityLevel: 180, compressionLevel: 2, generateMipmap: true },
  uastc: { isUASTC: true, uastcLDRQualityLevel: 2, enableRDO: true, rdoQualityLevel: 1.0, needSupercompression: true, generateMipmap: true },
  /** standalone images next to the models: name → encoder options (sRGB); the sky needs the top ETC1S quality for its stars */
  images: { 'sky_galaxy.jpg': { isUASTC: false, qualityLevel: 255, compressionLevel: 2, generateMipmap: true, isYFlip: true } },
}
const VERSIONS = ['@gltf-transform/core', 'ktx2-encoder', 'draco3dgltf', 'sharp'].map((p) => `${p}@${JSON.parse(fs.readFileSync(path.join(ROOT, 'node_modules', p, 'package.json'), 'utf8')).version}`).join(',')
const SCRIPT_HASH = sha(fs.readFileSync(import.meta.filename))

function sha(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex')
}

const SRGB_SLOTS = new Set(['baseColorTexture', 'emissiveTexture', 'sheenColorTexture', 'specularColorTexture', 'diffuseTexture'])

async function decodeRGBA(buffer) {
  const { data, info } = await sharp(Buffer.from(buffer)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { width: info.width, height: info.height, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) }
}

async function encodeKtx2(image, mode, srgb, normal) {
  const base = typeof mode === 'object' ? mode : mode === 'uastc' ? SETTINGS.uastc : SETTINGS.etc1s
  // the Basis WASM prints its progress to stdout; keep the build log readable
  const write = process.stdout.write
  process.stdout.write = () => true
  const out = await encodeToKTX2(image, {
    ...base,
    isNormalMap: !!normal,
    isPerceptual: srgb,
    isSetKTX2SRGBTransferFunc: srgb,
    isKTX2File: true,
    imageDecoder: decodeRGBA,
  }).finally(() => (process.stdout.write = write))
  return new Uint8Array(out)
}

/** slots a texture is used in (material texture-info edge names) */
function slotsOf(doc, tex) {
  const root = doc.getRoot()
  return [...new Set(tex.getGraph().listParentEdges(tex).filter((e) => e.getParent() !== root).map((e) => e.getName()))]
}

/* ───────────────────────── structural fingerprint used for the before/after check ───────────────────────── */
function fingerprint(doc) {
  const root = doc.getRoot()
  const r6 = (a) => a.map((v) => Math.round(v * 1e6) / 1e6)
  const nodes = root.listNodes().map((n) => ({
    name: n.getName(),
    parent: n.getParentNode()?.getName() ?? null,
    children: n.listChildren().map((c) => c.getName()),
    t: n.getTranslation(),
    r: n.getRotation(),
    s: n.getScale(),
    extras: n.getExtras(),
    mesh: n.getMesh()?.getName() ?? null,
    skin: n.getSkin()?.getName() ?? null,
    camera: n.getCamera()?.getName() ?? null,
    weights: n.getWeights(),
  }))
  const meshes = root.listMeshes().map((m) => ({
    name: m.getName(),
    extras: m.getExtras(),
    prims: m.listPrimitives().map((p) => {
      const pos = p.getAttribute('POSITION')
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
      if (pos) {
        const idx = p.getIndices()
        const n = idx ? idx.getCount() : pos.getCount()
        const v = []
        for (let i = 0; i < n; i++) {
          pos.getElement(idx ? idx.getScalar(i) : i, v)
          for (let k = 0; k < 3; k++) {
            if (v[k] < min[k]) min[k] = v[k]
            if (v[k] > max[k]) max[k] = v[k]
          }
        }
      }
      return {
        material: p.getMaterial()?.getName() ?? null,
        mode: p.getMode(),
        attrs: p.listSemantics().sort(),
        targets: p.listTargets().length,
        min: r6(min),
        max: r6(max),
      }
    }),
  }))
  const materials = root.listMaterials().map((m) => ({ name: m.getName(), alpha: m.getAlphaMode(), extras: m.getExtras(), ds: m.getDoubleSided() }))
  const anims = root.listAnimations().map((a) => ({
    name: a.getName(),
    channels: a.listChannels().map((c) => ({
      node: c.getTargetNode()?.getName() ?? null,
      path: c.getTargetPath(),
      keys: c.getSampler()?.getInput()?.getCount() ?? 0,
      interp: c.getSampler()?.getInterpolation(),
    })),
  }))
  const skins = root.listSkins().map((s) => ({ name: s.getName(), joints: s.listJoints().map((j) => j.getName()) }))
  const scenes = root.listScenes().map((s) => ({ name: s.getName(), extras: s.getExtras(), children: s.listChildren().map((c) => c.getName()) }))
  return { nodes, meshes, materials, anims, skins, scenes, extras: root.getExtras() }
}

/** deep equality; numbers may differ by 1e-5 relative (the writer rounds near-identity TRS, e.g. a 0.99999994 bone scale to 1) */
function eq(x, y) {
  if (typeof x === 'number' && typeof y === 'number') return Math.abs(x - y) <= 1e-5 * Math.max(1, Math.abs(x))
  if (Array.isArray(x) || Array.isArray(y)) return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => eq(v, y[i]))
  if (x && y && typeof x === 'object' && typeof y === 'object') {
    const kx = Object.keys(x).sort(), ky = Object.keys(y).sort()
    return eq(kx, ky) && kx.every((k) => eq(x[k], y[k]))
  }
  return x === y
}

/** Positions are quantized by Draco (14 bits over each mesh's box), so bounds may move by a fraction of a millimetre. */
function compareFingerprints(a, b, label) {
  const errs = []
  const { meshes: ma, ...ra } = a
  const { meshes: mb, ...rb } = b
  for (const k of Object.keys(ra))
    if (!eq(ra[k], rb[k])) {
      const i = Array.isArray(ra[k]) ? ra[k].findIndex((x, j) => !eq(x, rb[k][j])) : -1
      errs.push(`${k} differ${i >= 0 ? `: ${JSON.stringify(ra[k][i])} → ${JSON.stringify(rb[k][i])}` : ''}`)
    }
  if (ma.length !== mb.length) errs.push(`mesh count ${ma.length} → ${mb.length}`)
  else
    ma.forEach((m, i) => {
      const n = mb[i]
      if (m.name !== n.name || !eq(m.extras, n.extras) || m.prims.length !== n.prims.length) return errs.push(`mesh ${m.name} differs`)
      m.prims.forEach((p, j) => {
        const q = n.prims[j]
        if (p.material !== q.material || p.mode !== q.mode || !eq(p.attrs, q.attrs) || p.targets !== q.targets) errs.push(`mesh ${m.name} prim ${j} differs`)
        const ext = Math.max(...p.max.map((v, k) => v - p.min[k]), 1e-6)
        const tol = Math.max(ext / (1 << SETTINGS.draco.quantizePosition) * 2, 1e-5)
        for (let k = 0; k < p.min.length; k++)
          if (Math.abs(p.min[k] - q.min[k]) > tol || Math.abs(p.max[k] - q.max[k]) > tol) {
            errs.push(`mesh ${m.name} prim ${j} bounds moved (${p.min}…${p.max} → ${q.min}…${q.max})`)
            break
          }
      })
    })
  if (errs.length) throw new Error(`${label}: compressed copy does not match the source:\n  ${errs.slice(0, 12).join('\n  ')}`)
  return {
    nodes: a.nodes.length,
    clips: a.anims.map((x) => x.name),
  }
}

/* ───────────────────────── main ───────────────────────── */
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  })

fs.mkdirSync(CACHE, { recursive: true })
fs.mkdirSync(path.join(OUT, 'models'), { recursive: true })

async function compressGlb(file) {
  const src = fs.readFileSync(path.join(SRC, file))
  const key = sha(Buffer.concat([src, Buffer.from(JSON.stringify(SETTINGS) + VERSIONS + SCRIPT_HASH)]))
  const cached = path.join(CACHE, `${key}.glb`)
  const cachedMeta = path.join(CACHE, `${key}.json`)
  if (!NO_CACHE && fs.existsSync(cached) && fs.existsSync(cachedMeta)) {
    fs.copyFileSync(cached, path.join(OUT, 'models', file))
    return { ...JSON.parse(fs.readFileSync(cachedMeta, 'utf8')), cached: true }
  }
  const t0 = performance.now()
  const doc = await io.readBinary(new Uint8Array(src))
  const before = fingerprint(doc)
  const textures = []
  let anyKtx = false
  for (const tex of doc.getRoot().listTextures()) {
    const name = tex.getName() || tex.getURI() || '(unnamed)'
    const slots = slotsOf(doc, tex)
    const size = tex.getSize() ?? [0, 0]
    const row = { name, slots, size, mime: tex.getMimeType(), bytesIn: tex.getImage()?.byteLength ?? 0 }
    textures.push(row)
    const keep = SETTINGS.keep.find((k) => new RegExp(k.re).test(name))
    if (keep) Object.assign(row, { kept: keep.why })
    else if (Math.max(...size) < SETTINGS.minKtxSize) Object.assign(row, { kept: `small (${size.join('x')})` })
    else if (!['image/jpeg', 'image/png', 'image/webp'].includes(row.mime)) Object.assign(row, { kept: `mime ${row.mime}` })
    if (row.kept) {
      row.bytesOut = row.bytesIn
      continue
    }
    const normal = slots.includes('normalTexture')
    if (normal && SETTINGS.keepNormals) {
      Object.assign(row, { kept: 'normal map (UASTC 5–10× bigger, ETC1S blocks)', bytesOut: row.bytesIn })
      continue
    }
    const srgb = slots.some((s) => SRGB_SLOTS.has(s))
    if (srgb && slots.some((s) => !SRGB_SLOTS.has(s))) throw new Error(`${file}: texture ${name} is used as both colour and data (${slots})`)
    const mode = normal ? 'uastc' : 'etc1s'
    const ktx = await encodeKtx2(tex.getImage(), mode, srgb, normal)
    if (ktx.byteLength > row.bytesIn * SETTINGS.maxGrowth) {
      Object.assign(row, { kept: `KTX2 would grow it ${(ktx.byteLength / row.bytesIn).toFixed(1)}× (${(ktx.byteLength / 1024).toFixed(0)} KB)`, bytesOut: row.bytesIn })
      continue
    }
    tex.setImage(ktx).setMimeType('image/ktx2')
    if (tex.getURI()) tex.setURI(tex.getURI().replace(/\.(jpe?g|png|webp)$/i, '.ktx2'))
    Object.assign(row, { mode, srgb, bytesOut: ktx.byteLength })
    anyKtx = true
  }
  if (anyKtx) doc.createExtension(KHRTextureBasisu).setRequired(true)
  await doc.transform(draco(SETTINGS.draco))
  const out = await io.writeBinary(doc)
  // verify on a fresh parse of the written bytes (what the browser will see)
  const check = compareFingerprints(before, fingerprint(await io.readBinary(out)), file)
  const meta = { file, bytesIn: src.length, bytesOut: out.byteLength, textures, ...check, ms: Math.round(performance.now() - t0) }
  fs.writeFileSync(cached, out)
  fs.writeFileSync(cachedMeta, JSON.stringify(meta))
  fs.writeFileSync(path.join(OUT, 'models', file), out)
  return { ...meta, cached: false }
}

async function compressImage(file, mode) {
  const src = fs.readFileSync(path.join(SRC, file))
  const outName = file.replace(/\.(jpe?g|png|webp)$/i, '.ktx2')
  const key = sha(Buffer.concat([src, Buffer.from(JSON.stringify(SETTINGS) + VERSIONS + SCRIPT_HASH + 'img')]))
  const cached = path.join(CACHE, `${key}.ktx2`)
  let cachedHit = !NO_CACHE && fs.existsSync(cached)
  const t0 = performance.now()
  if (!cachedHit) fs.writeFileSync(cached, await encodeKtx2(src, mode, true, false))
  fs.copyFileSync(cached, path.join(OUT, 'models', outName))
  return { file: outName, bytesIn: src.length, bytesOut: fs.statSync(cached).size, mode: `etc1s q${mode.qualityLevel}`, cached: cachedHit, ms: Math.round(performance.now() - t0) }
}

function copyDecoders() {
  const libs = path.join(path.join(ROOT, 'node_modules', 'three'), 'examples', 'jsm', 'libs')
  const sets = {
    draco: [path.join(libs, 'draco', 'gltf'), ['draco_wasm_wrapper.js', 'draco_decoder.wasm']],
    basis: [path.join(libs, 'basis'), ['basis_transcoder.js', 'basis_transcoder.wasm']],
  }
  let bytes = 0
  for (const [dir, [from, files]] of Object.entries(sets)) {
    fs.mkdirSync(path.join(OUT, 'decoders', dir), { recursive: true })
    for (const f of files) {
      fs.copyFileSync(path.join(from, f), path.join(OUT, 'decoders', dir, f))
      bytes += fs.statSync(path.join(from, f)).size
    }
  }
  return bytes
}

const t0 = performance.now()
const glbs = fs.readdirSync(SRC).filter((f) => f.endsWith('.glb') && (!ONLY || f === ONLY)).sort()
const results = []
for (const f of glbs) {
  const r = await compressGlb(f)
  results.push(r)
  const tx = r.textures.filter((t) => !t.kept).length
  console.log(
    `[compress-models] ${f.padEnd(26)} ${(r.bytesIn / 1024).toFixed(0).padStart(6)} KB → ${(r.bytesOut / 1024).toFixed(0).padStart(6)} KB` +
      `  ${tx ? `${tx} tex → KTX2` : '          '}  ${r.nodes} nodes, clips [${r.clips.join(' ')}]${r.cached ? '  (cache)' : `  ${r.ms} ms`}`,
  )
}
const images = []
if (!ONLY)
  for (const [f, opts] of Object.entries(SETTINGS.images)) {
    if (!fs.existsSync(path.join(SRC, f))) continue
    const r = await compressImage(f, opts)
    images.push(r)
    console.log(`[compress-models] ${r.file.padEnd(26)} ${(r.bytesIn / 1024).toFixed(0).padStart(6)} KB → ${(r.bytesOut / 1024).toFixed(0).padStart(6)} KB  ETC1S q${opts.qualityLevel}${r.cached ? '  (cache)' : `  ${r.ms} ms`}`)
  }
const decoderBytes = copyDecoders()
const tin = results.reduce((s, r) => s + r.bytesIn, 0)
const tout = results.reduce((s, r) => s + r.bytesOut, 0)
console.log(
  `[compress-models] ${results.length} glb: ${(tin / 1048576).toFixed(2)} MB → ${(tout / 1048576).toFixed(2)} MB; decoders ${(decoderBytes / 1024).toFixed(0)} KB; ${((performance.now() - t0) / 1000).toFixed(1)} s`,
)
if (REPORT) fs.writeFileSync(path.resolve(ROOT, REPORT), JSON.stringify({ settings: SETTINGS, results, images, decoderBytes }, null, 2))
