/**
 * Shared key helpers for the Playwright tests (2026-12-03 key map: Esc only releases the mouse).
 *  - holdSkip(page): skip a flight / transition = hold Space for 0.6 s (we hold 0.75 s); resolves after the skip fired.
 *  - backToStation(page): B, then B again (confirm) — the keyboard way back to the station.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function holdSkip(page, ms = 750) {
  await page.keyboard.down('Space')
  await sleep(ms)
  await page.keyboard.up('Space')
}

export async function backToStation(page) {
  await page.keyboard.press('KeyB')
  await sleep(250)
  await page.keyboard.press('KeyB')
}
