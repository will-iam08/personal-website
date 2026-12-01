import { API_ROUTES } from '../types/portfolio'
import type { ApiResult, PortfolioApi, RepoStat, Sign, SiteStats } from '../types/portfolio'
import { apiMessage } from './messages'
import type { ApiMessage } from './messages'

const SEED_SIGNS: ReadonlyArray<Sign> = [
  { id: 'starter-en', author: 'William', message: 'Welcome to the W.Li Lab! Leave a signal on the wall.', createdAt: '1970-01-01T00:00:00.000Z' },
  { id: 'starter-zh', author: 'William', message: '欢迎来到 W.Li 实验室！在信号墙上留个言吧。', createdAt: '1970-01-01T00:00:00.000Z' },
]
const GITHUB_USER = 'will-iam08'

function defaultStats(): SiteStats {
  return {
    visitors: 0,
    githubUser: GITHUB_USER,
    totalStars: 0,
    repos: ['motiontrack', 'myinternshipnotebook', 'Pebble-Personal-Ai-Tutor'].map((name) => ({
      name, stars: 0, url: `https://github.com/${GITHUB_USER}/${name}`,
    })),
    cachedAt: '1970-01-01T00:00:00.000Z',
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))
}

function isGitHubUrl(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('https://github.com/')
}

function isSign(value: unknown): value is Sign {
  return isObject(value) && typeof value.id === 'string' && value.id.length > 0 &&
    typeof value.author === 'string' && typeof value.message === 'string' && isDate(value.createdAt)
}

function isRepo(value: unknown): value is RepoStat {
  return isObject(value) && typeof value.name === 'string' && isGitHubUrl(value.url) && isCount(value.stars) &&
    (value.description === undefined || typeof value.description === 'string') &&
    (value.language === undefined || typeof value.language === 'string') &&
    (value.pushedAt === undefined || isDate(value.pushedAt)) &&
    (value.latestRelease === undefined || (
      isObject(value.latestRelease) && typeof value.latestRelease.tag === 'string' &&
      isGitHubUrl(value.latestRelease.url)
    ))
}

function isStats(value: unknown): value is SiteStats {
  return isObject(value) && isCount(value.visitors) && typeof value.githubUser === 'string' &&
    isCount(value.totalStars) && isDate(value.cachedAt) && Array.isArray(value.repos) &&
    value.repos.every(isRepo)
}

async function request<T>(
  url: string,
  isData: (value: unknown) => value is T,
  offline: (() => T) | ApiMessage,
  post?: { body?: object },
): Promise<ApiResult<T>> {
  const language = typeof document === 'undefined' ? undefined : document.documentElement.lang
  try {
    const response = await fetch(url, {
      method: post ? 'POST' : 'GET',
      headers: {
        Accept: 'application/json',
        ...(language && { 'Accept-Language': language }),
        ...(post?.body && { 'Content-Type': 'application/json' }),
      },
      body: post?.body ? JSON.stringify(post.body) : undefined,
      signal: AbortSignal.timeout(8000),
    })
    const type = response.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase()
    if (type === 'application/json') {
      const data: unknown = await response.json()
      if (response.ok && isData(data)) return { ok: true, data, offline: false }
      if (response.status >= 400 && response.status < 500 &&
          isObject(data) && typeof data.error === 'string' && data.error.trim()) {
        return { ok: false, error: data.error, offline: false }
      }
    }
  } catch {
    // Fetch, JSON decoding, or a request timeout can fail on static and offline builds.
  }
  return typeof offline === 'string'
    ? { ok: false, error: apiMessage(offline, language), offline: true }
    : { ok: true, data: offline(), offline: true }
}

export const api: PortfolioApi = {
  getSigns: () => request(
    API_ROUTES.signs,
    (value): value is Sign[] => Array.isArray(value) && value.every(isSign),
    () => SEED_SIGNS.map((sign) => ({ ...sign })),
  ),
  postSign: (input) => request(
    API_ROUTES.signs,
    isSign,
    'signUnconfirmed',
    { body: input },
  ),
  recordVisit: () => request(
    API_ROUTES.visit,
    (value): value is { visitors: number } => isObject(value) && isCount(value.visitors),
    'visitUnconfirmed',
    {},
  ),
  getStats: () => request(
    API_ROUTES.stats,
    isStats,
    defaultStats,
  ),
  sendContact: (input) => request(
    API_ROUTES.contact,
    (value): value is { id: string } => isObject(value) && typeof value.id === 'string' && value.id.length > 0,
    'contactUnconfirmed',
    { body: input },
  ),
}
