import { apiMessage } from '../src/api/messages'
import type { ApiMessage } from '../src/api/messages'

interface Env {
  DB: D1Database
  GITHUB_USER?: string
  GITHUB_TOKEN?: string
}

type Handler = PagesFunction<Env>

export function json(data: unknown, status = 200, headers?: Record<string, string>) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  })
}

export function apiError(request: Request, key: ApiMessage, status: number, headers?: Record<string, string>) {
  return json({ error: apiMessage(key, request.headers.get('Accept-Language')) }, status, headers)
}

export function route(handlers: Partial<Record<'GET' | 'POST', Handler>>): Handler {
  return async (context) => {
    const method = context.request.method
    const handler = method === 'GET' || method === 'POST' ? handlers[method] : undefined
    if (!handler) {
      return apiError(context.request, 'methodNotAllowed', 405, { Allow: Object.keys(handlers).join(', ') })
    }

    try {
      return await handler(context)
    } catch {
      return apiError(context.request, 'unavailable', 503)
    }
  }
}

const MAX_BODY_BYTES = 16 * 1024

export async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  const type = request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()
  if (type !== 'application/json') {
    return apiError(request, 'expectedJson', 415)
  }
  const tooLarge = () => apiError(request, 'tooLarge', 413)
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) return tooLarge()
  if (!request.body) return apiError(request, 'expectedObject', 400)

  const reader = request.body.getReader()
  const buffer = new Uint8Array(MAX_BODY_BYTES)
  let size = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.byteLength > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {})
        return tooLarge()
      }
      buffer.set(value, size)
      size += value.byteLength
    }
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(buffer.subarray(0, size)))
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>
    }
  } catch {
    // The stream or its contents could not be decoded as JSON.
  } finally {
    reader.releaseLock()
  }
  return apiError(request, 'expectedObject', 400)
}

export function cleanText(input: unknown, max: number, multiline = false): string | null {
  if (typeof input !== 'string') return null
  const text = Array.from(input.replace(/\r\n?/g, '\n'))
    .filter((char) => !/\p{Cc}|\p{Cs}/u.test(char) || char === '\n' || char === '\t')
    .join('')
  const clean = (multiline ? text : text.replace(/\s+/g, ' ')).trim()
  return clean.length > 0 && [...clean].length <= max ? clean : null
}

// The key stays in D1 and the scope changes each window, so raw addresses never reach storage.
export async function clientKey(db: D1Database, request: Request, scope: string) {
  const secret = await db.prepare('SELECT client_secret FROM site_state WHERE id = 1').first<string>('client_secret')
  if (!secret) throw new Error('Missing D1 client key')
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown'
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(`${scope}:${ip}`))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function hour(request: Request, now: number) {
  const start = Math.floor(now / 3_600_000) * 3_600_000
  return {
    start,
    limited: () => apiError(request, 'rateLimited', 429, {
      'Retry-After': String(Math.ceil((start + 3_600_000 - now) / 1_000)),
    }),
  }
}
