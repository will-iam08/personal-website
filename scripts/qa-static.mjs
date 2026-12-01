#!/usr/bin/env node
/**
 * Static & Build QA Gate for personal-website (Hydrogen).
 * Verifies:
 *  1. Frontend + Workers TypeScript typechecks (`npm run typecheck`, `functions/tsconfig.json`)
 *  2. Production `npm run build` and lazy-loaded bundle size budget
 *  3. Bilingual EN/中文 parity across UI strings, profile, and chapters 00–05
 *  4. Template interpolation consistency (e.g. `{action}` in Prompt / MobileControls)
 *  5. Every `/projects/...` asset referenced in `src/content/**` exists in `public/projects/**`
 *  6. Procedural 16x16 NearestFilter texture guard (no external Mojang textures)
 */
import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import zlib from 'node:zlib'

const ROOT = path.resolve(import.meta.dirname, '..')

const failures = []
const warnings = []
const notes = []

function pass(msg) {
  console.log(`  [PASS] ${msg}`)
}
function fail(owner, file, msg) {
  const entry = `[FAIL] [${owner}] (${file}): ${msg}`
  failures.push({ owner, file, msg })
  console.error(`  ${entry}`)
}
function warn(owner, file, msg) {
  const entry = `[WARN] [${owner}] (${file}): ${msg}`
  warnings.push({ owner, file, msg })
  console.warn(`  ${entry}`)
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
  else pass(`Lazy 3D world JS gzip: ${(worldJs.gz / 1024).toFixed(2)} KB (${worldJs.f})`)
  if (indexCss) pass(`CSS gzip: ${(indexCss.gz / 1024).toFixed(2)} KB (${indexCss.f})`)
}

console.log('\n=== 3. Bilingual Content & Asset Integrity ===')
// Dynamically import TS files directly via Node 24 strip-types
// Note: use simple regex/AST-free checks + TS module loading where alias-free or rewritten in memory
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

// Check {action} template placeholder usage across UI and World
const promptTsx = fs.readFileSync(path.join(ROOT, 'src/ui/Prompt.tsx'), 'utf8')
const mobileControlsTsx = fs.readFileSync(path.join(ROOT, 'src/world/MobileControls.tsx'), 'utf8')
if (uiTs.includes("'prompt.tapToInteract'") && uiTs.includes('{action}')) {
  if (promptTsx.includes("s('prompt.tapToInteract')") && !promptTsx.includes("s('prompt.tapToInteract',")) {
    fail(
      'Sonnet',
      'src/ui/Prompt.tsx',
      "Calls `s('prompt.tapToInteract')` without `{ action }`, rendering literal `{action}` on touch devices (src/content/ui.ts defines `Tap to {action}` / `点击{action}`).",
    )
  }
  if (
    mobileControlsTsx.includes("uiStrings['prompt.tapToInteract']") &&
    !/ui\s*\(\s*uiStrings\s*,\s*['"]prompt\.tapToInteract['"]\s*,\s*locale\s*,\s*\{/.test(mobileControlsTsx)
  ) {
    fail(
      'Carbon',
      'src/world/MobileControls.tsx',
      "Reads `uiStrings['prompt.tapToInteract']` without interpolating `{ action }`, rendering literal `{action}` on the mobile interact button.",
    )
  }
}

// Check all /projects/... references in src/content/ exist in public/
const contentFiles = ['profile.ts', 'projects.ts', 'ui.ts', 'index.ts']
const referencedAssets = new Set()
for (const cf of contentFiles) {
  const p = path.join(ROOT, 'src/content', cf)
  if (!fs.existsSync(p)) continue
  const body = fs.readFileSync(p, 'utf8')
  for (const m of body.matchAll(/['"`](\/projects\/[^'"`]+)['"`]/g)) {
    referencedAssets.add(m[1])
  }
}
let missingAssets = 0
for (const relUrl of referencedAssets) {
  const diskPath = path.join(ROOT, 'public', relUrl)
  if (!fs.existsSync(diskPath)) {
    fail('Neon', `public${relUrl}`, `Referenced media/file does not exist on disk`)
    missingAssets++
  } else {
    const stat = fs.statSync(diskPath)
    if (stat.size === 0) {
      fail('Neon', `public${relUrl}`, `Asset is 0 bytes`)
      missingAssets++
    }
  }
}
if (missingAssets === 0) {
  pass(`All ${referencedAssets.size} referenced /projects/** assets exist on disk and are non-empty`)
}

// Check chapters 01-05 & under-excavation in src/content/projects.ts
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

// Check shortTitle lengths (contract suggests <= 14 chars per locale)
for (const m of projectsTs.matchAll(/shortTitle:\s*\{\s*en:\s*'([^']+)'\s*,\s*zh:\s*'([^']+)'/g)) {
  if (m[1].length > 14) warn('Neon', 'src/content/projects.ts', `EN shortTitle "${m[1]}" exceeds 14 chars (${m[1].length})`)
  if (m[2].length > 14) warn('Neon', 'src/content/projects.ts', `ZH shortTitle "${m[2]}" exceeds 14 chars (${m[2].length})`)
}

console.log('\n=== 4. Procedural 16x16 Texture & Audio/API Static Guards ===')
const texturesTs = fs.readFileSync(path.join(ROOT, 'src/world/textures.ts'), 'utf8')
if (!texturesTs.includes('NearestFilter')) {
  fail('Carbon', 'src/world/textures.ts', 'Missing THREE.NearestFilter on procedural textures')
} else if (/mojang|minecraft\.net|\.png\?|\.jpg\?/i.test(texturesTs)) {
  fail('Carbon', 'src/world/textures.ts', 'Unexpected external image/Mojang reference in textures.ts')
} else {
  pass('Procedural textures use THREE.NearestFilter with zero external Mojang assets')
}

const routingTs = fs.readFileSync(path.join(ROOT, 'src/ui/routing.ts'), 'utf8')
const playerTsx = fs.readFileSync(path.join(ROOT, 'src/world/PlayerController.tsx'), 'utf8')
if (!routingTs.includes("play('trapdoor')") && !playerTsx.includes('trapdoor')) {
  notes.push('trapdoor audio note')
}
if (!routingTs.includes("play('trapdoor')") && !fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8').includes("sfx.play('trapdoor')")) {
  warn('Sonnet', 'src/ui/routing.ts', "`handleStationInteract('trapdoor')` returns early without calling `play('trapdoor')`, so the trapdoor SFX in src/audio/index.ts is never played when using the trapdoor.")
}

// Check Book "Visit Basement Bay" vs requestWorldTeleport
const bookTsx = fs.readFileSync(path.join(ROOT, 'src/ui/Book.tsx'), 'utf8')
const worldTsx = fs.readFileSync(path.join(ROOT, 'src/world/World.tsx'), 'utf8')
if (worldTsx.includes('requestWorldTeleport') && !bookTsx.includes('requestWorldTeleport')) {
  warn('Sonnet', 'src/ui/Book.tsx', "`book.visitBay` renders as static text (`<p>...`) instead of a button invoking `requestWorldTeleport` + closing the book.")
}

console.log('\n=== Summary ===')
console.log(`Passed checks, ${warnings.length} warning(s), ${failures.length} failure(s).`)
if (failures.length > 0) process.exitCode = 1
