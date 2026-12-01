import type { Sign } from '../../src/types/portfolio'
import { apiError, cleanText, clientKey, hour, json, readJson, route } from '../_shared'

const SIGN_LIMIT = 3

function signText(value: unknown, length: number) {
  return typeof value === 'string' ? cleanText(value.replace(/[<>]/g, ''), length) : null
}

export const onRequest = route({
  async GET({ env }) {
    const { results } = await env.DB.prepare(
      'SELECT id, author, message, created_at FROM signs ORDER BY created_at DESC, id DESC LIMIT 30',
    ).all<Omit<Sign, 'createdAt'> & { created_at: number }>()
    return json(results.map(({ created_at, ...sign }): Sign => ({
      ...sign, createdAt: new Date(created_at).toISOString(),
    })))
  },

  async POST({ env, request }) {
    const input = await readJson(request)
    if (input instanceof Response) return input
    const author = signText(input.author, 24)
    const message = signText(input.message, 80)
    if (!author || !message) {
      return apiError(request, 'invalidSign', 400)
    }

    const now = Date.now()
    const window = hour(request, now)
    const key = await clientKey(env.DB, request, `signs:${window.start}`)
    const id = crypto.randomUUID()
    const result = await env.DB.prepare(`
      INSERT INTO signs (id, author, message, created_at, client_key)
      SELECT ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM signs WHERE client_key = ? AND created_at >= ?) < ?
      RETURNING id
    `).bind(id, author, message, now, key, key, window.start, SIGN_LIMIT).first<string>('id')
    return result ? json({ id, author, message, createdAt: new Date(now).toISOString() } satisfies Sign, 201)
      : window.limited()
  },
})
