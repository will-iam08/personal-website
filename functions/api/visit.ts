import { clientKey, json, route } from '../_shared'

const DAY_MS = 86_400_000

export const onRequest = route({
  async POST({ env, request }) {
    const day = Math.floor(Date.now() / DAY_MS)
    const key = await clientKey(env.DB, request, `visit:${day}`)
    const [, , { results }] = await env.DB.batch<{ visitors: number }>([
      env.DB.prepare(`
        DELETE FROM visitor_days WHERE (day, client_key) IN (
          SELECT day, client_key FROM visitor_days WHERE day < ? LIMIT 100
        )
      `).bind(day - 1),
      env.DB.prepare('INSERT OR IGNORE INTO visitor_days (day, client_key) VALUES (?, ?)').bind(day, key),
      env.DB.prepare('SELECT visitors FROM site_state WHERE id = 1'),
    ])
    if (!results[0]) throw new Error('Missing visitor counter')
    return json(results[0])
  },
})
