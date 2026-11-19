// HTTP client for the VoxBazaar REST API.
// - Access token kept in memory only; refresh token lives in an httpOnly cookie set by the API.
// - On 401 the client tries one silent refresh, then retries the request.
// - Every error is normalised to ApiError { status, code, message, details }.
import { config } from '../config'

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

let accessToken = null
const listeners = new Set()
export const tokenStore = {
  get: () => accessToken,
  set: (t) => { accessToken = t || null },
  onAuthLost: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
}

// Refresh tokens are single-use (the API rotates them), so only one refresh runs at a time: shared within this tab,
// and serialized across tabs with the Web Locks API so two tabs never send the same cookie.
const exclusive = (fn) => (typeof navigator !== 'undefined' && navigator.locks?.request ? navigator.locks.request('voxbazaar-auth-refresh', fn) : fn())
let refreshing = null
export async function refreshSession() {
  refreshing ||= exclusive(() => fetch(config.apiUrl + '/api/auth/refresh', { method: 'POST', credentials: 'include' }))
    .then(async (r) => {
      if (!r.ok) throw new Error('refresh failed')
      const body = await r.json()
      tokenStore.set(body.data.accessToken)
      return true
    })
    .catch(() => { tokenStore.set(null); listeners.forEach((fn) => fn()); return false })
    .finally(() => { refreshing = null })
  return refreshing
}

export async function request(method, path, { body, query, auth = true, retry = true, signal, headers: extraHeaders } = {}) {
  const url = new URL(config.apiUrl + path, typeof window === "undefined" ? "http://localhost" : window.location.origin)
  if (query) Object.entries(query).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, Array.isArray(v) ? v.join(',') : v) })
  const headers = { Accept: 'application/json', ...extraHeaders }
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  if (auth && accessToken) headers.Authorization = 'Bearer ' + accessToken

  let res
  try {
    res = await fetch(url, { method, headers, credentials: 'include', signal, body: body === undefined ? undefined : isForm ? body : JSON.stringify(body) })
  } catch (e) {
    if (e.name === 'AbortError') throw e
    throw new ApiError(0, 'NETWORK_ERROR', 'We could not reach VoxBazaar. Check your connection and try again.')
  }

  if (res.status === 401 && auth && retry && path !== '/api/auth/refresh') {
    if (await refreshSession()) return request(method, path, { body, query, auth, retry: false, signal, headers: extraHeaders })
  }
  const text = await res.text()
  const json = text ? safeJson(text) : null
  if (!res.ok || json?.success === false) {
    const err = json?.error || {}
    throw new ApiError(res.status, err.code || 'HTTP_' + res.status, err.message || 'Something went wrong. Please try again.', err.details)
  }
  return json ? { data: json.data, meta: json.meta } : { data: null }
}

const safeJson = (t) => { try { return JSON.parse(t) } catch { return null } }

export const http = {
  get: (p, o) => request('GET', p, o).then((r) => r.data),
  list: (p, o) => request('GET', p, o),
  post: (p, body, o) => request('POST', p, { ...o, body }).then((r) => r.data),
  put: (p, body, o) => request('PUT', p, { ...o, body }).then((r) => r.data),
  patch: (p, body, o) => request('PATCH', p, { ...o, body }).then((r) => r.data),
  del: (p, o) => request('DELETE', p, o).then((r) => r.data),
}
