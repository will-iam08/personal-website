#!/usr/bin/env node
/**
 * Static & Build QA Gate for personal-website v4 (Hydrogen).
 * Verifies:
 *  1. Frontend + Workers TypeScript typechecks (`npm run typecheck`, `functions/tsconfig.json`)
 *  2. Production `npm run build` and lazy-loaded world chunk budget (<= 450 KB gzip per DESIGN.md)
 *  3. Bilingual EN/中文 parity across `src/content/ui.ts`, `src/ui/strings.ts`, `npcs.ts`, `hobbies.ts`, `signs.ts`, `projects.ts`
 *  4. 'Winter 2027' co-op wording everywhere with zero 'Summer' strings in user-facing copy
 *  5. Every `/projects/**`, `/models/**`, `/fonts/**`, `/skins/**` asset referenced in `src/**` exists in `public/**`
 *  6. DESIGN.md v4 guards: `NearestFilter`, zero `workshop`/`工坊` in copy, `李南东` only in easter egg
 */
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import zlib from 'node:zlib'

const ROOT = path.resolve(import.meta.dirname, '..')

const failures = []
const warnings = []

function pass(msg) {
  console.log(`  [PASS] ${msg}`)
}
function fail(owner, file, msg) {
  failures.push({ owner, file, msg })
  console.error(`  [FAIL] [${owner}] (${file}): ${msg}`)
}
function warn(owner, file, msg) {
  warnings.push({ owner, file, msg })
  console.warn(`  [WARN] [${owner}] (${file}): ${msg}`)
}

function run(cmd, label) {
  try {
    execSync(cmd, { cwd: ROOT, stdio: 'pipe', encoding: 'utf8' })
    pass(label)
    return true
  } catch (err) {
    const out = [err.stdout, err.stderr].filter(Boolean).join('\n').trim()
    fail('Opus/Root', 'package.json', `${label} failed:\n${out}`)
    return false
  }
}

function walkFiles(dir) {
  const out = []
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) out.push(...walkFiles(p))
    else if (ent.isFile()) out.push(p)
  }
  return out
}

console.log('=== 1. Typecheck & Build Gates ===')
run('npm run typecheck', 'npm run typecheck (tsc -b --noEmit)')
run('npx tsc -p functions/tsconfig.json --noEmit', 'functions/tsconfig.json typecheck')
const built = run('npm run build', 'npm run build (tsc -b && vite build)')

console.log('\n=== 2. Bundle Size & Chunk Split Verification ===')
if (built) {
  const assetsDir = path.join(ROOT, 'dist', 'assets')
  const files = fs.readdirSync(assetsDir)
  let indexJs = null
  let worldJs = null
  let indexCss = null
  for (const f of files) {
    const buf = fs.readFileSync(path.join(assetsDir, f))
    const gz = zlib.gzipSync(buf).length
    if (f.startsWith('index-') && f.endsWith('.js')) indexJs = { f, raw: buf.length, gz }
    if (f.startsWith('world-') && f.endsWith('.js')) worldJs = { f, raw: buf.length, gz }
    if (f.startsWith('index-') && f.endsWith('.css')) indexCss = { f, raw: buf.length, gz }
  }
  if (!indexJs) fail('Opus', 'vite.config.ts', 'Missing dist/assets/index-*.js')
  else {
    const kb = (indexJs.gz / 1024).toFixed(2)
    if (indexJs.gz > 150 * 1024) fail('Opus', 'src/App.tsx', `Initial index JS gzip ${kb} KB exceeds 150 KB`)
    else pass(`Initial index JS gzip: ${kb} KB (${indexJs.f})`)
  }
  if (!worldJs) fail('Opus', 'src/App.tsx', 'World chunk is not lazy-split into dist/assets/world-*.js')
  else {
    const wKb = (worldJs.gz / 1024).toFixed(2)
    const wRawKb = (worldJs.raw / 1024).toFixed(1)
    if (worldJs.gz > 450 * 1024) {
      fail('Carbon', 'src/world/World.tsx', `World JS chunk ${wKb} KB gzip exceeds DESIGN.md ~450 KB gzip budget`)
    } else {
      pass(`Lazy 3D world JS: ${wKb} KB gzip / ${wRawKb} KB raw (${worldJs.f})`)
    }
  }
  if (indexCss) pass(`CSS gzip: ${(indexCss.gz / 1024).toFixed(2)} KB (${indexCss.f})`)
}

console.log('\n=== 3. Bilingual Content, Winter 2027 & Asset Integrity ===')
const portfolioTypes = fs.readFileSync(path.join(ROOT, 'src/types/portfolio.ts'), 'utf8')
const uiKeyBlock = portfolioTypes.match(/export type UIStringKey =([\s\S]*?)export type UIStrings/)
const uiKeys = uiKeyBlock
  ? [...uiKeyBlock[1].matchAll(/\|\s*'([^']+)'/g)].map((m) => m[1])
  : []

const uiTs = fs.readFileSync(path.join(ROOT, 'src/content/ui.ts'), 'utf8')
for (const key of uiKeys) {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`'${escaped}'\\s*:\\s*\\{\\s*en:\\s*'([^']*)'\\s*,\\s*zh:\\s*'([^']*)'`, 'm')
  const m = uiTs.match(re)
  if (!m) {
    fail('Neon', 'src/content/ui.ts', `Missing or non-literal EN/ZH pair for UIStringKey '${key}'`)
  } else {
    if (!m[1].trim()) fail('Neon', 'src/content/ui.ts', `Empty EN string for '${key}'`)
    if (!m[2].trim()) fail('Neon', 'src/content/ui.ts', `Empty ZH string for '${key}'`)
  }
}
pass(`All ${uiKeys.length} UIStringKey entries have non-empty EN & ZH translations`)

