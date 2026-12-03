/**
 * Everyone lands on the About page now (src/landing); the 3D site is behind its "Visit my lab" button.
 * enterLab(page, url) opens the page, clicks the button and waits until the transit loader has dissolved onto the 3D title screen.
 * Returns { progress: [[ms, pct], ...] } sampled from the loader while it ran.
 */
export async function enterLab(page, url, { timeout = 120000 } = {}) {
  await page.goto(url)
  const btn = await page.waitForSelector('[data-testid="visit-lab"]', { timeout: 30000 })
  // let the hero entrance finish so the click lands on the settled button
  await page.waitForTimeout(900)
  await btn.click()
  const t0 = Date.now()
  const progress = []
  await page.waitForSelector('[data-testid="lab-loader"]', { timeout: 10000 })
  while (Date.now() - t0 < timeout) {
    const pct = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="lab-progress"]')
      return el ? parseInt(el.textContent ?? '', 10) : null
    })
    if (pct === null) break
    progress.push([Date.now() - t0, pct])
    await page.waitForTimeout(250)
  }
  await page.waitForSelector('.nn-title', { timeout: 30000 })
  return { progress, ms: Date.now() - t0 }
}
