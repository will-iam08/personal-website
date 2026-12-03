/** Test hooks (window.__store, __opening, __pose …) are on in dev, and in production builds when the URL has `?qa` (perf probes). */
export const QA_HOOKS: boolean =
  import.meta.env.DEV || (typeof location !== 'undefined' && new URLSearchParams(location.search).has('qa'))
