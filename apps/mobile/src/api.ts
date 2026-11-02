// API client for the native app. Same REST contract as the web (docs/API_CONTRACT.md).
// Access token in memory; refresh token in the device keychain (expo-secure-store).
import * as SecureStore from 'expo-secure-store'

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/+$/, '')
export const WEB_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'https://voxbazaar.com').replace(/\/+$/, '')
const REFRESH_KEY = 'vb_refresh_token'

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: { field: string; message: string }[]) { super(message) }
}
export const fieldErrors = (e: any): Record<string, string> => Object.fromEntries((e?.details || []).map((d: any) => [d.field, d.message]))

let accessToken: string | null = null
let onAuthLost: (() => void) | null = null
export const setAuthLostHandler = (fn: () => void) => { onAuthLost = fn }

export async function saveSession(data: { accessToken: string; refreshToken?: string }) {
  accessToken = data.accessToken
  if (data.refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, data.refreshToken)
}
export async function clearSession() {
  const rt = await SecureStore.getItemAsync(REFRESH_KEY)
  accessToken = null
  await SecureStore.deleteItemAsync(REFRESH_KEY)
  if (rt) fetch(API_URL + '/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt, client: 'mobile' }) }).catch(() => {})
}

let refreshing: Promise<any> | null = null
export async function refreshSession(): Promise<any | null> {
  refreshing ??= (async () => {
    const rt = await SecureStore.getItemAsync(REFRESH_KEY)
    if (!rt) return null
    const res = await fetch(API_URL + '/api/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken: rt, client: 'mobile' }) }).catch(() => null)
    if (!res || !res.ok) { if (res && res.status === 401) { accessToken = null; await SecureStore.deleteItemAsync(REFRESH_KEY) } return null }
    const { data } = await res.json()
    await saveSession(data)
    return data.user
  })().finally(() => { refreshing = null })
  return refreshing
}

type Opts = { body?: any; query?: Record<string, any>; retry?: boolean }
export async function request(method: string, path: string, { body, query, retry = true }: Opts = {}): Promise<any> {
  const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k, String(v)])).toString() : ''
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  if (accessToken) headers.Authorization = 'Bearer ' + accessToken
  let res: Response
  try { res = await fetch(API_URL + path + qs, { method, headers, body: body === undefined ? undefined : isForm ? body : JSON.stringify(body) }) }
  catch { throw new ApiError(0, 'NETWORK_ERROR', 'Can’t reach VoxBazaar. Check your connection.') }
  if (res.status === 401 && retry && !path.startsWith('/api/auth/')) {
    if (await refreshSession()) return request(method, path, { body, query, retry: false })
    onAuthLost?.()
  }
  const json: any = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, json?.error?.code || 'HTTP_' + res.status, json?.error?.message || 'Something went wrong.', json?.error?.details)
  return json?.meta ? { items: json.data, ...json.meta } : json?.data
}
const get = (p: string, query?: any) => request('GET', p, { query })
const post = (p: string, body?: any) => request('POST', p, { body })
const put = (p: string, body?: any) => request('PUT', p, { body })
const patch = (p: string, body?: any) => request('PATCH', p, { body })

export const api = {
  auth: {
    login: async (email: string, password: string) => { const d = await post('/api/auth/login', { email, password, client: 'mobile' }); await saveSession(d); return d.user },
    register: async (body: any) => { const d = await post('/api/auth/register', { ...body, client: 'mobile' }); await saveSession(d); return d.user },
    me: () => get('/api/auth/me'),
  },
  catalog: {
    home: () => get('/api/home'),
    categories: () => get('/api/categories'),
    products: (q: any) => get('/api/products', q),
    product: (slug: string) => get('/api/products/' + encodeURIComponent(slug)),
    shop: (slug: string) => get('/api/shops/' + encodeURIComponent(slug)),
  },
  quote: (body: any) => post('/api/checkout/quote', body),
  orders: { create: (b: any) => post('/api/orders', b), list: () => get('/api/orders'), get: (id: string, key?: string) => get('/api/orders/' + encodeURIComponent(id), { key }) },
  reviews: { create: (b: any) => post('/api/reviews', b) },
  messages: { send: (b: any) => post('/api/messages', b), threads: () => get('/api/messages/threads'), reply: (id: string, body: string) => post(`/api/messages/threads/${id}`, { body }) },
  seller: {
    dashboard: () => get('/api/seller/dashboard'), orders: () => get('/api/seller/orders'), updateOrder: (id: string, b: any) => patch('/api/seller/orders/' + id, b),
    products: () => get('/api/seller/products'), product: (id: string) => get('/api/seller/products/' + id),
    saveProduct: (b: any) => (b.id ? put('/api/seller/products/' + b.id, b) : post('/api/seller/products', b)),
  },
  admin: {
    stats: () => get('/api/admin/stats'), sellers: (q?: any) => get('/api/admin/sellers', q), reviewSeller: (id: string, b: any) => patch('/api/admin/sellers/' + id, b),
    reports: () => get('/api/admin/reports'), resolveReport: (id: string, status: string) => patch('/api/admin/reports/' + id, { status }),
    products: (q?: any) => get('/api/admin/products', q), moderateProduct: (id: string, b: any) => patch('/api/admin/products/' + id, b),
    orders: () => get('/api/admin/orders'),
  },
  media: {
    upload: async (uri: string, mimeType = 'image/jpeg') => {
      const fd = new FormData()
      fd.append('file', { uri, name: 'photo.' + (mimeType.split('/')[1] || 'jpg'), type: mimeType } as any)
      return post('/api/media', fd)
    },
  },
}
