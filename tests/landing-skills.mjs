/**
 * Skills showcase check (v4: src/landing/Skills.tsx, skillDemos.tsx).
 * Usage: npm run build && npx vite preview --port 4173 ; node tests/landing-skills.mjs [baseUrl]  (default http://localhost:4173)
 * Env: PW_CORE = path to a playwright-core install (optional), CHROME = browser exe, QA_OUT (default .qa-shots/landing-v4).
 *
 * Desktop 1440x900: the demo chunk is not in the first load and arrives when #skills nears the viewport; every group stage
 * shows a demo and labels it as an illustration; every chip, clicked, becomes the pressed one and swaps the demo; the
 * "Used in" links only point at project anchors that exist on the page (Git points at the GitHub profile), and following
 * one lands on that project; the React and PWA demos respond to their buttons. Reduced motion: demos render, nothing errors.
 * Phones (iPhone 14, Pixel 7; EN / 中文): a tap on a chip swaps the demo, demos fit (no sideways overflow). 0 console errors.
 * Captures: .qa-shots/landing-v4/skills-*.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const ROOT = path.resolve(import.meta.dirname, '..')
const require = createRequire(process.env.PW_CORE ? path.join(process.env.PW_CORE, 'x.js') : import.meta.url)
const { chromium } = require('playwright-core')
const BASE = process.argv[2] ?? 'http://localhost:4173'
const OUT = process.env.QA_OUT ? path.resolve(process.env.QA_OUT) : path.join(ROOT, '.qa-shots', 'landing-v4')
fs.mkdirSync(OUT, { recursive: true })
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let failures = 0
const fail = (m) => { failures++; console.log('  FAIL', m) }
const ignorable = (t) => /502|Bad Gateway|\/api\//.test(t)

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] })
function watch(page) {
  const errors = []
  const urls = []
  page.on('console', (m) => { if (m.type() === 'error' && !ignorable(m.text())) errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('request', (r) => urls.push(r.url()))
  return { errors, urls }
}
const group = (i) => `[data-testid="skill-group"]:nth-child(${i + 1})`
const demoOf = (page, i) => page.$eval(`${group(i)} [data-testid="skill-stage"]`, (s) => s.querySelector('.sd')?.getAttribute('data-demo') + '|' + (s.querySelector('.sd')?.textContent ?? '').slice(0, 40)).catch(() => null)
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// ---------------------------------------------------------------- desktop
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  const { errors, urls } = watch(page)
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await sleep(600)
  if (urls.some((u) => /skillDemos-/.test(u))) fail('desktop: the demo chunk is in the first load')
  await page.evaluate(() => document.getElementById('skills').scrollIntoView({ behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="skill-stage"] .sd').length > 0, null, { timeout: 6000 }).catch(() => fail('desktop: demos never loaded'))
  if (!urls.some((u) => /skillDemos-/.test(u))) fail('desktop: no lazy demo chunk was requested')
  await page.mouse.move(5, 5)
  await sleep(1500)
  const groups = await page.$$eval('[data-testid="skill-group"]', (g) => g.map((x) => ({ name: x.querySelector('h3').textContent, chips: [...x.querySelectorAll('[data-testid="skill-chip"]')].map((c) => c.textContent), demo: !!x.querySelector('.sd'), note: x.querySelector('.ab-skill__note')?.textContent })))
  console.log(`desktop: ${groups.length} groups: ${groups.map((g) => `${g.name} (${g.chips.length})`).join(', ')}`)
  groups.forEach((g, i) => { if (!g.demo) fail(`desktop: group ${i + 1} has no demo`); if (!g.note) fail(`desktop: group ${i + 1} demo is not labelled as illustrative`) })
  await page.$eval('#skills', (e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
  await sleep(500)
  await page.screenshot({ path: path.join(OUT, 'skills-desktop.png') })

  const anchors = new Set(await page.$$eval('[id]', (e) => e.map((x) => x.id)))
  const map = []
  for (let gi = 0; gi < groups.length; gi++) {
    const chips = await page.$$(`${group(gi)} [data-testid="skill-chip"]`)
    let prev = await demoOf(page, gi)
    for (let ci = 0; ci < chips.length; ci++) {
      const name = groups[gi].chips[ci]
      await chips[ci].click()
      await sleep(450)
      const pressed = await page.$$eval(`${group(gi)} [data-testid="skill-chip"]`, (c) => c.map((x) => x.getAttribute('aria-pressed')))
      if (pressed[ci] !== 'true' || pressed.filter((p) => p === 'true').length !== 1) fail(`desktop: chip ${name} is not the one pressed (${pressed})`)
      const d = await demoOf(page, gi)
      if (!d || d.startsWith('undefined')) fail(`desktop: ${name} shows no demo`)
      if (ci > 0 && d === prev) console.log(`  note: ${name} shares the previous chip's demo (${d.split('|')[0]})`)
      prev = d
      const links = await page.$$eval(`${group(gi)} [data-testid="skill-used"] a`, (a) => a.map((x) => ({ href: x.getAttribute('href'), t: x.textContent })))
      for (const l of links) {
        if (l.href.startsWith('#')) { if (!anchors.has(l.href.slice(1))) fail(`desktop: ${name} links to missing ${l.href}`) }
        else if (!/^https:\/\/github\.com\/will-iam08\/?$/.test(l.href)) fail(`desktop: ${name} links outside the page: ${l.href}`)
      }
      if (name === 'Git' && !links.some((l) => /github\.com/.test(l.href))) fail('desktop: Git does not link to the GitHub profile')
      map.push(`${name} → ${links.map((l) => l.t).join(', ') || '—'}`)
      const box = await page.$(group(gi))
      await box.screenshot({ path: path.join(OUT, `skills-${slug(groups[gi].name)}-${slug(name)}.png`) })
    }
  }
  console.log(`  used in: ${map.join(' | ')}`)

  // interactive demos respond
  const fw = groups.findIndex((g) => g.chips.includes('React'))
  if (fw >= 0) {
    await page.locator(group(fw)).getByRole('button', { name: 'React', exact: true }).click()
    await sleep(400)
    const before = await page.$eval(`${group(fw)} .sd`, (s) => s.textContent)
    await page.click(`${group(fw)} .sd button[aria-label="+1"]`)
    await page.click(`${group(fw)} .sd button[aria-label="+1"]`)
    await sleep(300)
    const after = await page.$eval(`${group(fw)} .sd`, (s) => s.textContent)
    if (before === after) fail('desktop: React demo did not respond to +1')
    await page.locator(group(fw)).getByRole('button', { name: 'PWAs', exact: true }).click()
    await sleep(400)
    const t0 = await page.$eval(`${group(fw)} .sd`, (s) => s.textContent)
    await page.click(`${group(fw)} .sd .sd-toggle`)
    await sleep(500)
    const t1 = await page.$eval(`${group(fw)} .sd`, (s) => s.textContent)
    if (t0 === t1) fail('desktop: PWA demo did not respond to the offline toggle')
    await (await page.$(group(fw))).screenshot({ path: path.join(OUT, 'skills-interaction-pwa-offline.png') })
  }
  // follow a project link
  const link = await page.$('[data-testid="skill-link"]')
  if (link) {
    const href = await link.getAttribute('href')
    await link.click()
    await sleep(1200)
    const top = await page.$eval(href, (e) => e.getBoundingClientRect().top).catch(() => null)
    if (top === null || top < -50 || top > 900) fail(`desktop: following ${href} did not bring the project into view (top ${top})`)
  }
  const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  if (sw > 0) fail(`desktop: horizontal overflow ${sw}px`)
  if (errors.length) fail(`desktop: console errors: ${errors.join(' | ')}`)
  await ctx.close()
}

// ---------------------------------------------------------------- reduced motion
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const { errors } = watch(page)
  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.getElementById('skills').scrollIntoView({ behavior: 'instant' }))
  await page.waitForFunction(() => document.querySelectorAll('[data-testid="skill-stage"] .sd').length > 0, null, { timeout: 6000 }).catch(() => fail('reduced motion: demos never loaded'))
  await sleep(600)
  await page.screenshot({ path: path.join(OUT, 'skills-reduced-motion.png') })
  if (errors.length) fail(`reduced motion: console errors: ${errors.join(' | ')}`)
  await ctx.close()
}

// ---------------------------------------------------------------- phones
const PHONES = {
  iphone14: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' },
  pixel7: { viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36' },
}
for (const [name, dev] of Object.entries(PHONES)) {
  const ctx = await browser.newContext(dev)
  const page = await ctx.newPage()
  const { errors } = watch(page)
  await page.goto(BASE, { waitUntil: 'networkidle' })
  for (const locale of ['en', 'zh']) {
    const cur = await page.evaluate(() => document.documentElement.lang)
    if ((locale === 'zh') !== cur.startsWith('zh')) { await page.click('[data-testid="m-lang"]'); await sleep(500) }
    await page.evaluate(() => document.getElementById('skills').scrollIntoView({ behavior: 'instant' }))
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="skill-stage"] .sd').length > 0, null, { timeout: 6000 }).catch(() => fail(`${name} ${locale}: demos never loaded`))
    await sleep(900)
    await page.screenshot({ path: path.join(OUT, `skills-phone-${name}-${locale}.png`) })
    const chips = await page.$$(`${group(1)} [data-testid="skill-chip"]`)
    await chips[0].scrollIntoViewIfNeeded()
    const d0 = await demoOf(page, 1)
    const pick = await page.$$eval(`${group(1)} [data-testid="skill-chip"]`, (c) => c.findIndex((x) => x.getAttribute('aria-pressed') !== 'true'))
    await chips[locale === 'en' ? chips.length - 1 : pick].tap()
    await sleep(500)
    const d1 = await demoOf(page, 1)
    if (d0 === d1) fail(`${name} ${locale}: tapping a chip did not swap the demo`)
    await (await page.$(group(1))).screenshot({ path: path.join(OUT, `skills-phone-${name}-${locale}-tap.png`) })
    const over = await page.$$eval('[data-testid="skill-stage"]', (s) => s.map((x) => x.scrollWidth - x.clientWidth).filter((v) => v > 1))
    if (over.length) fail(`${name} ${locale}: a demo overflows its stage sideways (${over})`)
    const sw = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (sw > 0) fail(`${name} ${locale}: horizontal overflow ${sw}px`)
  }
  if (errors.length) fail(`${name}: console errors: ${errors.join(' | ')}`)
  else console.log(`${name}: ok`)
  await ctx.close()
}

await browser.close()
console.log(failures ? `${failures} failure(s)` : 'landing skills: all checks passed')
process.exit(failures ? 1 : 0)
