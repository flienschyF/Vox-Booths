// Fixed-window, in-process rate limiting. Each API instance counts on its own; use a shared store when running
// more than one instance. Memory stays bounded: expired windows are pruned before the oldest entry is dropped.

export interface RateLimiter {
  /** Counts one request for `key`. Returns false once more than `max` requests arrived in the current window. */
  hit(key: string, max: number): boolean
  /** Whole seconds until `key`'s current window ends (at least 1), or 0 when it has no open window. Counts nothing. */
  retryAfterSeconds(key: string): number
  clear(): void
}

export function createRateLimiter({ windowMs, maxKeys = 50_000, now = Date.now }: { windowMs: number; maxKeys?: number; now?: () => number }): RateLimiter {
  const hits = new Map<string, { n: number; reset: number }>()
  return {
    hit(key, max) {
      if (max <= 0) return true // a limit of 0 disables this check
      const t = now(), h = hits.get(key)
      if (h && h.reset > t) { h.n += 1; return h.n <= max }
      if (!h && hits.size >= maxKeys) {
        for (const [k, v] of hits) if (v.reset <= t) hits.delete(k)
        if (hits.size >= maxKeys) hits.delete(hits.keys().next().value as string)
      }
      hits.set(key, { n: 1, reset: t + windowMs })
      return true
    },
    retryAfterSeconds(key) {
      const h = hits.get(key), t = now()
      return h && h.reset > t ? Math.max(1, Math.ceil((h.reset - t) / 1000)) : 0
    },
    clear() { hits.clear() },
  }
}