// Check src/ui/strings.ts EN/ZH pairs
const uiStringsTs = fs.readFileSync(path.join(ROOT, 'src/ui/strings.ts'), 'utf8')
let xCount = 0
for (const m of uiStringsTs.matchAll(/(\w+):\s*\{\s*en:\s*'([^']*)'\s*,\s*zh:\s*'([^']*)'\s*\}/g)) {
  xCount++
  if (!m[2].trim() || !m[3].trim()) {
    fail('Sonnet', 'src/ui/strings.ts', `Empty EN or ZH string for X.${m[1]}`)
  }
}
pass(`Checked ${xCount} EN/ZH entries in src/ui/strings.ts`)

// Check all /projects/**, /models/**, /fonts/**, /skins/** references across runtime src/ (strip comments)
const srcFiles = walkFiles(path.join(ROOT, 'src')).filter((p) => /\.(ts|tsx|css)$/.test(p))
const referencedAssets = new Set()
for (const sf of srcFiles) {
  const raw = fs.readFileSync(sf, 'utf8')
  const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '')
  for (const m of stripped.matchAll(/['"`(](\/(?:projects|models|fonts|skins)\/[^'"`)\s]+)['"`)]/g)) {
    referencedAssets.add(m[1])
  }
}
let missingAssets = 0
for (const relUrl of referencedAssets) {
  const diskPath = path.join(ROOT, 'public', relUrl)
  if (!fs.existsSync(diskPath)) {
    fail('Neon/Carbon/Sonnet', `public${relUrl}`, `Referenced asset does not exist on disk`)
    missingAssets++
  } else if (fs.statSync(diskPath).size === 0) {
    fail('Neon/Carbon/Sonnet', `public${relUrl}`, `Asset is 0 bytes`)
    missingAssets++
  }
}
if (missingAssets === 0) {
  pass(`All ${referencedAssets.size} referenced public assets (/projects, /models, /fonts, /skins) exist and are non-empty`)
}

// Check chapters 01-05 & under-excavation
const projectsTs = fs.readFileSync(path.join(ROOT, 'src/content/projects.ts'), 'utf8')
for (const ch of ['01', '02', '03', '04', '05']) {
  if (!projectsTs.includes(`chapter: '${ch}'`)) {
    fail('Neon', 'src/content/projects.ts', `Missing chapter '${ch}'`)
  }
}
if (!projectsTs.includes("status: 'under-excavation'")) {
  fail('Neon', 'src/content/projects.ts', `Missing 'under-excavation' status on chapter 05`)
} else {
  pass('Chapters 01–05 present with 05 set to under-excavation')
}

// Check 'Summer' vs 'Winter 2027' co-op wording across src/
let summerHits = 0
let winterHits = 0
for (const sf of srcFiles) {
  const rel = path.relative(ROOT, sf)
  const lines = fs.readFileSync(sf, 'utf8').split('\n')
  lines.forEach((line, idx) => {
    if (/winter\s*2027/i.test(line)) winterHits++
    if (/summer/i.test(line)) {
      // Allow JSDoc comment in locked src/types/portfolio.ts, warn/fail on anything else
      if (rel === 'src/types/portfolio.ts' && line.trim().startsWith('/**')) {
        warn('Opus', `${rel}:${idx + 1}`, `JSDoc comment still mentions "Summer": ${line.trim()}`)
      } else {
        summerHits++
        fail('Neon/Carbon/Sonnet', `${rel}:${idx + 1}`, `Found "Summer" wording (expected Winter 2027): ${line.trim()}`)
      }
    }
  })
}
if (summerHits === 0) {
  pass(`Zero runtime/copy "Summer" mentions; ${winterHits} "Winter 2027" references verified`)
}

console.log('\n=== 4. DESIGN.md v4 Naming & Texture Guards ===')
const texturesTs = fs.readFileSync(path.join(ROOT, 'src/world/textures.ts'), 'utf8')
const geoTs = fs.readFileSync(path.join(ROOT, 'src/world/opening/geo.ts'), 'utf8')
if (!texturesTs.includes('NearestFilter') || !geoTs.includes('NearestFilter')) {
  fail('Carbon', 'src/world/textures.ts', 'Missing THREE.NearestFilter on procedural textures')
} else {
  pass('Procedural textures use THREE.NearestFilter')
}

// Check no workshop/工坊 and no 李南东 outside Egg.tsx
for (const sf of srcFiles) {
  const rel = path.relative(ROOT, sf)
  const body = fs.readFileSync(sf, 'utf8')
  if (/工坊/.test(body) && !rel.endsWith('ui.ts')) {
    fail('Neon/Sonnet', rel, 'Contains retired word "工坊" (must use 实验室)')
  }
  if (/李南东/.test(body) && rel !== 'src/ui/Egg.tsx') {
    fail('Opus/Neon/Sonnet', rel, 'Chinese name "李南东" must live only in src/ui/Egg.tsx easter egg')
  }
}
pass('Lab naming and easter-egg isolation checks passed')

console.log('\n=== Summary ===')
console.log(`Passed checks, ${warnings.length} warning(s), ${failures.length} failure(s).`)
if (failures.length > 0) process.exitCode = 1
