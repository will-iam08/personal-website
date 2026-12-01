import type { RepoStat, SiteStats } from '../../src/types/portfolio'
import { apiError, json, route } from '../_shared'

const FRESH_MS = 6 * 60 * 60 * 1000
const RETRY_MS = 10 * 60 * 1000
const RELEASE_LIMIT = 20
const GITHUB = 'https://api.github.com'
const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'will-iam08-portfolio',
  'X-GitHub-Api-Version': '2026-03-10',
}

interface GitHubRepo {
  name: string
  html_url: string
  stargazers_count: number
  description: string | null
  language: string | null
  pushed_at: string | null
}

type RepoWithRelease = RepoStat & { latestRelease?: { tag: string; url: string } }

interface CacheRow {
  visitors: number
  repos_json: string | null
  refreshed_at: number | null
  retry_after: number | null
}

async function github(path: string, token?: string) {
  return fetch(`${GITHUB}${path}`, {
    headers: token ? { ...headers, Authorization: `Bearer ${token}` } : headers,
    redirect: token ? 'manual' : 'follow',
    signal: AbortSignal.timeout(2500),
  })
}

function githubRetryAt(response: Response) {
  const retrySeconds = Number(response.headers.get('Retry-After'))
  const retryAt = Date.now() + retrySeconds * 1000
  const resetAt = Number(response.headers.get('X-RateLimit-Reset')) * 1000
  return Math.max(
    retrySeconds > 0 && Number.isSafeInteger(retryAt) ? retryAt : 0,
    response.headers.get('X-RateLimit-Remaining') === '0' && Number.isSafeInteger(resetAt) ? resetAt : 0,
  )
}

async function refresh(db: D1Database, user: string, now: number, previous: RepoWithRelease[], token?: string) {
  // Claim the refresh before leaving D1 so simultaneous requests share one GitHub refresh.
  const leaseUntil = now + RETRY_MS
  const claimed = await db.prepare(`
    INSERT INTO github_cache (github_user, retry_after) VALUES (?, ?)
    ON CONFLICT (github_user) DO UPDATE SET retry_after = excluded.retry_after
    WHERE github_cache.retry_after <= ?
    RETURNING github_user
  `).bind(user, leaseUntil, now).first<string>('github_user')
  if (!claimed) return null

  const owner = encodeURIComponent(user)
  const all: GitHubRepo[] = []
  for (let page = 1; page <= 3; page++) {
    const response = await github(`/users/${owner}/repos?type=owner&per_page=100&page=${page}`, token).catch(() => null)
    if (!response) {
      console.warn('GitHub stats repository request failed before response')
      return null
    }
    if (!response.ok) {
      const retryAt = response.status === 403 || response.status === 429 ? githubRetryAt(response) : 0
      console.warn('GitHub stats repository request failed', { status: response.status, rateLimited: response.status === 429 || retryAt > 0 })
      void response.body?.cancel().catch(() => {})
      if (retryAt > leaseUntil) {
        await db.prepare('UPDATE github_cache SET retry_after = ? WHERE github_user = ? AND retry_after = ?')
          .bind(retryAt, user, leaseUntil).run()
      }
      return null
    }
    const batch = await response.json<GitHubRepo[]>().catch(() => null)
    if (!Array.isArray(batch) || batch.some((repo) =>
      !repo || typeof repo.name !== 'string' || typeof repo.html_url !== 'string' ||
      !Number.isSafeInteger(repo.stargazers_count) || repo.stargazers_count < 0
    )) {
      console.warn('GitHub stats repository response was invalid')
      return null
    }
    all.push(...batch)
    if (batch.length < 100) break
  }

  all.sort((a, b) => b.stargazers_count - a.stargazers_count || a.name.localeCompare(b.name))
  const repos: RepoWithRelease[] = all.map((repo) => ({
    name: repo.name,
    stars: repo.stargazers_count,
    url: repo.html_url,
    ...(typeof repo.description === 'string' && { description: repo.description }),
    ...(typeof repo.language === 'string' && { language: repo.language }),
    ...(typeof repo.pushed_at === 'string' && { pushedAt: repo.pushed_at }),
  }))

  // Bound release requests to the top repositories to fit the public API rate limit.
  const oldReleases = new Map(previous.map((repo) => [repo.name, repo.latestRelease]))
  await Promise.all(repos.slice(0, RELEASE_LIMIT).map(async (repo) => {
    try {
      const response = await github(`/repos/${owner}/${encodeURIComponent(repo.name)}/releases/latest`, token)
      if (response.status === 404) return
      if (!response.ok) throw new Error('GitHub release unavailable')
      const release = await response.json<{ tag_name?: unknown; html_url?: unknown }>()
      if (typeof release.tag_name !== 'string' || typeof release.html_url !== 'string') {
        throw new Error('Invalid GitHub release response')
      }
      repo.latestRelease = { tag: release.tag_name, url: release.html_url }
    } catch {
      const previousRelease = oldReleases.get(repo.name)
      if (previousRelease) repo.latestRelease = previousRelease
    }
  }))

  const refreshedAt = Date.now()
  await db.prepare(`
    UPDATE github_cache SET repos_json = ?, refreshed_at = ?, retry_after = ? WHERE github_user = ?
  `).bind(JSON.stringify(repos), refreshedAt, refreshedAt + FRESH_MS, user).run()
  return { repos, refreshedAt }
}

export const onRequest = route({
  async GET({ env, request, waitUntil }) {
    const githubUser = env.GITHUB_USER || 'will-iam08'
    const row = await env.DB.prepare(`
      SELECT visitors, repos_json, refreshed_at, retry_after FROM site_state
      LEFT JOIN github_cache ON github_user = ? WHERE id = 1
    `).bind(githubUser).first<CacheRow>()
    if (!row) throw new Error('Missing visitor counter')
    const now = Date.now()
    let repos = row.repos_json ? JSON.parse(row.repos_json) as RepoWithRelease[] : null
    let refreshedAt = row.refreshed_at
    if (now >= (row.retry_after ?? 0)) {
      const update = refresh(env.DB, githubUser, now, repos ?? [], env.GITHUB_TOKEN).catch(() => {
        console.warn('GitHub stats cache refresh failed')
        return null
      })
      if (repos) {
        waitUntil(update)
      } else {
        const fresh = await update
        repos = fresh?.repos ?? null
        refreshedAt = fresh?.refreshedAt ?? null
      }
    }
    if (!repos || refreshedAt === null) return apiError(request, 'statsUnavailable', 503)

    return json({
      visitors: row.visitors,
      githubUser,
      totalStars: repos.reduce((sum, repo) => sum + repo.stars, 0),
      repos,
      cachedAt: new Date(refreshedAt).toISOString(),
    } satisfies SiteStats)
  },
})
