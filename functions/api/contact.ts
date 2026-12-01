import { apiError, cleanText, clientKey, hour, json, readJson, route } from '../_shared'

const CONTACT_LIMIT = 2
const EMAIL = /^[^\s@<>]+@[^\s@<>.]+(?:\.[^\s@<>.]+)+$/u

export const onRequest = route({
  async POST({ env, request }) {
    const input = await readJson(request)
    if (input instanceof Response) return input
    const name = cleanText(input.name, 80)
    const email = typeof input.email === 'string' ? input.email.trim() : ''
    const message = cleanText(input.message, 2000, true)
    if (!name || !message || email.length > 254 || /\p{C}/u.test(email) || !EMAIL.test(email)) {
      return apiError(request, 'invalidContact', 400)
    }

    const now = Date.now()
    const window = hour(request, now)
    const key = await clientKey(env.DB, request, `contact:${window.start}`)
    const id = await env.DB.prepare(`
      INSERT INTO contacts (id, name, email, message, created_at, client_key)
      SELECT ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM contacts WHERE client_key = ? AND created_at >= ?) < ?
      RETURNING id
    `).bind(crypto.randomUUID(), name, email, message, now, key, key, window.start, CONTACT_LIMIT).first<string>('id')
    return id ? json({ id }, 201) : window.limited()
  },
})
